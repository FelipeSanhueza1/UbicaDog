import { useEffect, useState } from 'react';
import { api } from '../../services/api';

interface CheckoutReturnFeedback {
  severity: 'success' | 'warning' | 'error';
  text: string;
}

export function useVerifyCheckoutReturn(options: {
  refreshUser: () => Promise<void>;
  onVerifiedSuccess?: () => void | Promise<void>;
}) {
  const [checkoutBanner, setCheckoutBanner] = useState<CheckoutReturnFeedback | null>(null);
  const [verifyingOrder, setVerifyingOrder] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isSuccess = params.get('checkout_success') === 'true';
    const isPending = params.get('checkout_pending') === 'true';
    const isCancel = params.get('checkout_cancel') === 'true';
    const orderId = params.get('order_id');
    const provider = params.get('provider');
    const isSimulated = params.get('simulated') === 'true';
    const mpPaymentId = params.get('payment_id') || params.get('collection_id') || undefined;

    if (!isSuccess && !isPending && !isCancel) {
      return;
    }

    // Clean URL immediately so refreshing the browser doesn't re-trigger verification
    window.history.replaceState({}, document.title, window.location.pathname);

    const providerLabel =
      provider === 'mercadopago'
        ? 'Mercado Pago Chile'
        : provider === 'flow'
        ? 'Flow.cl'
        : 'la pasarela de pago';

    if (isCancel) {
      setCheckoutBanner({
        severity: 'error',
        text: `El proceso de pago en ${providerLabel} fue cancelado o rechazado. No se realizó ningún cargo y tu sesión sigue activa.`,
      });
      return;
    }

    const verify = async () => {
      setVerifyingOrder(true);
      try {
        if (orderId) {
          const res = await api.post(`/payments/orders/${encodeURIComponent(orderId)}/verify`, {
            paymentId: mpPaymentId,
          });
          const status = res.data?.status;

          if (status === 'paid') {
            await options.refreshUser();
            await options.onVerifiedSuccess?.();
            setCheckoutBanner({
              severity: 'success',
              text: isSimulated
                ? `¡Compra activada con éxito vía ${providerLabel} (Modo Demo)! Tu cuenta y servicios ya fueron actualizados.`
                : `¡Pago confirmado con éxito vía ${providerLabel}! Tus beneficios ya se encuentran activos.`,
            });
            return;
          }

          if (status === 'rejected' || status === 'canceled') {
            setCheckoutBanner({
              severity: 'error',
              text: `El pago en ${providerLabel} no pudo ser aprobado por el banco. Puedes intentar nuevamente con otro medio de pago.`,
            });
            return;
          }
        }

        await options.refreshUser();
        await options.onVerifiedSuccess?.();

        if (isPending) {
          setCheckoutBanner({
            severity: 'warning',
            text: `Tu pago en ${providerLabel} está en proceso de confirmación bancaria. Apenas se acredite se activará automáticamente en tu cuenta.`,
          });
        } else {
          setCheckoutBanner({
            severity: 'success',
            text: `¡Pago recibido vía ${providerLabel}! Tu cuenta ha sido actualizada.`,
          });
        }
      } catch {
        // Even if verification polling had a temporary hiccup, refresh user cleanly without logging out
        await options.refreshUser();
        await options.onVerifiedSuccess?.();
        setCheckoutBanner({
          severity: isPending ? 'warning' : 'success',
          text: `Regresaste desde ${providerLabel}. Verificando la activación automática en tu cuenta...`,
        });
      } finally {
        setVerifyingOrder(false);
      }
    };

    void verify();
  }, []);

  return {
    checkoutBanner,
    setCheckoutBanner,
    verifyingOrder,
  };
}
