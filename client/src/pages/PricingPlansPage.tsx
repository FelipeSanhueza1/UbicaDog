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
} from '@mui/material';
import {
  CheckCircle as CheckIcon,
  CreditCard as CardIcon,
  QrCode2 as QrIcon,
} from '@mui/icons-material';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { SubscriptionPlan } from '../types';

export const PricingPlansPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    fetchPlans();

    // Check URL parameters for Stripe checkout redirect return
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout_success') === 'true') {
      const tier = params.get('tier');
      setSuccessMsg(
        tier
          ? `¡Pago recibido con éxito! Tu cuenta ha sido activada en el plan ${tier.toUpperCase()}.`
          : '¡Pago confirmado con éxito! Tu suscripción se encuentra activa.'
      );
      refreshUser();
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (params.get('checkout_cancel') === 'true') {
      setErrorMsg('El proceso de checkout de Stripe fue cancelado. No se efectuó ningún cobro.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const handleSubscribe = async (tierId: string) => {
    if (!user) {
      window.location.href = '/login';
      return;
    }

    setSubscribingId(tierId);
    setSuccessMsg(null);
    setErrorMsg(null);

    try {
      if (tierId === 'free') {
        const res = await api.post('/subscriptions/subscribe', { tier: tierId });
        setSuccessMsg(res.data.message);
        await refreshUser();
      } else {
        // Initiate Stripe Checkout session
        const res = await api.post('/stripe/create-checkout-session', {
          tier: tierId,
          type: tierId,
        });

        if (res.data?.url) {
          window.location.href = res.data.url;
        } else {
          // Direct fallback
          const subRes = await api.post('/subscriptions/subscribe', { tier: tierId });
          setSuccessMsg(subRes.data.message);
          await refreshUser();
        }
      }
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.error ||
          err.message ||
          'Error de red o pasarela al procesar la suscripción. Intenta nuevamente.'
      );
    } finally {
      setSubscribingId(null);
    }
  };

  const displayedPlans = plans.filter((p) => p.target === 'owner');

  return (
    <Container maxWidth="lg" sx={{ py: 6 }}>
      {/* Title */}
      <Box textAlign="center" mb={5}>
        <Chip
          label="100% Enfoque en Rescate • Modelo por Suscripción y Placa QR"
          color="primary"
          variant="outlined"
          sx={{ fontWeight: 800, mb: 2 }}
        />
        <Typography variant="h3" fontWeight="900" gutterBottom>
          Planes y Protección UbicaDog
        </Typography>
        <Typography variant="h6" color="text.secondary" sx={{ maxWidth: 650, mx: 'auto', fontWeight: 500 }}>
          Mantén a tus mascotas protegidas con radar en tiempo real, perímetro seguro de hogar y alertas instantáneas.
        </Typography>
      </Box>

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

      {/* Plans Grid */}
      {loading ? (
        <Box display="flex" justifyContent="center" py={6}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={4} justifyContent="center" alignItems="stretch">
          {displayedPlans.map((plan) => {
            const isCurrent = user?.subscriptionTier === plan.id;

            return (
              <Grid item xs={12} md={displayedPlans.length === 2 ? 6 : 4} key={plan.id}>
                <Card
                  sx={{
                    borderRadius: 4,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    position: 'relative',
                    border: plan.popular ? '2px solid #2563EB' : '1px solid',
                    borderColor: plan.popular ? 'primary.main' : 'divider',
                    boxShadow: plan.popular ? '0 12px 32px rgba(37, 99, 235, 0.15)' : 'none',
                    transform: plan.popular ? 'scale(1.02)' : 'none',
                  }}
                >
                  {plan.popular && (
                    <Box
                      sx={{
                        position: 'absolute',
                        top: 0,
                        right: 24,
                        bgcolor: 'primary.main',
                        color: 'white',
                        px: 2,
                        py: 0.5,
                        borderBottomLeftRadius: 8,
                        borderBottomRightRadius: 8,
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                      }}
                    >
                      Más Recomendado
                    </Box>
                  )}

                  <CardContent sx={{ p: 4, flexGrow: 1 }}>
                    <Typography variant="overline" color="text.secondary" fontWeight="700">
                      {plan.target === 'owner' ? 'MEMBRESÍA FAMILIAR' : 'PLAN COMERCIAL'}
                    </Typography>

                    <Typography variant="h5" fontWeight="900" gutterBottom>
                      {plan.name}
                    </Typography>

                    {/* Price Tag */}
                    <Box my={2.5}>
                      <Typography variant="h3" fontWeight="900" color="primary.main" component="span">
                        {plan.priceLabel}
                      </Typography>
                    </Box>

                    <Divider sx={{ my: 2 }} />

                    {/* Benefits List */}
                    <List sx={{ p: 0 }}>
                      {plan.benefits.map((b, idx) => (
                        <ListItem key={idx} disableGutters sx={{ py: 1 }}>
                          <ListItemIcon sx={{ minWidth: 32 }}>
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

                  <CardActions sx={{ p: 4, pt: 0 }}>
                    <Button
                      fullWidth
                      size="large"
                      variant={plan.popular ? 'contained' : 'outlined'}
                      color="primary"
                      onClick={() => handleSubscribe(plan.id)}
                      disabled={isCurrent || subscribingId === plan.id}
                      startIcon={
                        subscribingId === plan.id ? (
                          <CircularProgress size={20} color="inherit" />
                        ) : (
                          <CardIcon />
                        )
                      }
                      sx={{ py: 1.4, fontWeight: 800, borderRadius: 2 }}
                    >
                      {isCurrent
                        ? 'Tu Plan Actual'
                        : subscribingId === plan.id
                        ? 'Procesando Stripe...'
                        : plan.priceClp === 0
                        ? 'Comenzar Gratis'
                        : `Suscribirme por ${plan.priceLabel}`}
                    </Button>
                  </CardActions>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Individual QR Plate Info Card */}
      <Box mt={6} p={3} bgcolor="action.hover" borderRadius={3} display="flex" alignItems="center" gap={2} flexWrap="wrap">
        <QrIcon color="primary" fontSize="large" />
        <Box flex={1} minWidth={240}>
          <Typography variant="subtitle1" fontWeight="800" gutterBottom>
            ¿Solo quieres la Placa QR para una mascota sin pagar mensualidad?
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Desde <strong>Mis Mascotas</strong> puedes activar la <strong>Placa Oficial QR ($4.500 CLP pago único)</strong> para tu mascota, desbloqueando el archivo imprimible de grabado y el <strong>Perímetro Seguro de Hogar (150m)</strong> con alertas de fuga en vivo.
          </Typography>
        </Box>
      </Box>
    </Container>
  );
};
