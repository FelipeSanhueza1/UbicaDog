import { Response } from 'express';
import { AuthenticatedRequest, primeAuthUserCache } from '../middleware/auth.js';
import { prisma } from '../services/prisma.js';
import { mapSubscription, mapUser, sanitizeUser } from '../services/dbMappers.js';
import { SubscriptionTier } from '../types/index.js';
import { recordSecurityEvent } from '../services/auditService.js';

export const PLANS_CONFIG = [
  {
    id: 'free',
    name: 'Plan Gratuito Comunitario',
    target: 'owner',
    priceClp: 0,
    priceLabel: 'Gratis para siempre',
    benefits: [
      'Reportar mascotas vistas en la calle ilimitadamente',
      'Acceso al mapa interactivo y avisos comunitarios',
      'Registro de hasta 1 mascota propia',
      'Alerta básica de pérdida (radio estándar)',
    ],
    maxPets: 1,
    maxCoOwners: 1,
  },
  {
    id: 'pro_owner',
    name: 'Plan Tutor Pro (Mensual)',
    target: 'owner',
    priceClp: 2990,
    priceLabel: '$2.990 CLP / mes',
    popular: true,
    benefits: [
      'Registro ILIMITADO de mascotas',
      'Radio dinámico de búsqueda ampliado al doble (x2)',
      'Alertas Push prioritarias a usuarios en 5 km',
      'Descarga ilimitada de fichas QR + Radio Hogar Verde (150m)',
      'Registro médico/vacunas offline + Afiche/Flyer automático incluido',
    ],
    maxPets: 999,
    maxCoOwners: 1,
  },
  {
    id: 'pro_annual',
    name: 'Plan Tutor Pro (Anual)',
    target: 'owner',
    priceClp: 24990,
    priceLabel: '$24.990 CLP / año',
    savingsBadge: 'Ahorra 3 meses',
    benefits: [
      'Todos los beneficios del Plan Tutor Pro todo el año',
      'Ahorro directo de más de $10.800 CLP anuales',
      'Radio de búsqueda x2 y Alertas Push prioritarias en 5 km',
      'Placas QR descargables + Radio Hogar Verde (150m) ilimitados',
      'Afiche/Flyer automático para Instagram, WhatsApp y PDF A4',
    ],
    maxPets: 999,
    maxCoOwners: 1,
  },
  {
    id: 'family_pack',
    name: 'Plan Manada / Hogar Múltiple',
    target: 'owner',
    priceClp: 4990,
    priceLabel: '$4.990 CLP / mes',
    savingsBadge: 'Hasta 3 tutores',
    benefits: [
      'Hasta 3 tutores o cuidadores vinculados a las mismas mascotas',
      'Todos reciben alertas Push inmediatas si sale del Radio Hogar',
      'Mascotas ilimitadas y Radio de búsqueda ampliado (x2)',
      'Placas QR descargables + Radio Hogar Verde (150m)',
      'Afiche/Flyer automático de emergencia y ficha médica compartida',
    ],
    maxPets: 999,
    maxCoOwners: 3,
  },
  {
    id: 'store_basic',
    name: 'Plan Comercio Básico',
    target: 'store',
    priceClp: 5000,
    priceLabel: '$5.000 CLP / mes',
    benefits: [
      'Aparición verificada en el mapa comercial de UbicaDog',
      'Ficha de negocio con dirección, teléfono y WhatsApp',
      'Publicación de hasta 5 productos o servicios en vitrina',
    ],
    maxProducts: 5,
  },
  {
    id: 'store_premium',
    name: 'Plan Comercio Premium',
    target: 'store',
    priceClp: 10000,
    priceLabel: '$10.000 CLP / mes',
    popular: true,
    benefits: [
      'Pin destacado con halo dorado y logo corporativo en el mapa',
      'Catálogo ILIMITADO de artículos, accesorios y alimentos',
      'Emisión de Cupones de Descuento geolocalizados a usuarios',
    ],
    maxProducts: 999,
  },
];

export function getPlans(req: AuthenticatedRequest, res: Response) {
  return res.json({ plans: PLANS_CONFIG });
}

export async function getMySubscription(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });

  try {
    const currentTier = req.user.subscriptionTier || 'free';
    const planInfo = PLANS_CONFIG.find((p) => p.id === currentTier) || PLANS_CONFIG[0];
    const petCount = await prisma.pet.count({
      where: { ownerId: req.user.id },
    });

    return res.json({
      subscription: {
        tier: currentTier,
        plan: planInfo,
        currentPetCount: petCount,
        canAddMorePets: currentTier !== 'free' || petCount < 1,
        maxAllowedPets: planInfo.maxPets,
      },
    });
  } catch (error) {
    console.error('getMySubscription error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al consultar suscripción.' });
  }
}

export async function subscribeToPlan(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });

  try {
    const { tier } = req.body;
    const validTiers: SubscriptionTier[] = [
      'free',
      'pro_owner',
      'pro_annual',
      'family_pack',
      'store_basic',
      'store_premium',
    ];

    if (!validTiers.includes(tier)) {
      return res.status(400).json({ code: 'INVALID_PLAN', error: 'Plan de suscripción no válido.' });
    }

    const plan = PLANS_CONFIG.find((p) => p.id === tier);
    if (plan && plan.priceClp > 0 && req.user.role !== 'admin') {
      recordSecurityEvent({
        event: 'SUBSCRIPTION_BYPASS_BLOCKED',
        severity: 'warn',
        actorId: req.user.id,
        actorEmail: req.user.email,
        ip: req.ip,
        detail: `Intento directo de activar plan pagado (${tier}) sin pasarela de pago.`,
      });
      return res.status(403).json({
        code: 'PAYMENT_REQUIRED',
        error:
          'Los planes pagados deben contratarse completando el pago seguro vía Mercado Pago Chile o Flow.cl.',
      });
    }

    const durationDays = tier === 'pro_annual' ? 365 : 30;
    const periodEnd = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    const [updatedUserRow, createdSubRow] = await prisma.$transaction([
      prisma.user.update({
        where: { id: req.user.id },
        data: { subscriptionTier: tier },
      }),
      prisma.subscription.create({
        data: {
          id: `sub_${Date.now()}`,
          userId: req.user.id,
          tier,
          status: 'active',
          currentPeriodEnd: periodEnd,
          priceClp: plan?.priceClp || 0,
        },
      }),
    ]);

    const mappedUser = mapUser(updatedUserRow);
    primeAuthUserCache(mappedUser);

    return res.json({
      message: `¡Suscripción actualizada exitosamente a ${plan?.name}!`,
      subscription: mapSubscription(createdSubRow),
      user: sanitizeUser(mappedUser),
    });
  } catch (error) {
    console.error('subscribeToPlan error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al actualizar la suscripción.' });
  }
}
