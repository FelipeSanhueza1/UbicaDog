import React, { useEffect, useState, useCallback } from 'react';
import {
  Container,
  Box,
  Typography,
  Button,
  Grid,
  Alert,
  CircularProgress,
  LinearProgress,
  Paper,
  Stack,
} from '@mui/material';
import {
  Add as AddIcon,
  Pets as PetIcon,
  InfoOutlined as InfoIcon,
  CloudOff as OfflineIcon,
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { socket } from '../services/socket';
import { Pet } from '../types';
import { LostPetRadiusCard } from '../components/Pets/LostPetRadiusCard';
import { RegisterPetDialog } from '../components/Pets/RegisterPetDialog';
import { EditPetDialog } from '../components/Pets/EditPetDialog';
import { PetFlyerDialog } from '../components/Pets/PetFlyerDialog';
import { StripeBoostModal } from '../components/Common/StripeBoostModal';
import {
  PaymentCheckoutTarget,
  PaymentGatewayDialog,
} from '../components/Payments/PaymentGatewayDialog';
import { useVerifyCheckoutReturn } from '../components/Payments/useVerifyCheckoutReturn';
import { saveOfflinePets, getOfflinePets } from '../services/offlineStorageService';

export const MyPetsPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [pets, setPets] = useState<Pet[]>(() => getOfflinePets());
  const [loading, setLoading] = useState(() => getOfflinePets().length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [editingPet, setEditingPet] = useState<Pet | null>(null);
  const [flyerPet, setFlyerPet] = useState<Pet | null>(null);
  const [boostPet, setBoostPet] = useState<Pet | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<PaymentCheckoutTarget | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(!navigator.onLine);

  const fetchPets = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.get('/pets/my-pets');
      const fetchedPets: Pet[] = res.data.pets || [];
      setPets(fetchedPets);
      saveOfflinePets(fetchedPets);
      setIsOffline(false);
    } catch (err) {
      console.warn('Network error fetching pets, loading from offline cache', err);
      const cached = getOfflinePets();
      if (cached.length > 0) {
        setPets(cached);
        setIsOffline(true);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  /**
   * Immediately updates a pet in local state & offline cache from the mutation response,
   * eliminating an unnecessary full GET /pets/my-pets round-trip after every save or toggle.
   */
  const upsertPetInState = useCallback(
    (updatedPet?: Pet) => {
      if (!updatedPet || !updatedPet.id) {
        void fetchPets();
        return;
      }
      setPets((prev) => {
        const exists = prev.some((p) => p.id === updatedPet.id);
        const next = exists
          ? prev.map((p) => (p.id === updatedPet.id ? { ...p, ...updatedPet } : p))
          : [updatedPet, ...prev];
        saveOfflinePets(next);
        return next;
      });
    },
    [fetchPets]
  );

  const { checkoutBanner, setCheckoutBanner, verifyingOrder } = useVerifyCheckoutReturn({
    refreshUser,
    onVerifiedSuccess: fetchPets,
  });

  useEffect(() => {
    if (user) {
      void fetchPets();
    }

    const handleOnline = () => {
      setIsOffline(false);
      void fetchPets();
    };
    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user, fetchPets]);

  // Real-time sync when QR perimeter escape or co-tutor edits happen
  useEffect(() => {
    const handlePetSync = (incomingPet?: Pet) => {
      if (incomingPet && incomingPet.id) {
        setPets((prev) => {
          if (!prev.some((p) => p.id === incomingPet.id)) return prev;
          const next = prev.map((p) => (p.id === incomingPet.id ? { ...p, ...incomingPet } : p));
          saveOfflinePets(next);
          return next;
        });
      } else {
        void fetchPets();
      }
    };
    const handleRadarWave = (payload: any) => {
      if (payload?.type === 'perimeter_escape' || payload?.type === 'lost_pet') {
        void fetchPets();
      }
    };

    socket.on('pet:home-radio:updated', handlePetSync);
    socket.on('pet:updated', handlePetSync);
    socket.on('radar:wave', handleRadarWave);

    return () => {
      socket.off('pet:home-radio:updated', handlePetSync);
      socket.off('pet:updated', handlePetSync);
      socket.off('radar:wave', handleRadarWave);
    };
  }, [fetchPets]);

  const activeEditingPet = editingPet ? pets.find((p) => p.id === editingPet.id) || editingPet : null;
  const activeFlyerPet = flyerPet ? pets.find((p) => p.id === flyerPet.id) || flyerPet : null;
  const activeBoostPet = boostPet ? pets.find((p) => p.id === boostPet.id) || boostPet : null;

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      {/* Soft-loading indicator during background revalidation (keeps cards mounted) */}
      {refreshing && pets.length > 0 && (
        <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />
      )}

      {/* Header */}
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight="800">
            Mis Mascotas Registradas
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Gestiona fichas, edita fotos completas, activa el Radio Hogar Verde (150m) o la Onda de Búsqueda en segundos.
          </Typography>
        </Box>
        <Button
          variant="contained"
          color="primary"
          startIcon={<AddIcon />}
          onClick={() => setRegisterOpen(true)}
          sx={{ fontWeight: 700, minHeight: 44 }}
        >
          Registrar Nueva Mascota
        </Button>
      </Box>

      {/* Offline Alert if working disconnected */}
      {isOffline && (
        <Alert severity="warning" icon={<OfflineIcon />} sx={{ mb: 3, borderRadius: 2 }}>
          <strong>Modo Sin Conexión Activado:</strong> Estás consultando la copia local de tus mascotas y fichas médicas sincronizada en tu dispositivo. Puedes ver vacunas y números de microchip sin problemas en la clínica.
        </Alert>
      )}

      {verifyingOrder && (
        <Alert
          severity="info"
          icon={<CircularProgress size={18} />}
          sx={{ mb: 3, borderRadius: 2 }}
        >
          Verificando tu pago y activando el servicio para tu mascota...
        </Alert>
      )}

      {checkoutBanner && (
        <Alert
          severity={checkoutBanner.severity}
          onClose={() => setCheckoutBanner(null)}
          sx={{ mb: 3, borderRadius: 2 }}
        >
          {checkoutBanner.text}
        </Alert>
      )}

      {/* Info notice about Green Home Radio & Lost Radar */}
      <Paper
        elevation={0}
        sx={{
          p: 2,
          mb: 4,
          borderRadius: 3,
          backgroundColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(37, 99, 235, 0.14)' : 'primary.50',
          border: '1px solid',
          borderColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(59, 130, 246, 0.35)' : 'primary.200',
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <InfoIcon color="primary" sx={{ mt: 0.2 }} />
          <Box>
            <Typography
              variant="subtitle2"
              fontWeight="800"
              sx={{
                color: (theme) => (theme.palette.mode === 'dark' ? '#93C5FD' : 'primary.dark'),
                mb: 0.3,
              }}
            >
              ¿Cómo funcionan el Radio Hogar Verde y el Radar de Pérdida?
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Con tu <strong>Placa QR Oficial o Plan Tutor Pro</strong>, una vez descargado el QR aparece el botón{' '}
              <strong>"Activar radio hogar"</strong> que pinta un círculo verde de 150m sobre tu casa en el mapa indicando que tu mascota sigue segura en el hogar. Si alguien escanea su QR fuera de esa zona,{' '}
              <strong>pasa automáticamente a Mascota Perdida, el radio verde se apaga</strong> y se enciende la onda roja expansiva notificando a tus vecinos.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      {/* Pet Cards List */}
      {loading && pets.length === 0 ? (
        <Box display="flex" justifyContent="center" py={8}>
          <CircularProgress />
        </Box>
      ) : pets.length === 0 ? (
        <Paper sx={{ p: 6, textAlign: 'center', borderRadius: 3 }}>
          <PetIcon sx={{ fontSize: 60, color: 'text.secondary', mb: 2 }} />
          <Typography variant="h6" fontWeight="700" gutterBottom>
            Aún no has registrado ninguna mascota
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 450, mx: 'auto', mb: 3 }}>
            Registra a tus perros o gatos con su dirección de hogar y fotos para tenerlos protegidos ante cualquier eventualidad.
          </Typography>
          <Button
            variant="contained"
            color="primary"
            onClick={() => setRegisterOpen(true)}
            sx={{ minHeight: 44, fontWeight: 700 }}
          >
            Registrar mi primera mascota
          </Button>
        </Paper>
      ) : (
        <Grid container spacing={3} alignItems="stretch">
          {pets.map((pet) => (
            <Grid item xs={12} sm={6} md={4} key={pet.id}>
              <LostPetRadiusCard
                pet={pet}
                onStatusToggled={upsertPetInState}
                onBoostClick={(p) => setBoostPet(p)}
                onEditClick={(p) => setEditingPet(p)}
                onFlyerClick={(p) => setFlyerPet(p)}
                onOpenPaymentCheckout={(t) => setCheckoutTarget(t)}
              />
            </Grid>
          ))}
        </Grid>
      )}

      {/* Register Pet Modal */}
      <RegisterPetDialog
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onPetRegistered={upsertPetInState}
      />

      {/* Edit Pet Modal */}
      <EditPetDialog
        open={Boolean(activeEditingPet)}
        pet={activeEditingPet}
        onClose={() => setEditingPet(null)}
        onPetUpdated={upsertPetInState}
      />

      {/* Automatic Rescue Flyer / Poster Generator ($990 CLP or Free in Pro) */}
      <PetFlyerDialog
        open={Boolean(activeFlyerPet)}
        pet={activeFlyerPet}
        onClose={() => setFlyerPet(null)}
        onUnlocked={upsertPetInState}
        onOpenPaymentCheckout={(t) => setCheckoutTarget(t)}
      />

      {/* 72h Emergency Red Alert Pass ($1.990 CLP) */}
      <StripeBoostModal
        open={Boolean(activeBoostPet)}
        onClose={() => setBoostPet(null)}
        pet={activeBoostPet}
        onBoostActivated={upsertPetInState}
        onOpenPaymentCheckout={(t) => setCheckoutTarget(t)}
      />

      {/* Dual Chilean Payment Gateway Selector (Mercado Pago Chile & Flow.cl) */}
      <PaymentGatewayDialog
        open={Boolean(checkoutTarget)}
        target={checkoutTarget}
        onClose={() => setCheckoutTarget(null)}
      />
    </Container>
  );
};
