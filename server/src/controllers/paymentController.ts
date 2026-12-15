import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { prisma } from '../services/prisma.js';
import {
  PaymentProductType,
  PaymentProviderId,
  appendQueryParams,
  createFlowCheckout,
  createMercadoPagoCheckout,
  fulfillPaymentOrder,
  getPaymentProvidersStatus,
  resolveOrderPricing,
  resolveSafeReturnUrl,
  verifyFlowPaymentByToken,
  verifyMercadoPagoPaymentFromApi,
  verifyMercadoPagoWebhookSignature,
} from '../services/paymentService.js';

const VALID_PROVIDERS: PaymentProviderId[] = ['mercadopago', 'flow'];
const VALID_PRODUCTS: PaymentProductType[] = [
  'subscription',
  'plate_digital',
  'plate_physical',
  'red_alert_72h',
  'flyer',
];

function resolveBackendBaseUrl(req: Request): string {
  const explicit =
    process.env.BACKEND_PUBLIC_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : forwardedProto?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = req.get('host') || `localhost:${process.env.PORT || 5001}`;
  return `${proto}://${host}`;
}

export async function listPaymentProviders(_req: Request, res: Response) {
  return res.json({
    providers: getPaymentProvidersStatus(),
  });
}

export async function createPaymentCheckout(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({
      code: 'UNAUTHORIZED',
      error: 'Tu sesión expiró o no has iniciado sesión. Ingresa nuevamente para continuar.',
    });
  }

  try {
    const {
      provider,
      productType = 'subscription',
      tier,
      petId,
      shippingAddress,
      returnUrl,
    } = req.body || {};

    if (!provider || !VALID_PROVIDERS.includes(provider)) {
      return res.status(400).json({
        code: 'INVALID_PAYMENT_PROVIDER',
        error: 'Selecciona un medio de pago válido (Mercado Pago Chile o Flow.cl).',
      });
    }

    if (!VALID_PRODUCTS.includes(productType)) {
      return res.status(400).json({
        code: 'INVALID_PRODUCT_TYPE',
        error: 'Tipo de producto o plan no válido.',
      });
    }

    let petName: string | undefined;
    if (productType !== 'subscription') {
      if (!petId || typeof petId !== 'string') {
        return res.status(400).json({
          code: 'PET_ID_REQUIRED',
          error: 'Debes indicar la mascota asociada a esta compra.',
        });
      }

      const petRow = await prisma.pet.findUnique({ where: { id: petId } });
      if (!petRow) {
        return res.status(404).json({
          code: 'NOT_FOUND',
          error: 'Mascota no encontrada.',
        });
      }

      const userEmail = (req.user.email || '').toLowerCase();
      const isAllowed =
        req.user.role === 'admin' ||
        petRow.ownerId === req.user.id ||
        (Array.isArray(petRow.coOwnerEmails) &&
          petRow.coOwnerEmails.some((e) => e.toLowerCase() === userEmail));

      if (!isAllowed) {
        return res.status(403).json({
          code: 'FORBIDDEN',
          error: 'No tienes permisos para adquirir servicios sobre esta mascota.',
        });
      }

      if (
        productType === 'plate_physical' &&
        (!shippingAddress || String(shippingAddress).trim().length < 5)
      ) {
        return res.status(400).json({
          code: 'SHIPPING_ADDRESS_REQUIRED',
          error: 'Ingresa la dirección completa (calle, número y comuna) para el envío de tu placa.',
        });
      }

      petName = petRow.name;
    }

    const pricing = resolveOrderPricing(productType, tier, petName);
    if (!pricing) {
      return res.status(400).json({
        code: 'INVALID_PLAN_TIER',
        error: 'El plan o producto seleccionado no es válido.',
      });
    }

    const defaultPath = productType === 'subscription' ? '/pricing' : '/my-pets';
    const safeReturnUrl = resolveSafeReturnUrl({
      requestedReturnUrl: typeof returnUrl === 'string' ? returnUrl : undefined,
      requestOrigin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
      defaultPath,
    });

    const backendBaseUrl = resolveBackendBaseUrl(req);
    const providerInfo = getPaymentProvidersStatus().find((p) => p.id === provider);

    const order = await prisma.paymentOrder.create({
      data: {
        userId: req.user.id,
        provider,
        productType,
        tier: pricing.tier ?? null,
        petId: productType !== 'subscription' ? String(petId) : null,
        shippingAddress:
          productType === 'plate_physical' && shippingAddress
            ? String(shippingAddress).trim()
            : null,
        amountClp: pricing.amountClp,
        status: 'pending',
        returnUrl: safeReturnUrl,
        isSimulated: !providerInfo?.configured,
      },
    });

    // When live/sandbox keys are not yet configured in Render
    if (!providerInfo?.configured) {
      if (process.env.PAYMENTS_STRICT_LIVE === 'true') {
        await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { status: 'canceled' },
        });
        return res.status(503).json({
          code: 'PROVIDER_NOT_CONFIGURED',
          error: `La pasarela ${providerInfo?.name || provider} aún no tiene credenciales configuradas en el servidor.`,
        });
      }

      // Demo simulation mode: fulfill immediately in PostgreSQL and return to the EXACT SAME browser origin
      const simulatedRef = `sim_${provider}_${Date.now()}`;
      await fulfillPaymentOrder(order.id, simulatedRef);

      const demoRedirectUrl = appendQueryParams(safeReturnUrl, {
        checkout_success: 'true',
        provider,
        order_id: order.id,
        simulated: 'true',
      });

      return res.json({
        orderId: order.id,
        provider,
        mode: 'demo',
        simulated: true,
        checkoutUrl: demoRedirectUrl,
        message: `Pago de prueba aprobado vía ${providerInfo?.name || provider}.`,
      });
    }

    // Real API call: Mercado Pago Chile
    if (provider === 'mercadopago') {
      const mpResult = await createMercadoPagoCheckout({
        orderId: order.id,
        title: pricing.title,
        description: pricing.description,
        amountClp: pricing.amountClp,
        payerEmail: req.user.email,
        payerName: req.user.name,
        returnBaseUrl: safeReturnUrl,
        backendBaseUrl,
      });

      await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { externalId: mpResult.preferenceId },
      });

      return res.json({
        orderId: order.id,
        provider: 'mercadopago',
        mode: mpResult.mode,
        simulated: false,
        checkoutUrl: mpResult.checkoutUrl,
      });
    }

    // Real API call: Flow.cl
    const flowResult = await createFlowCheckout({
      orderId: order.id,
      subject: pricing.title,
      amountClp: pricing.amountClp,
      payerEmail: req.user.email,
      backendBaseUrl,
    });

    await prisma.paymentOrder.update({
      where: { id: order.id },
      data: { externalId: flowResult.flowToken },
    });

    return res.json({
      orderId: order.id,
      provider: 'flow',
      mode: flowResult.mode,
      simulated: false,
      checkoutUrl: flowResult.checkoutUrl,
    });
  } catch (error: any) {
    console.error('createPaymentCheckout error:', error?.response?.data || error);
    const providerDetail =
      error?.response?.data?.message || error?.response?.data?.error || error?.message;
    return res.status(500).json({
      code: 'PAYMENT_GATEWAY_ERROR',
      error: providerDetail
        ? `No se pudo iniciar el pago con la pasarela: ${providerDetail}`
        : 'Error al conectar con la pasarela de pago. Intenta nuevamente o elige la otra opción.',
    });
  }
}

export async function verifyPaymentOrder(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({
      code: 'UNAUTHORIZED',
      error: 'No autenticado.',
    });
  }

  try {
    const orderId = String(req.params.orderId);
    const order = await prisma.paymentOrder.findUnique({ where: { id: orderId } });

    if (!order) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        error: 'Orden de pago no encontrada.',
      });
    }

    if (order.userId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        code: 'FORBIDDEN',
        error: 'No tienes permisos para consultar esta orden.',
      });
    }

    if (order.status === 'paid') {
      return res.json({
        status: 'paid',
        order,
      });
    }

    // Actively verify with gateway if still pending
    if (order.provider === 'mercadopago' && !order.isSimulated) {
      const paymentId = req.body?.paymentId ? String(req.body.paymentId) : undefined;
      const mpCheck = await verifyMercadoPagoPaymentFromApi({
        paymentId,
        orderId: order.id,
      });

      if (
        mpCheck.status === 'approved' &&
        (mpCheck.amountClp === undefined || mpCheck.amountClp >= order.amountClp)
      ) {
        const fulfilled = await fulfillPaymentOrder(order.id, mpCheck.externalPaymentId);
        return res.json({ status: 'paid', order: fulfilled });
      }

      if (mpCheck.status === 'rejected') {
        const rejected = await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { status: 'rejected' },
        });
        return res.json({ status: 'rejected', order: rejected });
      }
    } else if (order.provider === 'flow' && !order.isSimulated) {
      const flowToken = req.body?.token
        ? String(req.body.token)
        : order.externalId || undefined;

      if (flowToken) {
        const flowCheck = await verifyFlowPaymentByToken(flowToken);
        if (
          flowCheck.status === 'paid' &&
          (flowCheck.amountClp === undefined || flowCheck.amountClp >= order.amountClp)
        ) {
          const fulfilled = await fulfillPaymentOrder(
            order.id,
            flowCheck.flowOrder || flowToken
          );
          return res.json({ status: 'paid', order: fulfilled });
        }

        if (flowCheck.status === 'rejected' || flowCheck.status === 'canceled') {
          const updated = await prisma.paymentOrder.update({
            where: { id: order.id },
            data: { status: flowCheck.status },
          });
          return res.json({ status: flowCheck.status, order: updated });
        }
      }
    }

    return res.json({
      status: order.status,
      order,
    });
  } catch (error) {
    console.error('verifyPaymentOrder error:', error);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'Error al verificar el estado del pago.',
    });
  }
}

export async function handleMercadoPagoWebhook(req: Request, res: Response) {
  try {
    const topic = String(req.body?.type || req.query?.type || req.query?.topic || '');
    const dataId = String(
      req.body?.data?.id || req.query?.['data.id'] || req.query?.id || ''
    ).trim();

    if (!dataId || (topic && topic !== 'payment')) {
      return res.status(200).json({ received: true, ignored: true });
    }

    const webhookSecret = process.env.MP_WEBHOOK_SECRET?.trim();
    const validSig = verifyMercadoPagoWebhookSignature({
      xSignatureHeader:
        typeof req.headers['x-signature'] === 'string'
          ? req.headers['x-signature']
          : undefined,
      xRequestIdHeader:
        typeof req.headers['x-request-id'] === 'string'
          ? req.headers['x-request-id']
          : undefined,
      dataId,
      webhookSecret,
    });

    if (!validSig) {
      console.warn('⚠️ Firma de webhook Mercado Pago inválida.');
      return res.status(401).json({ code: 'INVALID_SIGNATURE', error: 'Firma inválida.' });
    }

    const mpPayment = await verifyMercadoPagoPaymentFromApi({
      paymentId: dataId,
      orderId: '',
    });

    if (mpPayment.externalReference) {
      const order = await prisma.paymentOrder.findUnique({
        where: { id: mpPayment.externalReference },
      });

      if (order) {
        if (
          mpPayment.status === 'approved' &&
          (mpPayment.amountClp === undefined || mpPayment.amountClp >= order.amountClp)
        ) {
          await fulfillPaymentOrder(order.id, mpPayment.externalPaymentId || dataId);
          console.log(`✅ [Mercado Pago] Orden ${order.id} pagada y activada.`);
        } else if (mpPayment.status === 'rejected' && order.status === 'pending') {
          await prisma.paymentOrder.update({
            where: { id: order.id },
            data: { status: 'rejected' },
          });
        }
      }
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('handleMercadoPagoWebhook error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al procesar webhook MP.' });
  }
}

export async function handleFlowWebhook(req: Request, res: Response) {
  try {
    const token = String(req.body?.token || req.query?.token || '').trim();
    if (!token) {
      return res.status(400).json({ code: 'MISSING_TOKEN', error: 'Falta token de Flow.' });
    }

    const flowCheck = await verifyFlowPaymentByToken(token);
    const order = flowCheck.commerceOrder
      ? await prisma.paymentOrder.findUnique({ where: { id: flowCheck.commerceOrder } })
      : await prisma.paymentOrder.findFirst({ where: { externalId: token } });

    if (order) {
      if (
        flowCheck.status === 'paid' &&
        (flowCheck.amountClp === undefined || flowCheck.amountClp >= order.amountClp)
      ) {
        await fulfillPaymentOrder(order.id, flowCheck.flowOrder || token);
        console.log(`✅ [Flow.cl] Orden ${order.id} pagada y activada.`);
      } else if (
        (flowCheck.status === 'rejected' || flowCheck.status === 'canceled') &&
        order.status === 'pending'
      ) {
        await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { status: flowCheck.status },
        });
      }
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('handleFlowWebhook error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al procesar webhook Flow.' });
  }
}

/**
 * Flow.cl redirects the user's browser via HTTP POST (`application/x-www-form-urlencoded` with `token`)
 * to `urlReturn`. We verify the payment status and issue a 303 GET redirect back to the exact SPA origin
 * (`order.returnUrl`) so static hosting (Vercel) never receives a 405 POST and localStorage JWT remains intact.
 */
export async function handleFlowReturn(req: Request, res: Response) {
  try {
    const orderId = String(req.query?.orderId || '').trim();
    const token = String(req.body?.token || req.query?.token || '').trim();

    const order = orderId
      ? await prisma.paymentOrder.findUnique({ where: { id: orderId } })
      : token
      ? await prisma.paymentOrder.findFirst({ where: { externalId: token } })
      : null;

    const fallbackReturn = resolveSafeReturnUrl({ defaultPath: '/pricing' });
    const baseReturnUrl = order?.returnUrl || fallbackReturn;

    if (!order) {
      return res.redirect(
        303,
        appendQueryParams(baseReturnUrl, {
          checkout_cancel: 'true',
          provider: 'flow',
        })
      );
    }

    const effectiveToken = token || order.externalId || '';
    if (effectiveToken && !order.isSimulated) {
      const flowCheck = await verifyFlowPaymentByToken(effectiveToken);

      if (
        flowCheck.status === 'paid' &&
        (flowCheck.amountClp === undefined || flowCheck.amountClp >= order.amountClp)
      ) {
        await fulfillPaymentOrder(order.id, flowCheck.flowOrder || effectiveToken);
        return res.redirect(
          303,
          appendQueryParams(baseReturnUrl, {
            checkout_success: 'true',
            provider: 'flow',
            order_id: order.id,
          })
        );
      }

      if (flowCheck.status === 'pending') {
        return res.redirect(
          303,
          appendQueryParams(baseReturnUrl, {
            checkout_pending: 'true',
            provider: 'flow',
            order_id: order.id,
          })
        );
      }

      if (order.status === 'pending') {
        await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { status: flowCheck.status },
        });
      }

      return res.redirect(
        303,
        appendQueryParams(baseReturnUrl, {
          checkout_cancel: 'true',
          provider: 'flow',
          order_id: order.id,
        })
      );
    }

    const isPaid = order.status === 'paid';
    return res.redirect(
      303,
      appendQueryParams(
        baseReturnUrl,
        isPaid
          ? { checkout_success: 'true', provider: 'flow', order_id: order.id }
          : { checkout_cancel: 'true', provider: 'flow', order_id: order.id }
      )
    );
  } catch (error) {
    console.error('handleFlowReturn error:', error);
    const fallbackReturn = resolveSafeReturnUrl({ defaultPath: '/pricing' });
    return res.redirect(
      303,
      appendQueryParams(fallbackReturn, {
        checkout_cancel: 'true',
        provider: 'flow',
      })
    );
  }
}
