import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Button,
  Box,
  Chip,
  Stack,
  CircularProgress,
  Alert,
  IconButton,
} from '@mui/material';
import {
  Close as CloseIcon,
  LocalFireDepartment as FireIcon,
  NotificationsActive as PushIcon,
  Radar as RadarIcon,
} from '@mui/icons-material';
import { api, getApiErrorMessage } from '../../services/api';
import { Pet } from '../../types';
import { PaymentCheckoutTarget } from '../Payments/PaymentGatewayDialog';

interface StripeBoostModalProps {
  open: boolean;
  onClose: () => void;
  pet: Pet | null;
  onBoostActivated?: (updatedPet?: Pet) => void;
  onOpenPaymentCheckout?: (target: PaymentCheckoutTarget) => void;
}

export const StripeBoostModal: React.FC<StripeBoostModalProps> = ({
  open,
  onClose,
  pet,
  onBoostActivated,
  onOpenPaymentCheckout,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleActivateRedAlert = async () => {
    if (!pet) return;
    if (onOpenPaymentCheckout) {
      onClose();
      onOpenPaymentCheckout({
        productType: 'red_alert_72h',
        title: `Pase Alerta Roja 72 Horas (${pet.name})`,
        subtitle: 'Pin rojo prioritario por 72h + Notificación Push masiva en 5 km',
        priceLabel: '$1.990 CLP',
        petId: pet.id,
        returnPath: '/my-pets',
      });
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await api.post(`/pets/${pet.id}/red-alert`);
      setSuccessMsg(
        res.data?.message ||
          `🔥 ¡Alerta Roja 72h activada para ${pet.name}! Pin destacado y Push masivo enviado.`
      );
      onBoostActivated?.(res.data?.pet);
    } catch (err: unknown) {
      setErrorMsg(
        getApiErrorMessage(err, 'No se pudo activar el pase Alerta Roja 72h. Intenta nuevamente.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box display="flex" alignItems="center" gap={1}>
          <FireIcon color="error" />
          <Typography variant="h6" fontWeight="800">
            Alerta Roja 72 Horas
          </Typography>
        </Box>
        <IconButton onClick={handleClose} disabled={loading} size="small" sx={{ minWidth: 44, minHeight: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {errorMsg && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
            {errorMsg}
          </Alert>
        )}

        {successMsg && (
          <Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>
            {successMsg}
          </Alert>
        )}

        <Box
          sx={{
            p: 2,
            borderRadius: 2.5,
            border: '2px solid #DC2626',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(220, 38, 38, 0.12)' : '#FEF2F2',
            mb: 2,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
            <Chip
              label="PASE DE EMERGENCIA 72H"
              color="error"
              size="small"
              sx={{ fontWeight: 800 }}
            />
            <Typography variant="h6" fontWeight="900" color="error.main">
              $1.990 CLP
            </Typography>
          </Stack>

          <Typography variant="body2" fontWeight="700" gutterBottom>
            Impulso inmediato sin suscripción mensual para {pet?.name}
          </Typography>

          <Stack spacing={1} mt={1.5}>
            <Box display="flex" alignItems="center" gap={1}>
              <RadarIcon color="error" fontSize="small" />
              <Typography variant="caption" color="text.secondary">
                <strong>Pin Rojo Pulsante Prioritario</strong> arriba de todas las alertas del mapa durante 72 horas.
              </Typography>
            </Box>
            <Box display="flex" alignItems="center" gap={1}>
              <PushIcon color="error" fontSize="small" />
              <Typography variant="caption" color="text.secondary">
                <strong>Notificación Push Masiva en 5 km</strong> a todos los vecinos conectados de tu barrio/comuna.
              </Typography>
            </Box>
          </Stack>
        </Box>

        <Typography variant="caption" color="text.secondary" display="block" textAlign="center">
          Pago único por evento • Duración garantizada de 72 horas continuas.
        </Typography>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Button onClick={handleClose} disabled={loading} color="inherit" sx={{ minHeight: 44 }}>
          Cerrar
        </Button>
        {!successMsg && (
          <Button
            variant="contained"
            color="error"
            startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <FireIcon />}
            onClick={handleActivateRedAlert}
            disabled={loading}
            sx={{ fontWeight: 800, minHeight: 44 }}
          >
            {loading ? 'Activando...' : 'Activar Alerta Roja ($1.990 CLP)'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
