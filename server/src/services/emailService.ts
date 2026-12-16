/**
 * Transactional Email Service for UbicaDog
 * Supports Resend (RESEND_API_KEY) and SendGrid (SENDGRID_API_KEY) with configurable EMAIL_FROM,
 * plus safe development/staging simulation fallback when no provider key is configured.
 */

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html: string;
}

export interface EmailServiceStatus {
  configured: boolean;
  provider: 'RESEND' | 'SENDGRID' | 'SIMULATION';
  fromAddress: string;
}

const EMAIL_TIMEOUT_MS = 8_000;
const DEFAULT_FROM_EMAIL = 'UbicaDog <contacto@ubicadog.com>';

function isRealApiKey(val?: string): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (trimmed.length < 12) return false;
  if (
    trimmed.includes('placeholder') ||
    trimmed.includes('YOUR_') ||
    trimmed.includes('TU_') ||
    trimmed.includes('<OPCIONAL') ||
    trimmed.includes('<RESPALDAR')
  ) {
    return false;
  }
  return true;
}

export function getEmailServiceStatus(env: NodeJS.ProcessEnv = process.env): EmailServiceStatus {
  const fromAddress = env.EMAIL_FROM?.trim() || DEFAULT_FROM_EMAIL;
  if (isRealApiKey(env.RESEND_API_KEY)) {
    return { configured: true, provider: 'RESEND', fromAddress };
  }
  if (isRealApiKey(env.SENDGRID_API_KEY)) {
    return { configured: true, provider: 'SENDGRID', fromAddress };
  }
  return { configured: false, provider: 'SIMULATION', fromAddress };
}

function parseFromHeader(rawFrom: string): { name?: string; email: string } {
  const match = /^(.+?)\s*<([^>]+)>$/.exec(rawFrom.trim());
  if (match) {
    return { name: match[1].trim(), email: match[2].trim() };
  }
  return { email: rawFrom.trim() };
}

export async function sendEmail(
  { to, subject, html }: EmailOptions,
  options?: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch }
): Promise<boolean> {
  const recipients = (Array.isArray(to) ? to : [to])
    .map((addr) => String(addr || '').trim())
    .filter(Boolean);

  if (recipients.length === 0) return false;

  const env = options?.env || process.env;
  const fetchFn = options?.fetchImpl || fetch;
  const status = getEmailServiceStatus(env);

  // 1. Resend HTTP API
  if (status.provider === 'RESEND') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);
    try {
      const response = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: status.fromAddress,
          to: recipients,
          subject,
          html,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.text().catch(() => '');
        console.error('⚠️ [Email Service] Error enviando correo vía Resend:', errorData.slice(0, 250));
        return false;
      }
      console.log(`✅ [Email Service] Correo enviado vía Resend a ${recipients.join(', ')}`);
      return true;
    } catch (err) {
      console.error('⚠️ [Email Service] Fallo de red enviando correo vía Resend:', err);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. SendGrid v3 Mail Send API
  if (status.provider === 'SENDGRID') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);
    const parsedFrom = parseFromHeader(status.fromAddress);
    try {
      const response = await fetchFn('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.SENDGRID_API_KEY!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: recipients.map((email) => ({ email })) }],
          from: parsedFrom.name
            ? { email: parsedFrom.email, name: parsedFrom.name }
            : { email: parsedFrom.email },
          subject,
          content: [{ type: 'text/html', value: html }],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.text().catch(() => '');
        console.error('⚠️ [Email Service] Error enviando correo vía SendGrid:', errorData.slice(0, 250));
        return false;
      }
      console.log(`✅ [Email Service] Correo enviado vía SendGrid a ${recipients.join(', ')}`);
      return true;
    } catch (err) {
      console.error('⚠️ [Email Service] Fallo de red enviando correo vía SendGrid:', err);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // 3. Safe Staging / Development simulation log
  console.log(
    `📨 [Email Service - Simulación] Para: ${recipients.join(', ')} | Asunto: ${subject}`
  );
  return true;
}

/**
 * Sends a welcome email when a new user registers
 */
export async function sendWelcomeEmail(to: string, name: string): Promise<boolean> {
  const subject = '🐾 ¡Bienvenido a UbicaDog! Tu cuenta ha sido creada con éxito';
  const appUrl = process.env.CLIENT_URL || 'https://ubicadog.vercel.app';
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
          .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
          .header { background: linear-gradient(135deg, #2563EB, #1D4ED8); padding: 36px 24px; text-align: center; color: white; }
          .content { padding: 32px 28px; line-height: 1.6; }
          .card { background-color: #eff6ff; border-left: 4px solid #2563EB; padding: 16px; border-radius: 8px; margin: 20px 0; }
          .button { display: inline-block; background-color: #2563EB; color: #ffffff !important; padding: 12px 28px; border-radius: 50px; text-decoration: none; font-weight: bold; margin: 20px 0; }
          .footer { background-color: #f1f5f9; padding: 20px; text-align: center; font-size: 12px; color: #64748b; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 style="margin: 0; font-size: 28px;">🐾 UbicaDog</h1>
            <p style="margin: 8px 0 0 0; opacity: 0.9; font-size: 14px;">Red Georreferenciada de Rescate y Protección Animal</p>
          </div>
          <div class="content">
            <h2>¡Hola, ${name}! 👋</h2>
            <p>Te damos una cálida bienvenida a la comunidad de <strong>UbicaDog</strong>. Tu cuenta ha sido registrada exitosamente.</p>
            <div class="card">
              <h4 style="margin: 0 0 8px 0; color: #1e40af;">¿Qué puedes hacer ahora?</h4>
              <ul style="margin: 0; padding-left: 20px;">
                <li><strong>Registrar a tu mascota</strong> con foto completa, ficha médica y punto de hogar.</li>
                <li><strong>Activar su Placa QR y Radio Hogar Verde (150m)</strong> para monitoreo perimetral automático.</li>
                <li><strong>Reportar avistamientos callejeros</strong> en segundos para reunir mascotas con sus familias.</li>
              </ul>
            </div>
            <p style="text-align: center;">
              <a href="${appUrl}" class="button">Entrar a Mi Cuenta</a>
            </p>
            <p style="font-size: 13px; color: #64748b;">Si no fuiste tú quien creó esta cuenta, puedes ignorar este mensaje de forma segura.</p>
          </div>
          <div class="footer">
            UbicaDog • Protegiendo a nuestras mascotas con tecnología comunitaria.<br>
            Chile • 2026
          </div>
        </div>
      </body>
    </html>
  `;

  return sendEmail({ to, subject, html });
}

/**
 * Critical Emergency Email sent automatically to the owner & Plan Manada co-tutors
 * when someone scans a pet's QR collar tag outside the 150m safe home perimeter.
 */
export async function sendPerimeterEscapeAlertEmail(params: {
  toEmails: string[];
  petName: string;
  petId: string;
  distanceFormatted: string;
  scanAddress: string;
  latitude: number;
  longitude: number;
}): Promise<boolean> {
  const uniqueEmails = Array.from(
    new Set(params.toEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
  );
  if (uniqueEmails.length === 0) return false;

  const appUrl = (process.env.CLIENT_URL || 'https://ubicadog.vercel.app').replace(/\/+$/, '');
  const mapsLink = `https://www.google.com/maps/search/?api=1&query=${params.latitude},${params.longitude}`;
  const subject = `🚨 ALERTA URGENTE: Escanearon la Placa QR de ${params.petName} fuera del Radio Hogar (${params.distanceFormatted})`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
      </head>
      <body style="font-family: 'Segoe UI', Arial, sans-serif; background-color: #fef2f2; color: #0f172a; margin: 0; padding: 20px;">
        <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 2px solid #dc2626;">
          <div style="background: #dc2626; color: #ffffff; padding: 24px; text-align: center;">
            <h1 style="margin: 0; font-size: 22px;">🚨 ¡FUGA DE RADIO HOGAR DETECTADA!</h1>
            <p style="margin: 6px 0 0 0; font-size: 14px; opacity: 0.95;">${params.petName} fue escaneado a ${params.distanceFormatted} de tu hogar</p>
          </div>
          <div style="padding: 24px; line-height: 1.6;">
            <p>Un vecino acaba de escanear la <strong>Placa Inteligente QR</strong> de <strong>${params.petName}</strong> fuera del perímetro seguro de 150 metros.</p>
            <div style="background: #fef2f2; border-left: 4px solid #dc2626; padding: 14px; border-radius: 8px; margin: 16px 0;">
              <strong>📍 Ubicación detectada:</strong> ${params.scanAddress}<br>
              <strong>📏 Distancia desde casa:</strong> ${params.distanceFormatted}<br>
              <strong>🔴 Acción automática:</strong> El Radio Hogar verde se apagó y se encendió la Onda Roja de Mascota Perdida en el mapa en vivo.
            </div>
            <p style="text-align: center; margin: 24px 0;">
              <a href="${mapsLink}" style="display: inline-block; background: #dc2626; color: #ffffff; padding: 12px 22px; border-radius: 50px; text-decoration: none; font-weight: bold; margin: 4px;">Abrir Punto Exacto en Google Maps</a>
              <a href="${appUrl}/p/${params.petId}" style="display: inline-block; background: #2563eb; color: #ffffff; padding: 12px 22px; border-radius: 50px; text-decoration: none; font-weight: bold; margin: 4px;">Ver Ficha en UbicaDog</a>
            </p>
          </div>
        </div>
      </body>
    </html>
  `;

  return sendEmail({ to: uniqueEmails, subject, html });
}
