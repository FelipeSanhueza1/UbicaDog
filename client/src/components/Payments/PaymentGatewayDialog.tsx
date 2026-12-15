import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Button,
  Box,
  Stack,
  Chip,
  IconButton,
  Alert,
  CircularProgress,
  Radio,
} from '@mui/material';
import {
  Close as CloseIcon,
  Lock as LockIcon,
  AccountBalanceWallet as MpIcon,
  CreditCard as FlowIcon,
  CheckCircle as CheckIcon,
} from '@mui/icons-material';
import { api } from '../../services/api';
import {
  PaymentProductType,
  PaymentProviderId,
  PaymentProviderStatus,
  SubscriptionTier,
} from '../../types';

const DEFAULT_PROVIDERS: PaymentProviderStatus[] = [
  {
    id: 'mercadopago',
    name: 'Mercado Pago Chile',
    subtitle: 'Webpay Débito/Crédito, CuentaRUT, MACH, Tenpo y saldo Mercado Pago',
    badges: ['CuentaRUT / Débito', 'Crédito en cuotas', 'MACH / Tenpo'],
    configured: false,
    mode: 'demo',
  },
  {
    id: 'flow',
    name: 'Flow.cl',
    subtitle: 'Webpay Plus (Transbank), Redcompra, Khipu, MACH y Servipag',
    badges: ['Webpay Plus', 'Redcompra', 'Khipu / Servipag'],
    configured: false,
    mode: 'demo',
  },
];

export interface PaymentCheckoutTarget {
  productType: PaymentProductType;
  title: string;
  subtitle?: string;
  priceLabel: string;
  tier?: SubscriptionTier;
  petId?: string;
  shippingAddress?: string;
  returnPath: string;
}

interface PaymentGatewayDialogProps {
  open: boolean;
  target: PaymentCheckoutTarget | null;
  onClose: () => void;
}

export const PaymentGatewayDialog: React.FC<PaymentGatewayDialogProps> = ({
  open,
  target,
  onClose,
}) => {
  const [providers, setProviders] = useState<PaymentProviderStatus[]>(DEFAULT_PROVIDERS);
  const [selectedProvider, setSelectedProvider] = useState<PaymentProviderId>('mercadopago');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    let mounted = true;

    api
      .get('/payments/providers')
      .then((res) => {
        if (mounted && Array.isArray(res.data?.providers) && res.data.providers.length > 0) {
          setProviders(res.data.providers);
          // Preselect first live/sandbox configured provider if one is configured
          const firstConfigured = res.data.providers.find(
            (p: PaymentProviderStatus) => p.configured
          );
          if (firstConfigured) {
            setSelectedProvider(firstConfigured.id);
          }
        }
      })
      .catch(() => {
        // Keep default provider definitions silently
      });

    return () => {
      mounted = false;
    };
  }, [open]);

  if (!target) return null;

  const handleProceedToPayment = async () => {
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const returnPath = target.returnPath.startsWith('/')
        ? target.returnPath
        : `/${target.returnPath}`;
      const returnUrl = `${window.location.origin}${returnPath}`;

      const res = await api.post('/payments/create-checkout', {
        provider: selectedProvider,
        productType: target.productType,
        tier: target.tier,
        petId: target.petId,
        shippingAddress: target.shippingAddress,
        returnUrl,
      });

      if (res.data?.checkoutUrl) {
        window.location.assign(res.data.checkoutUrl);
        return;
      }

      setErrorMsg('La pasarela no devolvió un enlace de pago válido. Intenta nuevamente.');
      setSubmitting(false);
    } catch (err: any) {
      // Never close dialog on error — preserve user selection so they can retry or switch gateway
      setErrorMsg(
        err?.response?.data?.error ||
          'No pudimos conectar con el medio de pago seleccionado. Intenta nuevamente o prueba la otra opción.'
      );
      setSubmitting(false);
    }
  };

  const activeProviderObj =
    providers.find((p) => p.id === selectedProvider) || DEFAULT_PROVIDERS[0];

  return (
    <Dialog
      open={open}
      onClose={submitting ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: 3.5 } }}
    >
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <LockIcon color="primary" fontSize="small" />
          <Typography variant="h6" fontWeight="800">
            Elige tu Medio de Pago en Chile
          </Typography>
        </Stack>
        <IconButton
          onClick={onClose}
          disabled={submitting}
          size="small"
          aria-label="Cerrar selección de pago"
          sx={{ minWidth: 44, minHeight: 44 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ py: 2.5 }}>
        {/* Order Summary Box */}
        <Box
          sx={{
            p: 2,
            mb: 2.5,
            borderRadius: 2.5,
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(37, 99, 235, 0.14)' : 'primary.50',
            border: '1px solid',
            borderColor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.35)' : 'primary.200',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" fontWeight="700" color="text.secondary" display="block">
              RESUMEN DE COMPRA
            </Typography>
            <Typography variant="subtitle1" fontWeight="800">
              {target.title}
            </Typography>
            {target.subtitle && (
              <Typography variant="caption" color="text.secondary" display="block">
                {target.subtitle}
              </Typography>
            )}
          </Box>
          <Chip
            label={target.priceLabel}
            color="primary"
            sx={{ fontWeight: 900, fontSize: '0.9rem', height: 32 }}
          />
        </Box>

        {errorMsg && (
          <Alert
            severity="error"
            onClose={() => setErrorMsg(null)}
            sx={{ mb: 2, borderRadius: 2 }}
          >
            {errorMsg}
          </Alert>
        )}

        <Typography variant="subtitle2" fontWeight="800" gutterBottom>
          Selecciona con qué plataforma deseas pagar:
        </Typography>

        <Stack spacing={1.5} mt={1}>
          {providers.map((prov) => {
            const isSelected = selectedProvider === prov.id;
            const accentColor = prov.id === 'mercadopago' ? '#009EE3' : '#10B981';

            return (
              <Box
                key={prov.id}
                role="button"
                tabIndex={0}
                onClick={() => !submitting && setSelectedProvider(prov.id)}
                onKeyDown={(e) => {
                  if (!submitting && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setSelectedProvider(prov.id);
                  }
                }}
                sx={{
                  p: 2,
                  borderRadius: 2.5,
                  cursor: submitting ? 'default' : 'pointer',
                  border: isSelected ? `2px solid ${accentColor}` : '1px solid',
                  borderColor: isSelected ? accentColor : 'divider',
                  bgcolor: (theme) =>
                    isSelected
                      ? theme.palette.mode === 'dark'
                        ? 'rgba(37, 99, 235, 0.10)'
                        : 'rgba(37, 99, 235, 0.04)'
                      : 'background.paper',
                  transition: 'all 0.2s ease',
                  minHeight: 76,
                }}
              >
                <Stack direction="row" spacing={1.5} alignItems="flex-start">
                  <Radio
                    checked={isSelected}
                    onChange={() => setSelectedProvider(prov.id)}
                    disabled={submitting}
                    sx={{ p: 0.5, mt: -0.2 }}
                  />

                  <Box flex={1} sx={{ minWidth: 0 }}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      flexWrap="wrap"
                      gap={1}
                      mb={0.5}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        {prov.id === 'mercadopago' ? (
                          <MpIcon sx={{ color: '#009EE3' }} fontSize="small" />
                        ) : (
                          <FlowIcon sx={{ color: '#10B981' }} fontSize="small" />
                        )}
                        <Typography variant="subtitle1" fontWeight="800">
                          {prov.name}
                        </Typography>
                      </Stack>

                      {prov.mode === 'sandbox' && (
                        <Chip
                          label="Sandbox Pruebas"
                          size="small"
                          color="warning"
                          variant="outlined"
                          sx={{ fontWeight: 700, height: 22, fontSize: '0.68rem' }}
                        />
                      )}
                      {prov.mode === 'demo' && (
                        <Chip
                          label="Modo Demo Activo"
                          size="small"
                          color="info"
                          variant="outlined"
                          sx={{ fontWeight: 700, height: 22, fontSize: '0.68rem' }}
                        />
                      )}
                      {prov.mode === 'production' && (
                        <Chip
                          icon={<CheckIcon sx={{ fontSize: '13px !important' }} />}
                          label="Pago Oficial CLP"
                          size="small"
                          color="success"
                          variant="outlined"
                          sx={{ fontWeight: 700, height: 22, fontSize: '0.68rem' }}
                        />
                      )}
                    </Stack>

                    <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                      {prov.subtitle}
                    </Typography>

                    <Stack direction="row" spacing={0.6} flexWrap="wrap" gap={0.5}>
                      {prov.badges.map((badge) => (
                        <Chip
                          key={badge}
                          label={badge}
                          size="small"
                          sx={{
                            height: 22,
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            bgcolor: 'action.hover',
                          }}
                        />
                      ))}
                    </Stack>
                  </Box>
                </Stack>
              </Box>
            );
          })}
        </Stack>

        <Typography
          variant="caption"
          color="text.secondary"
          display="block"
          textAlign="center"
          mt={2.2}
        >
          🔒 Pago 100% seguro en Pesos Chilenos (CLP). Al finalizar volverás automáticamente a UbicaDog con tu sesión iniciada.
        </Typography>
      </DialogContent>

      <DialogActions sx={{ p: 2.2, gap: 1 }}>
        <Button
          variant="text"
          color="inherit"
          onClick={onClose}
          disabled={submitting}
          sx={{ minHeight: 44, fontWeight: 700 }}
        >
          Cancelar
        </Button>
        <Button
          variant="contained"
          color="primary"
          onClick={handleProceedToPayment}
          disabled={submitting}
          startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : <LockIcon />}
          sx={{ minHeight: 46, px: 3, fontWeight: 800, flex: 1 }}
        >
          {submitting
            ? `Conectando con ${activeProviderObj.name}...`
            : `Pagar con ${activeProviderObj.name}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
