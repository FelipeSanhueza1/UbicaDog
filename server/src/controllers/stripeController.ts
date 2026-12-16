import { Request, Response } from 'express';
import Stripe from 'stripe';
import { AuthenticatedRequest, invalidateAuthUserCache } from '../middleware/auth.js';
import { prisma } from '../services/prisma.js';
import { resolveSafeReturnUrl } from '../services/paymentService.js';
import { SubscriptionTier } from '../types/index.js';

const stripeSecret = process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder';
const stripe = new Stripe(stripeSecret);

export async function createCheckoutSession(req: AuthenticatedRequest, res: Response) {
  try {
    const { amount, description, type, petId, tier } = req.body;

    const selectedTier = (tier || type || 'pro_owner') as SubscriptionTier;
    const defaultAmounts: Record<string, number> = {
      pro_owner: 2990,
      pro_annual: 24990,
      family_pack: 4990,
      store_basic: 5000,
      store_premium: 10000,
      red_alert_72h: 1990,
      flyer: 990,
      boost: 1990,
    };

    const parsedAmount = Number(amount) || defaultAmounts[selectedTier] || 5000;
    const safePricingReturnUrl = resolveSafeReturnUrl({
      requestedReturnUrl: req.body?.returnUrl,
      requestOrigin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
      defaultPath: '/pricing',
    });

    // In demo / test mode without active live keys, return simulated checkout confirmation on the SAME origin
    if (stripeSecret.includes('placeholder')) {
      return res.json({
        sessionId: `cs_simulated_${Date.now()}`,
        url: `${safePricingReturnUrl}?checkout_success=true&tier=${selectedTier}&amount=${parsedAmount}`,
        simulated: true,
        message: 'Sesión de pago iniciada (Modo de demostración seguro).',
      });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'clp',
            product_data: {
              name: description || `UbicaDog - Suscripción ${selectedTier.toUpperCase()}`,
              description: `Plan UbicaDog para usuario ID: ${req.user?.id || 'Invitado'}`,
            },
            unit_amount: parsedAmount,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: `${safePricingReturnUrl}?checkout_success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${safePricingReturnUrl}?checkout_cancel=true`,
      customer_email: req.user?.email,
      metadata: {
        userId: req.user?.id || 'guest',
        petId: petId || '',
        tier: selectedTier,
        type: selectedTier,
      },
    });

    return res.json({ sessionId: session.id, url: session.url });
  } catch (error) {
    console.error('Stripe error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al procesar pasarela Stripe.' });
  }
}

export async function handleStripeWebhook(req: Request, res: Response) {
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let event: Stripe.Event;

  try {
    if (webhookSecret && sig) {
      event = stripe.webhooks.constructEvent(req.body, sig as string, webhookSecret);
    } else {
      // In development / testing or simulated mode
      const rawPayload = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);
      event = JSON.parse(rawPayload);
    }
  } catch (err: any) {
    console.error('⚠️ Error al verificar firma de webhook Stripe:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    // Handle specific Stripe events
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId;
        const tier = (session.metadata?.tier || session.metadata?.type) as SubscriptionTier;

        if (
          userId &&
          tier &&
          ['pro_owner', 'pro_annual', 'family_pack', 'store_basic', 'store_premium'].includes(tier)
        ) {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true },
          });
          if (user) {
            const subRecordId = `sub_${session.id}`;
            const durationDays = tier === 'pro_annual' ? 365 : 30;
            const periodEnd = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
            const tierDefaultPrices: Record<string, number> = {
              pro_owner: 2990,
              pro_annual: 24990,
              family_pack: 4990,
              store_basic: 5000,
              store_premium: 10000,
            };
            const priceClp = session.amount_total || tierDefaultPrices[tier] || 2990;

            await prisma.$transaction([
              prisma.user.update({
                where: { id: user.id },
                data: { subscriptionTier: tier },
              }),
              prisma.subscription.upsert({
                where: { id: subRecordId },
                update: {
                  tier,
                  status: 'active',
                  currentPeriodEnd: periodEnd,
                  priceClp,
                },
                create: {
                  id: subRecordId,
                  userId: user.id,
                  tier,
                  status: 'active',
                  stripeSubscriptionId:
                    typeof session.subscription === 'string' ? session.subscription : null,
                  currentPeriodEnd: periodEnd,
                  priceClp,
                },
              }),
            ]);

            invalidateAuthUserCache(user.id);
            console.log(`✅ Suscripción activada vía Stripe para usuario ${user.email} -> ${tier}`);
          }
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const subRecord = await prisma.subscription.findFirst({
          where: { stripeSubscriptionId: subscription.id },
          select: { id: true, userId: true },
        });
        if (subRecord) {
          const user = await prisma.user.findUnique({
            where: { id: subRecord.userId },
            select: { id: true, email: true },
          });
          await prisma.$transaction([
            prisma.subscription.update({
              where: { id: subRecord.id },
              data: { status: 'canceled' },
            }),
            ...(user
              ? [
                  prisma.user.update({
                    where: { id: user.id },
                    data: { subscriptionTier: 'free' },
                  }),
                ]
              : []),
          ]);
          if (user) {
            invalidateAuthUserCache(user.id);
          }
          console.log(`ℹ️ Suscripción cancelada vía Stripe para ${user?.email || subRecord.userId}, revertido a Free`);
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        console.warn(`⚠️ Pago fallido para invoice ${invoice.id}, cliente: ${invoice.customer_email}`);
        break;
      }

      default:
        console.log(`ℹ️ Evento Stripe no manejado: ${event.type}`);
    }

    return res.json({ received: true });
  } catch (error) {
    console.error('Error processing Stripe webhook against database:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error interno al procesar webhook.' });
  }
}
