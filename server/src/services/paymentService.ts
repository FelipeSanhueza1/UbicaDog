import crypto from 'crypto';
import axios from 'axios';
import { prisma } from './prisma.js';
import { mapPet } from './dbMappers.js';
import { calculateEstimatedRadius } from './geoService.js';
import { broadcastRadarWave, emitSocketEvent } from './socketService.js';
import { sendPushByProximity } from './pushService.js';
import { invalidateAuthUserCache } from '../middleware/auth.js';
import { SubscriptionTier } from '../types/index.js';
import { recordSecurityEvent } from './auditService.js';

export type PaymentProviderId = 'mercadopago' | 'flow';

export type PaymentProductType =
  | 'subscription'
  | 'plate_digital'
  | 'plate_physical'
  | 'red_alert_72h'
  | 'flyer';

export interface PaymentProviderStatus {
  id: PaymentProviderId;
  name: string;
  subtitle: string;
  badges: string[];
  configured: boolean;
  mode: 'production' | 'sandbox' | 'demo';
}

export interface ResolvedOrderPricing {
  amountClp: number;
  title: string;
  description: string;
  tier?: SubscriptionTier;
}

const SUBSCRIPTION_PRICES_CLP: Record<string, { amountClp: number; title: string }> = {
  pro_owner: { amountClp: 2990, title: 'UbicaDog Plan Tutor Pro (Mensual)' },
  pro_annual: { amountClp: 24990, title: 'UbicaDog Plan Tutor Pro (Anual - Ahorra 3 meses)' },
  family_pack: { amountClp: 4990, title: 'UbicaDog Plan Manada / Hogar Múltiple (Mensual)' },
  store_basic: { amountClp: 5000, title: 'UbicaDog Plan Tienda Básico (Mensual)' },
  store_premium: { amountClp: 10000, title: 'UbicaDog Plan Tienda Premium (Mensual)' },
};

/**
 * Generates Flow.cl HMAC-SHA256 signature (`s`):
 * 1. Exclude `s`
 * 2. Sort parameter keys alphabetically ascending
 * 3. Concatenate `key + value` continuously without separators
 * 4. Compute HMAC-SHA256 hex digest with FLOW_SECRET_KEY
 */
export function signFlowParams(
  params: Record<string, string | number>,
  secretKey: string
): string {
  const sortedKeys = Object.keys(params)
    .filter((k) => k !== 's' && params[k] !== undefined && params[k] !== null)
    .sort();

  let payloadToSign = '';
  for (const key of sortedKeys) {
    payloadToSign += `${key}${params[key]}`;
  }

  return crypto.createHmac('sha256', secretKey).update(payloadToSign).digest('hex');
}

/**
 * Verifies Mercado Pago optional x-signature HMAC header when MP_WEBHOOK_SECRET is configured.
 * Format of x-signature: "ts=1704908010,v1=618c85345248dd820d5fd456117c2ab2ef8eda45a0282ff693eac24131a5e839"
 */
export function verifyMercadoPagoWebhookSignature(params: {
  xSignatureHeader?: string;
  xRequestIdHeader?: string;
  dataId?: string;
  webhookSecret?: string;
}): boolean {
  const { xSignatureHeader, xRequestIdHeader, dataId, webhookSecret } = params;
  if (!webhookSecret) return true;
  if (!xSignatureHeader || !dataId) return false;

  const parts = xSignatureHeader.split(',');
  let ts = '';
  let v1 = '';
  for (const part of parts) {
    const [k, val] = part.split('=');
    if (k?.trim() === 'ts') ts = (val || '').trim();
    if (k?.trim() === 'v1') v1 = (val || '').trim();
  }
  if (!ts || !v1) return false;

  const manifestParts = [`id:${dataId}`];
  if (xRequestIdHeader) {
    manifestParts.push(`request-id:${xRequestIdHeader}`);
  }
  manifestParts.push(`ts:${ts}`);
  const manifest = `${manifestParts.join(';')};`;

  const computed = crypto.createHmac('sha256', webhookSecret).update(manifest).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(v1, 'hex'));
  } catch {
    return false;
  }
}

function isRealSecret(value?: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes('placeholder') || trimmed.includes('YOUR_') || trimmed.includes('TU_')) {
    return false;
  }
  return trimmed.length >= 10;
}

export function getPaymentProvidersStatus(): PaymentProviderStatus[] {
  const mpToken = process.env.MP_ACCESS_TOKEN?.trim();
  const mpConfigured = isRealSecret(mpToken);
  const mpIsSandbox =
    Boolean(mpToken?.startsWith('TEST-')) || process.env.MP_SANDBOX === 'true';

  const flowApiKey = process.env.FLOW_API_KEY?.trim();
  const flowSecret = process.env.FLOW_SECRET_KEY?.trim();
  const flowConfigured = isRealSecret(flowApiKey) && isRealSecret(flowSecret);
  const flowApiUrl = getFlowBaseApiUrl();
  const flowIsSandbox = flowApiUrl.includes('sandbox');

  return [
    {
      id: 'mercadopago',
      name: 'Mercado Pago Chile',
      subtitle: 'Webpay Débito/Crédito, CuentaRUT, MACH, Tenpo y saldo Mercado Pago',
      badges: ['CuentaRUT / Débito', 'Crédito en cuotas', 'MACH / Tenpo'],
      configured: mpConfigured,
      mode: !mpConfigured ? 'demo' : mpIsSandbox ? 'sandbox' : 'production',
    },
    {
      id: 'flow',
      name: 'Flow.cl',
      subtitle: 'Webpay Plus (Transbank), Redcompra, Khipu, MACH y Servipag',
      badges: ['Webpay Plus', 'Redcompra', 'Khipu / Servipag'],
      configured: flowConfigured,
      mode: !flowConfigured ? 'demo' : flowIsSandbox ? 'sandbox' : 'production',
    },
  ];
}

export function getFlowBaseApiUrl(): string {
  if (process.env.FLOW_API_URL?.trim()) {
    return process.env.FLOW_API_URL.trim().replace(/\/+$/, '');
  }
  if (process.env.FLOW_ENV === 'production') {
    return 'https://www.flow.cl/api';
  }
  return 'https://sandbox.flow.cl/api';
}

/**
 * Authoritative server-side CLP pricing table. Never trusts client-provided prices.
 */
export function resolveOrderPricing(
  productType: PaymentProductType,
  tier?: string,
  petName?: string
): ResolvedOrderPricing | null {
  const suffix = petName ? ` (${petName})` : '';

  switch (productType) {
    case 'subscription': {
      if (!tier || !SUBSCRIPTION_PRICES_CLP[tier]) return null;
      const info = SUBSCRIPTION_PRICES_CLP[tier];
      return {
        amountClp: info.amountClp,
        title: info.title,
        description: `Suscripción oficial UbicaDog - ${info.title}`,
        tier: tier as SubscriptionTier,
      };
    }
    case 'plate_digital':
      return {
        amountClp: 4500,
        title: `Placa QR Oficial Digital UbicaDog${suffix}`,
        description: 'Kit digital alta resolución + desbloqueo de Radio Hogar Verde (150m)',
      };
    case 'plate_physical':
      return {
        amountClp: 7990,
        title: `Placa Metálica Grabada + Envío a Domicilio${suffix}`,
        description: 'Placa física grabada con despacho + QR digital inmediato y Radio Hogar Verde',
      };
    case 'red_alert_72h':
      return {
        amountClp: 1990,
        title: `Pase Impulso Alerta Roja 72 Horas${suffix}`,
        description: 'Pin rojo prioritario por 72h + difusión Push de emergencia en 5 km',
      };
    case 'flyer':
      return {
        amountClp: 990,
        title: `Afiche / Flyer Automático de Rescate${suffix}`,
        description: 'Descarga PNG vertical para Instagram/WhatsApp + cartel A4 imprimible con QR',
      };
    default:
      return null;
  }
}

/**
 * Guarantees the browser returns to the exact same origin where the user's JWT token lives in localStorage,
 * preventing cross-origin session drops while guarding against open-redirect tampering.
 */
export function resolveSafeReturnUrl(params: {
  requestedReturnUrl?: string;
  requestOrigin?: string;
  defaultPath?: string;
}): string {
  const defaultPath = params.defaultPath?.startsWith('/')
    ? params.defaultPath
    : `/${params.defaultPath || 'pricing'}`;

  const envClientUrl = process.env.CLIENT_URL?.trim();
  const allowedList = (process.env.CLIENT_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isTrustedHost = (urlObj: URL, reqOriginUrl: URL | null): boolean => {
    if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') return false;
    if (reqOriginUrl && urlObj.origin === reqOriginUrl.origin) return true;
    if (envClientUrl) {
      try {
        if (urlObj.origin === new URL(envClientUrl).origin) return true;
      } catch {
        // Ignore malformed env CLIENT_URL
      }
    }
    if (allowedList.includes(urlObj.origin)) return true;
    if (
      urlObj.hostname === 'localhost' ||
      urlObj.hostname === '127.0.0.1' ||
      urlObj.hostname.endsWith('.vercel.app')
    ) {
      return true;
    }
    return false;
  };

  let reqOriginObj: URL | null = null;
  if (params.requestOrigin) {
    try {
      const parsed = new URL(params.requestOrigin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        reqOriginObj = parsed;
      }
    } catch {
      reqOriginObj = null;
    }
  }

  if (params.requestedReturnUrl) {
    try {
      const candidate = new URL(params.requestedReturnUrl);
      if (isTrustedHost(candidate, reqOriginObj)) {
        // Strip old query parameters so checkout return params remain clean
        return `${candidate.origin}${candidate.pathname}`;
      }
    } catch {
      // Fallback below
    }
  }

  if (reqOriginObj) {
    return `${reqOriginObj.origin}${defaultPath}`;
  }

  if (envClientUrl) {
    try {
      const envParsed = new URL(envClientUrl);
      return `${envParsed.origin}${defaultPath}`;
    } catch {
      // Fallback below
    }
  }

  return `http://localhost:5173${defaultPath}`;
}

export function appendQueryParams(baseUrl: string, query: Record<string, string>): string {
  const urlObj = new URL(baseUrl);
  for (const [key, val] of Object.entries(query)) {
    urlObj.searchParams.set(key, val);
  }
  return urlObj.toString();
}

/**
 * Creates a real Mercado Pago Chile Checkout Pro preference via official REST API v1.
 */
export async function createMercadoPagoCheckout(params: {
  orderId: string;
  title: string;
  description: string;
  amountClp: number;
  payerEmail: string;
  payerName: string;
  returnBaseUrl: string;
  backendBaseUrl: string;
}): Promise<{ checkoutUrl: string; preferenceId: string; mode: 'sandbox' | 'production' }> {
  const accessToken = process.env.MP_ACCESS_TOKEN?.trim();
  if (!accessToken || !isRealSecret(accessToken)) {
    throw new Error('MP_ACCESS_TOKEN no configurado.');
  }

  const isSandbox = accessToken.startsWith('TEST-') || process.env.MP_SANDBOX === 'true';
  const successUrl = appendQueryParams(params.returnBaseUrl, {
    checkout_success: 'true',
    provider: 'mercadopago',
    order_id: params.orderId,
  });
  const failureUrl = appendQueryParams(params.returnBaseUrl, {
    checkout_cancel: 'true',
    provider: 'mercadopago',
    order_id: params.orderId,
  });
  const pendingUrl = appendQueryParams(params.returnBaseUrl, {
    checkout_pending: 'true',
    provider: 'mercadopago',
    order_id: params.orderId,
  });

  const isPublicBackend =
    params.backendBaseUrl.startsWith('https://') &&
    !params.backendBaseUrl.includes('localhost') &&
    !params.backendBaseUrl.includes('127.0.0.1');

  const preferenceBody: Record<string, any> = {
    items: [
      {
        id: params.orderId,
        title: params.title,
        description: params.description,
        currency_id: 'CLP',
        quantity: 1,
        unit_price: Math.round(params.amountClp),
      },
    ],
    payer: {
      email: params.payerEmail,
      name: params.payerName,
    },
    external_reference: params.orderId,
    back_urls: {
      success: successUrl,
      failure: failureUrl,
      pending: pendingUrl,
    },
    statement_descriptor: 'UBICADOG',
  };

  // Mercado Pago requires HTTPS back_urls.success when auto_return is set
  if (successUrl.startsWith('https://')) {
    preferenceBody.auto_return = 'approved';
  }

  if (isPublicBackend) {
    preferenceBody.notification_url = `${params.backendBaseUrl}/api/payments/mercadopago/webhook`;
  }

  const response = await axios.post(
    'https://api.mercadopago.com/checkout/preferences',
    preferenceBody,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    }
  );

  const checkoutUrl = isSandbox
    ? response.data.sandbox_init_point || response.data.init_point
    : response.data.init_point;

  if (!checkoutUrl) {
    throw new Error('Mercado Pago no devolvió una URL de checkout válida.');
  }

  return {
    checkoutUrl,
    preferenceId: String(response.data.id || ''),
    mode: isSandbox ? 'sandbox' : 'production',
  };
}

/**
 * Queries Mercado Pago REST API v1 to verify an approved payment by paymentId or external_reference (orderId).
 */
export async function verifyMercadoPagoPaymentFromApi(params: {
  paymentId?: string;
  orderId: string;
}): Promise<{
  status: 'approved' | 'pending' | 'rejected';
  externalPaymentId?: string;
  amountClp?: number;
  externalReference?: string;
}> {
  const accessToken = process.env.MP_ACCESS_TOKEN?.trim();
  if (!accessToken || !isRealSecret(accessToken)) {
    return { status: 'pending' };
  }

  const headers = { Authorization: `Bearer ${accessToken}` };

  if (params.paymentId) {
    const res = await axios.get(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(params.paymentId)}`,
      { headers, timeout: 12000 }
    );
    const data = res.data;
    const rawStatus = String(data.status || '');
    return {
      status:
        rawStatus === 'approved'
          ? 'approved'
          : rawStatus === 'rejected' || rawStatus === 'cancelled'
          ? 'rejected'
          : 'pending',
      externalPaymentId: String(data.id || params.paymentId),
      amountClp: Number(data.transaction_amount || 0),
      externalReference: data.external_reference ? String(data.external_reference) : undefined,
    };
  }

  // Fallback search by external_reference when browser returned without payment_id query param
  const searchRes = await axios.get('https://api.mercadopago.com/v1/payments/search', {
    params: {
      external_reference: params.orderId,
      sort: 'date_created',
      criteria: 'desc',
    },
    headers,
    timeout: 12000,
  });

  const results: any[] = searchRes.data?.results || [];
  const approved = results.find((r) => r.status === 'approved');
  if (approved) {
    return {
      status: 'approved',
      externalPaymentId: String(approved.id),
      amountClp: Number(approved.transaction_amount || 0),
      externalReference: String(approved.external_reference || params.orderId),
    };
  }

  const latest = results[0];
  if (!latest) return { status: 'pending' };

  return {
    status:
      latest.status === 'rejected' || latest.status === 'cancelled' ? 'rejected' : 'pending',
    externalPaymentId: String(latest.id),
    amountClp: Number(latest.transaction_amount || 0),
    externalReference: latest.external_reference ? String(latest.external_reference) : undefined,
  };
}

/**
 * Creates a real Flow.cl payment order via official Flow REST API (`/payment/create`) signed with HMAC-SHA256.
 */
export async function createFlowCheckout(params: {
  orderId: string;
  subject: string;
  amountClp: number;
  payerEmail: string;
  backendBaseUrl: string;
}): Promise<{ checkoutUrl: string; flowToken: string; flowOrder?: string; mode: 'sandbox' | 'production' }> {
  const apiKey = process.env.FLOW_API_KEY?.trim();
  const secretKey = process.env.FLOW_SECRET_KEY?.trim();
  if (!apiKey || !secretKey || !isRealSecret(apiKey) || !isRealSecret(secretKey)) {
    throw new Error('FLOW_API_KEY o FLOW_SECRET_KEY no configuradas.');
  }

  const flowBaseUrl = getFlowBaseApiUrl();
  const isSandbox = flowBaseUrl.includes('sandbox');

  const flowParams: Record<string, string | number> = {
    apiKey,
    commerceOrder: params.orderId,
    subject: params.subject.slice(0, 250),
    currency: 'CLP',
    amount: Math.round(params.amountClp),
    email: params.payerEmail,
    urlConfirmation: `${params.backendBaseUrl}/api/payments/flow/webhook`,
    urlReturn: `${params.backendBaseUrl}/api/payments/flow/return?orderId=${encodeURIComponent(params.orderId)}`,
  };

  const signature = signFlowParams(flowParams, secretKey);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(flowParams)) {
    body.append(k, String(v));
  }
  body.append('s', signature);

  const response = await axios.post(`${flowBaseUrl}/payment/create`, body.toString(), {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    timeout: 15000,
  });

  const url = response.data?.url;
  const token = response.data?.token;
  if (!url || !token) {
    throw new Error('Flow.cl no devolvió url y token válidos.');
  }

  return {
    checkoutUrl: `${url}?token=${encodeURIComponent(String(token))}`,
    flowToken: String(token),
    flowOrder: response.data?.flowOrder ? String(response.data.flowOrder) : undefined,
    mode: isSandbox ? 'sandbox' : 'production',
  };
}

/**
 * Queries Flow.cl `GET /payment/getStatus` signed with HMAC-SHA256.
 * Flow status codes: 1 = Pendiente, 2 = Pagada, 3 = Rechazada, 4 = Anulada.
 */
export async function verifyFlowPaymentByToken(token: string): Promise<{
  status: 'paid' | 'pending' | 'rejected' | 'canceled';
  commerceOrder?: string;
  flowOrder?: string;
  amountClp?: number;
}> {
  const apiKey = process.env.FLOW_API_KEY?.trim();
  const secretKey = process.env.FLOW_SECRET_KEY?.trim();
  if (!apiKey || !secretKey || !isRealSecret(apiKey) || !isRealSecret(secretKey)) {
    return { status: 'pending' };
  }

  const flowBaseUrl = getFlowBaseApiUrl();
  const queryParams: Record<string, string> = {
    apiKey,
    token,
  };
  const signature = signFlowParams(queryParams, secretKey);

  const response = await axios.get(`${flowBaseUrl}/payment/getStatus`, {
    params: {
      ...queryParams,
      s: signature,
    },
    timeout: 12000,
  });

  const rawStatus = Number(response.data?.status);
  const mappedStatus =
    rawStatus === 2
      ? 'paid'
      : rawStatus === 3
      ? 'rejected'
      : rawStatus === 4
      ? 'canceled'
      : 'pending';

  return {
    status: mappedStatus,
    commerceOrder: response.data?.commerceOrder ? String(response.data.commerceOrder) : undefined,
    flowOrder: response.data?.flowOrder ? String(response.data.flowOrder) : undefined,
    amountClp: response.data?.amount !== undefined ? Number(response.data.amount) : undefined,
  };
}

function isPaidSubscriptionTier(tier?: string | null, role?: string | null): boolean {
  if (role === 'admin') return true;
  return Boolean(tier && tier !== 'free');
}

/**
 * Idempotently fulfills a PaymentOrder in PostgreSQL (unlocking Subscription, QR Plate, Red Alert 72h, or Flyer).
 */
export async function fulfillPaymentOrder(orderId: string, externalId?: string) {
  const existing = await prisma.paymentOrder.findUnique({ where: { id: orderId } });
  if (!existing) return null;

  // Idempotency guard: only fulfill once
  if (existing.status === 'paid') {
    return existing;
  }

  const now = new Date();

  // Atomic conditional transition (pending -> paid) to prevent race conditions under parallel webhooks
  if (typeof (prisma.paymentOrder as any).updateMany === 'function') {
    const claim = await prisma.paymentOrder.updateMany({
      where: {
        id: orderId,
        status: { not: 'paid' },
      },
      data: {
        status: 'paid',
        paidAt: now,
        ...(externalId ? { externalId } : {}),
      },
    });
    if (claim.count === 0) {
      return (await prisma.paymentOrder.findUnique({ where: { id: orderId } })) || existing;
    }
  }

  const updatedOrder = await prisma.paymentOrder.update({
    where: { id: orderId },
    data: {
      status: 'paid',
      paidAt: now,
      ...(externalId ? { externalId } : {}),
    },
  });

  recordSecurityEvent({
    event: 'PAYMENT_FULFILLED',
    severity: 'info',
    actorId: updatedOrder.userId,
    detail: `Orden ${updatedOrder.id} (${updatedOrder.productType} - $${updatedOrder.amountClp} CLP) acreditada vía ${updatedOrder.provider}.`,
  });

  if (updatedOrder.productType === 'subscription' && updatedOrder.tier) {
    const durationDays = updatedOrder.tier === 'pro_annual' ? 365 : 30;
    const periodEnd = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
    const subRecordId = `sub_${updatedOrder.id}`;

    await prisma.$transaction([
      prisma.user.update({
        where: { id: updatedOrder.userId },
        data: { subscriptionTier: updatedOrder.tier },
      }),
      prisma.subscription.upsert({
        where: { id: subRecordId },
        update: {
          tier: updatedOrder.tier,
          status: 'active',
          currentPeriodEnd: periodEnd,
          priceClp: updatedOrder.amountClp,
          stripeSubscriptionId: externalId || updatedOrder.externalId || null,
        },
        create: {
          id: subRecordId,
          userId: updatedOrder.userId,
          tier: updatedOrder.tier,
          status: 'active',
          currentPeriodEnd: periodEnd,
          priceClp: updatedOrder.amountClp,
          stripeSubscriptionId: externalId || updatedOrder.externalId || null,
        },
      }),
    ]);
    invalidateAuthUserCache(updatedOrder.userId);
  } else if (updatedOrder.productType === 'plate_digital' && updatedOrder.petId) {
    const petRow = await prisma.pet.update({
      where: { id: updatedOrder.petId },
      data: { hasPurchasedPlate: true },
    });
    emitSocketEvent('pet:updated', mapPet(petRow));
  } else if (updatedOrder.productType === 'plate_physical' && updatedOrder.petId) {
    const petRow = await prisma.pet.update({
      where: { id: updatedOrder.petId },
      data: {
        hasPurchasedPlate: true,
        hasPhysicalPlateOrder: true,
        ...(updatedOrder.shippingAddress ? { plateShippingAddress: updatedOrder.shippingAddress } : {}),
      },
    });
    emitSocketEvent('pet:updated', mapPet(petRow));
  } else if (updatedOrder.productType === 'flyer' && updatedOrder.petId) {
    const petRow = await prisma.pet.update({
      where: { id: updatedOrder.petId },
      data: { hasPurchasedFlyer: true },
    });
    emitSocketEvent('pet:updated', mapPet(petRow));
  } else if (updatedOrder.productType === 'red_alert_72h' && updatedOrder.petId) {
    const currentPet = await prisma.pet.findUnique({
      where: { id: updatedOrder.petId },
      include: { owner: { select: { subscriptionTier: true, role: true } } },
    });
    if (currentPet) {
      const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
      const updatedPetRow = await prisma.pet.update({
        where: { id: currentPet.id },
        data: {
          isLost: true,
          lostSince: currentPet.lostSince ?? now,
          homeRadioActive: false,
          redAlertUntil: expiresAt,
        },
      });
      const pet = mapPet(updatedPetRow);
      const ownerPaid = isPaidSubscriptionTier(
        currentPet.owner?.subscriptionTier,
        currentPet.owner?.role
      );
      const baseRadius = calculateEstimatedRadius(pet.species, pet.size, pet.lostSince!);
      const multiplier = ownerPaid ? 2 : 1;
      const radiusMeters = Math.max(baseRadius.radiusMeters * multiplier, 3000);
      const formattedRadius =
        radiusMeters >= 1000 ? `${(radiusMeters / 1000).toFixed(1)} km` : `${radiusMeters} m`;

      emitSocketEvent('pet:home-radio:updated', pet);
      broadcastRadarWave({
        type: 'lost_pet',
        title: `🔥 ALERTA ROJA 72H: ¡AYUDA A ENCONTRAR A ${pet.name.toUpperCase()}!`,
        message: `Difusión prioritaria activada en toda la comuna (${pet.homeAddress}). Radio activo: ${formattedRadius}.`,
        latitude: pet.lastSeenLatitude ?? pet.homeLatitude,
        longitude: pet.lastSeenLongitude ?? pet.homeLongitude,
        radiusMeters: Math.max(5000, radiusMeters),
        data: {
          petId: pet.id,
          petName: pet.name,
          photoUrl: pet.photoUrl,
          species: pet.species,
          breed: pet.breed,
          centerLatitude: pet.lastSeenLatitude ?? pet.homeLatitude,
          centerLongitude: pet.lastSeenLongitude ?? pet.homeLongitude,
          homeAddress: pet.homeAddress,
          daysLost: baseRadius.daysLost,
          radiusMeters,
          formattedRadius,
          lostSince: pet.lostSince,
          rewardAmount: pet.rewardAmount,
          ownerId: pet.ownerId,
          isRedAlertActive: true,
          redAlertUntil: expiresAt.toISOString(),
        },
      });

      void sendPushByProximity(
        pet.lastSeenLatitude ?? pet.homeLatitude,
        pet.lastSeenLongitude ?? pet.homeLongitude,
        5000,
        {
          title: `🔥 ALERTA ROJA 72H en tu barrio: ${pet.name}`,
          body: `${pet.breed} extraviado cerca de ${pet.homeAddress}. Toca para ayudar a su familia.`,
          url: `/p/${pet.id}`,
          tag: `red-alert-${pet.id}`,
          urgent: true,
          type: 'lost_pet',
        },
        [pet.ownerId]
      );
    }
  }

  return updatedOrder;
}
