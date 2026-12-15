import React, { useEffect, useState } from 'react';
import {
  Container,
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  CardActions,
  Button,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Chip,
  Alert,
  CircularProgress,
  Divider,
  Stack,
} from '@mui/material';
import {
  CheckCircle as CheckIcon,
  CreditCard as CardIcon,
  QrCode2 as QrIcon,
  LocalFireDepartment as FireIcon,
  AutoAwesome as FlyerIcon,
  AccountBalanceWallet as WalletIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { SubscriptionPlan } from '../types';
import {
  PaymentCheckoutTarget,
  PaymentGatewayDialog,
} from '../components/Payments/PaymentGatewayDialog';
import { useVerifyCheckoutReturn } from '../components/Payments/useVerifyCheckoutReturn';

export const PricingPlansPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<PaymentCheckoutTarget | null>(null);

  const { checkoutBanner, setCheckoutBanner, verifyingOrder } = useVerifyCheckoutReturn({
    refreshUser,
  });

  const fetchPlans = async () => {
    try {
      const res = await api.get('/subscriptions/plans');
      setPlans(res.data.plans || []);
    } catch (err) {
      console.error('Error fetching plans', err);
      setErrorMsg('No se pudieron cargar los planes. Verifica tu conexión de red.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchPlans();
  }, []);

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    if (!user) {
      navigate('/login');
      return;
    }

    setSuccessMsg(null);
    setErrorMsg(null);

    if (plan.id === 'free' || plan.priceClp === 0) {
      setSubscribingId(plan.id);
      try {
        const res = await api.post('/subscriptions/subscribe', { tier: plan.id });
        setSuccessMsg(res.data.message);
        await refreshUser();
      } catch (err: any) {
        setErrorMsg(
          err.response?.data?.error || 'No se pudo cambiar al plan gratuito. Intenta nuevamente.'
        );
      } finally {
        setSubscribingId(null);
      }
      return;
    }

    // Open Chilean dual payment selector (Mercado Pago Chile & Flow.cl)
    setCheckoutTarget({
      productType: 'subscription',
      title: plan.name,
      subtitle:
        plan.id === 'pro_annual'
          ? 'Suscripción anual UbicaDog • Ahorras 3 meses completos'
          : plan.id === 'family_pack'
          ? 'Hasta 3 tutores simultáneos vinculados al hogar'
          : 'Protección completa mensual para todas tus mascotas',
      priceLabel: plan.priceLabel,
      tier: plan.id,
      returnPath: '/pricing',
    });
  };

  const displayedPlans = plans.filter((p) => p.target === 'owner');

  return (
    <Container maxWidth="xl" sx={{ py: 6 }}>
      {/* Title */}
      <Box textAlign="center" mb={5}>
        <Stack
          direction="row"
          spacing={1}
          justifyContent="center"
          flexWrap="wrap"
          gap={1}
          mb={2}
        >
          <Chip
            label="100% Enfoque en Rescate"
            color="primary"
            variant="outlined"
            sx={{ fontWeight: 800 }}
          />
          <Chip
            icon={<WalletIcon sx={{ fontSize: '16px !important' }} />}
            label="Mercado Pago Chile & Flow.cl (Webpay / CuentaRUT / MACH)"
            color="success"
            variant="outlined"
            sx={{ fontWeight: 800 }}
          />
        </Stack>
        <Typography variant="h3" fontWeight="900" gutterBottom>
          Planes y Protección UbicaDog
        </Typography>
        <Typography
          variant="h6"
          color="text.secondary"
          sx={{ maxWidth: 680, mx: 'auto', fontWeight: 500 }}
        >
          Mantén a tus mascotas seguras con Radio Hogar Verde (150m), Placas QR inteligentes, alertas familiares simultáneas y ondas de rescate prioritarias.
        </Typography>
      </Box>

      {verifyingOrder && (
        <Alert
          severity="info"
          icon={<CircularProgress size={18} />}
          sx={{ mb: 4, borderRadius: 2 }}
        >
          Confirmando tu pago con la pasarela chilena y activando tu plan...
        </Alert>
      )}

      {checkoutBanner && (
        <Alert
          severity={checkoutBanner.severity}
          onClose={() => setCheckoutBanner(null)}
          sx={{ mb: 4, borderRadius: 2 }}
        >
          {checkoutBanner.text}
        </Alert>
      )}

      {successMsg && (
        <Alert severity="success" onClose={() => setSuccessMsg(null)} sx={{ mb: 4, borderRadius: 2 }}>
          {successMsg}
        </Alert>
      )}

      {errorMsg && (
        <Alert severity="error" onClose={() => setErrorMsg(null)} sx={{ mb: 4, borderRadius: 2 }}>
          {errorMsg}
        </Alert>
      )}

      {/* Subscription Plans Grid */}
      {loading ? (
        <Box display="flex" justifyContent="center" py={6}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={3} justifyContent="center" alignItems="stretch">
          {displayedPlans.map((plan) => {
            const isCurrent = user?.subscriptionTier === plan.id;

            return (
              <Grid item xs={12} sm={6} lg={3} key={plan.id}>
                <Card
                  sx={{
                    borderRadius: 4,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    position: 'relative',
                    border: plan.popular ? '2px solid #2563EB' : '1px solid',
                    borderColor: plan.popular ? 'primary.main' : 'divider',
                    boxShadow: plan.popular ? '0 12px 32px rgba(37, 99, 235, 0.16)' : 'none',
                  }}
                >
                  {plan.popular && (
                    <Box
                      sx={{
                        position: 'absolute',
                        top: 0,
                        right: 20,
                        bgcolor: 'primary.main',
                        color: 'white',
                        px: 1.5,
                        py: 0.4,
                        borderBottomLeftRadius: 8,
                        borderBottomRightRadius: 8,
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                      }}
                    >
                      Más Recomendado
                    </Box>
                  )}

                  <CardContent sx={{ p: 3.5, flexGrow: 1 }}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      mb={0.5}
                      gap={1}
                    >
                      <Typography variant="overline" color="text.secondary" fontWeight="700">
                        {plan.id === 'family_pack' ? 'HOGAR MÚLTIPLE' : 'MEMBRESÍA TUTOR'}
                      </Typography>
                      {plan.savingsBadge && (
                        <Chip
                          label={plan.savingsBadge}
                          size="small"
                          color="success"
                          sx={{ fontWeight: 800, fontSize: '0.7rem', height: 22 }}
                        />
                      )}
                    </Stack>

                    <Typography variant="h5" fontWeight="900" gutterBottom>
                      {plan.name}
                    </Typography>

                    {/* Price Tag */}
                    <Box my={2}>
                      <Typography variant="h4" fontWeight="900" color="primary.main" component="span">
                        {plan.priceLabel}
                      </Typography>
                    </Box>

                    <Divider sx={{ my: 2 }} />

                    {/* Benefits List */}
                    <List sx={{ p: 0 }}>
                      {plan.benefits.map((b, idx) => (
                        <ListItem key={idx} disableGutters sx={{ py: 0.8, alignItems: 'flex-start' }}>
                          <ListItemIcon sx={{ minWidth: 28, mt: 0.3 }}>
                            <CheckIcon color="primary" fontSize="small" />
                          </ListItemIcon>
                          <ListItemText
                            primary={b}
                            primaryTypographyProps={{ variant: 'body2', fontWeight: 600 }}
                          />
                        </ListItem>
                      ))}
                    </List>
                  </CardContent>

                  <CardActions sx={{ p: 3.5, pt: 0 }}>
                    <Button
                      fullWidth
                      size="large"
                      variant={plan.popular ? 'contained' : 'outlined'}
                      color="primary"
                      onClick={() => handleSelectPlan(plan)}
                      disabled={isCurrent || subscribingId === plan.id}
                      startIcon={
                        subscribingId === plan.id ? (
                          <CircularProgress size={20} color="inherit" />
                        ) : (
                          <CardIcon />
                        )
                      }
                      sx={{ py: 1.3, minHeight: 46, fontWeight: 800, borderRadius: 2 }}
                    >
                      {isCurrent
                        ? 'Tu Plan Actual'
                        : subscribingId === plan.id
                        ? 'Actualizando...'
                        : plan.priceClp === 0
                        ? 'Comenzar Gratis'
                        : `Elegir ${plan.priceLabel}`}
                    </Button>
                  </CardActions>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* One-Time Products & Emergency Add-ons Section */}
      <Box mt={7}>
        <Typography variant="h5" fontWeight="800" textAlign="center" gutterBottom>
          Compras Únicas y Pases de Emergencia (Sin Mensualidad)
        </Typography>
        <Typography variant="body2" color="text.secondary" textAlign="center" mb={3}>
          Disponibles directamente desde la tarjeta de cada mascota en <strong>Mis Mascotas</strong> pagando con Mercado Pago Chile o Flow.cl.
        </Typography>

        <Grid container spacing={3}>
          <Grid item xs={12} md={4}>
            <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <QrIcon color="primary" fontSize="large" />
                  <Chip label="$4.500 o $7.990 CLP" color="primary" size="small" sx={{ fontWeight: 800 }} />
                </Stack>
                <Typography variant="subtitle1" fontWeight="800" gutterBottom>
                  Placa QR Oficial + Radio Hogar Verde
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  <strong>$4.500 CLP</strong> kit digital de descarga inmediata o <strong>$7.990 CLP</strong> con envío a domicilio de placa metálica grabada. Una vez descargado el QR, desbloquea el botón <strong>"Activar radio hogar"</strong> (150m).
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <FireIcon color="error" fontSize="large" />
                  <Chip label="$1.990 CLP (Pago único)" color="error" size="small" sx={{ fontWeight: 800 }} />
                </Stack>
                <Typography variant="subtitle1" fontWeight="800" gutterBottom>
                  Pase Impulso "Alerta Roja 72 Horas"
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  En caso de extravío crítico, destaca el pin de tu mascota con borde rojo pulsante en primer lugar por 72 horas y envía una alerta Push masiva en un radio de 5 km.
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent sx={{ p: 3 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <FlyerIcon color="secondary" fontSize="large" />
                  <Chip label="$990 CLP (Gratis en Pro)" color="secondary" size="small" sx={{ fontWeight: 800 }} />
                </Stack>
                <Typography variant="subtitle1" fontWeight="800" gutterBottom>
                  Afiche / Flyer Automático en 1 Clic
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Genera al instante una imagen PNG vertical lista para Historias de Instagram y Estados de WhatsApp, más un cartel A4 imprimible con QR grande y tiras recortables de teléfono.
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Box>

      {/* Dual Chilean Payment Gateway Selector Modal */}
      <PaymentGatewayDialog
        open={Boolean(checkoutTarget)}
        target={checkoutTarget}
        onClose={() => setCheckoutTarget(null)}
      />
    </Container>
  );
};
