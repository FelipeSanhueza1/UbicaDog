import React, { useState } from 'react';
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
  Divider,
} from '@mui/material';
import {
  Close as CloseIcon,
  Download as DownloadIcon,
  Print as PrintIcon,
  AutoAwesome as FlyerIcon,
  LockOpen as UnlockIcon,
} from '@mui/icons-material';
import { Pet } from '../../types';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { PaymentCheckoutTarget } from '../Payments/PaymentGatewayDialog';

interface PetFlyerDialogProps {
  open: boolean;
  pet: Pet | null;
  onClose: () => void;
  onUnlocked: (updatedPet?: Pet) => void;
  onOpenPaymentCheckout?: (target: PaymentCheckoutTarget) => void;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export const PetFlyerDialog: React.FC<PetFlyerDialogProps> = ({
  open,
  pet,
  onClose,
  onUnlocked,
  onOpenPaymentCheckout,
}) => {
  const { user } = useAuth();
  const [unlocking, setUnlocking] = useState(false);
  const [generatingPng, setGeneratingPng] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ severity: 'success' | 'error'; text: string } | null>(null);

  if (!pet) return null;

  const isPaidPlan = Boolean(
    (user?.subscriptionTier && user.subscriptionTier !== 'free') || user?.role === 'admin'
  );
  const isFlyerUnlocked = isPaidPlan || Boolean(pet.hasPurchasedFlyer);
  const contactPhone = user?.phone || '+56 9 9988 7766';

  const handleUnlockFlyer = async () => {
    if (!isPaidPlan && onOpenPaymentCheckout) {
      onClose();
      onOpenPaymentCheckout({
        productType: 'flyer',
        title: `Afiche / Flyer Automático (${pet.name})`,
        subtitle: 'Imagen PNG vertical para Instagram/WhatsApp + Cartel A4 imprimible con QR',
        priceLabel: '$990 CLP',
        petId: pet.id,
        returnPath: '/my-pets',
      });
      return;
    }

    setUnlocking(true);
    setStatusMsg(null);
    try {
      const res = await api.post(`/pets/${pet.id}/unlock-flyer`);
      setStatusMsg({ severity: 'success', text: res.data?.message || '¡Afiche desbloqueado!' });
      onUnlocked(res.data?.pet);
    } catch (err: unknown) {
      setStatusMsg({
        severity: 'error',
        text: getApiErrorMessage(err, 'No se pudo habilitar el afiche.'),
      });
    } finally {
      setUnlocking(false);
    }
  };

  const handleDownloadStoryPng = async () => {
    setGeneratingPng(true);
    setStatusMsg(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas no disponible');

      // Background
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 1080, 1920);

      // Top Emergency Red Banner
      ctx.fillStyle = pet.isLost ? '#DC2626' : '#2563EB';
      ctx.fillRect(0, 0, 1080, 240);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = '900 78px sans-serif';
      ctx.fillText(pet.isLost ? '¡MASCOTA PERDIDA!' : 'FICHA DE RESCATE QR', 540, 130);
      ctx.font = '700 34px sans-serif';
      ctx.fillText('AYÚDANOS A QUE VUELVA A CASA • UBICADOG', 540, 195);

      // White Card Container
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(60, 290, 960, 1550, 36);
      ctx.fill();

      // Pet Photo (aspect-fit centered inside 880x620 box)
      try {
        const petImg = await loadImage(pet.photoUrl);
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(100, 330, 880, 620);
        const scale = Math.min(880 / petImg.width, 620 / petImg.height);
        const drawW = petImg.width * scale;
        const drawH = petImg.height * scale;
        const drawX = 100 + (880 - drawW) / 2;
        const drawY = 330 + (620 - drawH) / 2;
        ctx.drawImage(petImg, drawX, drawY, drawW, drawH);
      } catch {
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(100, 330, 880, 620);
      }

      // Pet Name & Details
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 76px sans-serif';
      ctx.fillText(pet.name.toUpperCase(), 540, 1045);

      ctx.fillStyle = '#475569';
      ctx.font = '700 38px sans-serif';
      ctx.fillText(`${pet.breed} • Color: ${pet.color}`, 540, 1105);

      ctx.fillStyle = '#DC2626';
      ctx.font = '700 34px sans-serif';
      const shortAddr = (pet.homeAddress || 'Sector residencial').slice(0, 48);
      ctx.fillText(`📍 Zona: ${shortAddr}`, 540, 1165);

      if (pet.rewardAmount) {
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(180, 1200, 720, 86);
        ctx.fillStyle = '#B45309';
        ctx.font = '900 42px sans-serif';
        ctx.fillText(`RECOMPENSA: $${pet.rewardAmount.toLocaleString('es-CL')} CLP`, 540, 1258);
      }

      // QR Code
      if (pet.qrCodeUrl) {
        try {
          const qrImg = await loadImage(pet.qrCodeUrl);
          ctx.drawImage(qrImg, 390, 1315, 300, 300);
        } catch {
          // Skip QR image if offline
        }
      }

      // Contact Phone Footer
      ctx.fillStyle = '#0F172A';
      ctx.font = '800 34px sans-serif';
      ctx.fillText('ESCANEA EL QR O LLAMA DE INMEDIATO AL:', 540, 1675);

      ctx.fillStyle = '#2563EB';
      ctx.font = '900 64px sans-serif';
      ctx.fillText(contactPhone, 540, 1755);

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `Afiche_UbicaDog_${pet.name.replace(/\s+/g, '_')}.png`;
      link.href = dataUrl;
      link.click();
    } catch {
      setStatusMsg({
        severity: 'error',
        text: 'No se pudo exportar la imagen PNG. Puedes usar el botón "Imprimir Afiche A4 / Guardar PDF".',
      });
    } finally {
      setGeneratingPng(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <FlyerIcon color="primary" />
          <Typography variant="h6" fontWeight="800">
            Afiche para Redes y Postes A4
          </Typography>
        </Stack>
        <IconButton onClick={onClose} size="small" sx={{ minWidth: 44, minHeight: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {statusMsg && (
          <Alert severity={statusMsg.severity} sx={{ mb: 2, borderRadius: 2 }}>
            {statusMsg.text}
          </Alert>
        )}

        {!isFlyerUnlocked ? (
          <Box textAlign="center" py={2}>
            <Chip label="GENERADOR AUTOMÁTICO 1 CLIC" color="primary" size="small" sx={{ fontWeight: 800, mb: 1.5 }} />
            <Typography variant="h6" fontWeight="800" gutterBottom>
              Crea el Afiche Oficial de {pet.name} en segundos
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Genera automáticamente la imagen vertical lista para <strong>Instagram Stories y Estados de WhatsApp</strong>, más el formato <strong>PDF A4 con tiras de teléfono recortables</strong> para pegar en tu barrio.
            </Typography>

            <Alert severity="info" sx={{ textAlign: 'left', mb: 2.5, borderRadius: 2 }}>
              <Typography variant="caption">
                • <strong>Incluido GRATIS</strong> en Plan Tutor Pro ($2.990/mes), Anual y Plan Manada.
                <br />• O desbloquéalo individualmente por solo <strong>$990 CLP</strong> (pago único).
              </Typography>
            </Alert>

            <Button
              fullWidth
              variant="contained"
              color="primary"
              startIcon={unlocking ? <CircularProgress size={18} color="inherit" /> : <UnlockIcon />}
              disabled={unlocking}
              onClick={handleUnlockFlyer}
              sx={{ minHeight: 44, fontWeight: 800 }}
            >
              {unlocking ? 'Desbloqueando...' : 'Desbloquear Afiche Individual ($990 CLP)'}
            </Button>
          </Box>
        ) : (
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5} flexWrap="wrap" gap={1}>
              <Chip
                label={isPaidPlan ? 'INCLUIDO EN TU PLAN PRO' : 'AFICHE DESBLOQUEADO'}
                color="success"
                size="small"
                sx={{ fontWeight: 800 }}
              />
              <Typography variant="caption" color="text.secondary">
                Vista previa lista para imprimir o compartir
              </Typography>
            </Stack>

            {/* Printable A4 Flyer Preview with Tear-off Phone Tabs */}
            <Box
              sx={{
                border: '3px solid #DC2626',
                borderRadius: 2.5,
                overflow: 'hidden',
                bgcolor: 'white',
                color: '#0F172A',
              }}
            >
              <Box sx={{ bgcolor: '#DC2626', color: 'white', py: 1.2, px: 2, textAlign: 'center' }}>
                <Typography variant="h5" fontWeight="900" letterSpacing={1}>
                  {pet.isLost ? '¡SE BUSCA MASCOTA PERDIDA!' : `FICHA DE EMERGENCIA: ${pet.name.toUpperCase()}`}
                </Typography>
              </Box>

              <Box p={2} textAlign="center">
                <Box
                  sx={{
                    width: '100%',
                    height: 200,
                    bgcolor: '#F1F5F9',
                    borderRadius: 2,
                    mb: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <Box
                    component="img"
                    src={pet.photoUrl}
                    alt={pet.name}
                    sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                </Box>

                <Typography variant="h5" fontWeight="900" color="#0F172A">
                  {pet.name.toUpperCase()} ({pet.breed})
                </Typography>
                <Typography variant="body2" fontWeight="700" color="#475569" gutterBottom>
                  Zona: {pet.homeAddress} • Color: {pet.color}
                </Typography>

                {pet.rewardAmount && (
                  <Chip
                    label={`💰 RECOMPENSA: $${pet.rewardAmount.toLocaleString('es-CL')} CLP`}
                    sx={{ bgcolor: '#FEF3C7', color: '#B45309', fontWeight: 900, my: 0.5 }}
                  />
                )}

                <Stack
                  direction="row"
                  spacing={2}
                  justifyContent="center"
                  alignItems="center"
                  mt={1.5}
                  p={1.2}
                  bgcolor="#F8FAFC"
                  borderRadius={2}
                >
                  {pet.qrCodeUrl && (
                    <Box
                      component="img"
                      src={pet.qrCodeUrl}
                      alt="QR"
                      sx={{ width: 92, height: 92, border: '1px solid #CBD5E1', borderRadius: 1.5 }}
                    />
                  )}
                  <Box textAlign="left">
                    <Typography variant="caption" fontWeight="800" color="#DC2626" display="block">
                      ESCANEA EL QR PARA ENVIAR GPS
                    </Typography>
                    <Typography variant="subtitle1" fontWeight="900" color="#1E293B">
                      📞 {contactPhone}
                    </Typography>
                    <Typography variant="caption" color="#64748B">
                      ubicadog.com/p/{pet.id}
                    </Typography>
                  </Box>
                </Stack>
              </Box>

              <Divider sx={{ borderStyle: 'dashed', borderColor: '#94A3B8' }} />

              {/* Tear-off phone tabs for street poles */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  bgcolor: '#F8FAFC',
                  borderTop: '1px dashed #94A3B8',
                }}
              >
                {[1, 2, 3, 4, 5].map((tab) => (
                  <Box
                    key={tab}
                    sx={{
                      p: 0.8,
                      textAlign: 'center',
                      borderRight: tab < 5 ? '1px dashed #94A3B8' : 'none',
                    }}
                  >
                    <Typography variant="caption" fontWeight="900" display="block" sx={{ fontSize: '0.65rem', color: '#DC2626' }}>
                      {pet.name.toUpperCase()}
                    </Typography>
                    <Typography variant="caption" fontWeight="700" sx={{ fontSize: '0.62rem', color: '#0F172A' }}>
                      {contactPhone}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
        {isFlyerUnlocked ? (
          <>
            <Button
              variant="contained"
              color="secondary"
              startIcon={generatingPng ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />}
              disabled={generatingPng}
              onClick={handleDownloadStoryPng}
              sx={{ flex: 1, minHeight: 44, fontWeight: 800 }}
            >
              {generatingPng ? 'Generando...' : 'Instagram / WhatsApp (PNG)'}
            </Button>
            <Button
              variant="outlined"
              color="primary"
              startIcon={<PrintIcon />}
              onClick={() => window.print()}
              sx={{ flex: 1, minHeight: 44, fontWeight: 800 }}
            >
              Imprimir A4 / PDF
            </Button>
          </>
        ) : (
          <Button fullWidth onClick={onClose} color="inherit" sx={{ minHeight: 44 }}>
            Cerrar
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
