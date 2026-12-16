import React, { useState, useEffect } from 'react';
import {
  Card,
  CardContent,
  CardActions,
  Typography,
  Button,
  Box,
  Chip,
  Stack,
  Divider,
  LinearProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  CircularProgress,
  Alert,
  TextField,
  Grid,
} from '@mui/material';
import {
  Warning as WarningIcon,
  CheckCircle as SafeIcon,
  Radar as RadarIcon,
  LocalFireDepartment as FireIcon,
  Home as HomeIcon,
  QrCode2 as QrIcon,
  Close as CloseIcon,
  Print as PrintIcon,
  Download as DownloadIcon,
  Share as ShareIcon,
  LocalHospital as VetIcon,
  Star as StarIcon,
  ShoppingCart as BuyIcon,
  Security as SecurityIcon,
  Edit as EditIcon,
  AutoAwesome as FlyerIcon,
  LocalShipping as ShippingIcon,
  Group as GroupIcon,
  Map as MapIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { Pet } from '../../types';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { PetPhotoFrame } from '../Common/PetPhotoFrame';
import { PaymentCheckoutTarget } from '../Payments/PaymentGatewayDialog';

interface LostPetRadiusCardProps {
  pet: Pet;
  onStatusToggled: (updatedPet?: Pet) => void;
  onBoostClick: (pet: Pet) => void;
  onEditClick?: (pet: Pet) => void;
  onFlyerClick?: (pet: Pet) => void;
  onOpenPaymentCheckout?: (target: PaymentCheckoutTarget) => void;
}

export const LostPetRadiusCard: React.FC<LostPetRadiusCardProps> = ({
  pet,
  onStatusToggled,
  onBoostClick,
  onEditClick,
  onFlyerClick,
  onOpenPaymentCheckout,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loadingLost, setLoadingLost] = useState(false);
  const [loadingHomeRadio, setLoadingHomeRadio] = useState(false);
  const [optimisticHomeRadio, setOptimisticHomeRadio] = useState<boolean | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [medicalOpen, setMedicalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isProOrAdmin = Boolean(
    (user?.subscriptionTier && user.subscriptionTier !== 'free') || user?.role === 'admin'
  );
  const [localPlatePurchased, setLocalPlatePurchased] = useState(false);
  const [localQrDownloaded, setLocalQrDownloaded] = useState(false);
  const [buyingVariant, setBuyingVariant] = useState<'digital' | 'physical' | null>(null);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [shippingAddress, setShippingAddress] = useState(pet.plateShippingAddress || pet.homeAddress || '');

  const [cardFeedback, setCardFeedback] = useState<{
    severity: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [qrDialogFeedback, setQrDialogFeedback] = useState<{
    severity: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!shippingAddress && pet.homeAddress) {
      setShippingAddress(pet.homeAddress);
    }
  }, [pet.homeAddress]);

  useEffect(() => {
    setOptimisticHomeRadio(null);
  }, [pet.homeRadioActive, pet.isLost]);

  const effectiveHomeRadioActive = optimisticHomeRadio ?? Boolean(pet.homeRadioActive);
  const platePurchased = Boolean(pet.hasPurchasedPlate) || localPlatePurchased;
  const isUnlocked = isProOrAdmin || platePurchased;
  const qrDownloaded = Boolean(pet.hasDownloadedQr) || localQrDownloaded;
  const canUseHomeRadio = !pet.isLost && isUnlocked && qrDownloaded;

  const handlePurchasePlate = async (variant: 'digital' | 'physical') => {
    if (variant === 'physical' && shippingAddress.trim().length < 5) {
      setQrDialogFeedback({
        severity: 'error',
        text: 'Ingresa tu dirección completa (calle, número y comuna) para despachar la placa metálica.',
      });
      return;
    }

    if (onOpenPaymentCheckout) {
      setQrDialogFeedback(null);
      setQrOpen(false);
      onOpenPaymentCheckout({
        productType: variant === 'physical' ? 'plate_physical' : 'plate_digital',
        title:
          variant === 'physical'
            ? `Placa Metálica Grabada + Envío (${pet.name})`
            : `Kit Placa QR Digital Oficial (${pet.name})`,
        subtitle:
          variant === 'physical'
            ? `Despacho a: ${shippingAddress.trim()} • Incluye QR digital y Radio Hogar Verde`
            : 'Descarga inmediata alta resolución + desbloqueo de Radio Hogar Verde (150m)',
        priceLabel: variant === 'physical' ? '$7.990 CLP' : '$4.500 CLP',
        petId: pet.id,
        shippingAddress: variant === 'physical' ? shippingAddress.trim() : undefined,
        returnPath: '/my-pets',
      });
      return;
    }

    setBuyingVariant(variant);
    setQrDialogFeedback(null);
    try {
      const res = await api.post(`/pets/${pet.id}/purchase-plate`, {
        variant,
        shippingAddress: variant === 'physical' ? shippingAddress.trim() : undefined,
      });
      setLocalPlatePurchased(true);
      setQrDialogFeedback({
        severity: 'success',
        text:
          res.data?.message ||
          `¡Placa QR activada para ${pet.name}! Ahora descarga tu código QR para habilitar el botón "Activar radio hogar".`,
      });
      onStatusToggled(res.data?.pet);
    } catch (err: unknown) {
      setQrDialogFeedback({
        severity: 'error',
        text: getApiErrorMessage(err, 'No se pudo procesar la compra de la placa. Intenta nuevamente.'),
      });
    } finally {
      setBuyingVariant(null);
    }
  };

  const handleDownloadOrPrintQr = async (mode: 'download' | 'print') => {
    setDownloadingQr(true);
    setQrDialogFeedback(null);
    try {
      const res = await api.post(`/pets/${pet.id}/confirm-qr-download`);
      setLocalQrDownloaded(true);

      if (mode === 'download' && pet.qrCodeUrl) {
        const link = document.createElement('a');
        link.href = pet.qrCodeUrl;
        link.download = `ubicadog-qr-${pet.name.toLowerCase().replace(/\s+/g, '-')}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else if (mode === 'print') {
        window.print();
      }

      setQrDialogFeedback({
        severity: 'success',
        text: `¡QR descargado con éxito! Ya tienes habilitado el botón "Activar radio hogar" en la tarjeta de ${pet.name}.`,
      });
      onStatusToggled(res.data?.pet);
    } catch (err: unknown) {
      setQrDialogFeedback({
        severity: 'error',
        text: getApiErrorMessage(err, 'No se pudo confirmar la descarga del QR.'),
      });
    } finally {
      setDownloadingQr(false);
    }
  };

  const handleToggleHomeRadio = async () => {
    const nextState = !effectiveHomeRadioActive;
    setOptimisticHomeRadio(nextState);
    setLoadingHomeRadio(true);
    setCardFeedback(null);
    try {
      const res = await api.patch(`/pets/${pet.id}/toggle-home-radio`);
      setCardFeedback({
        severity: 'success',
        text:
          res.data?.message ||
          (nextState
            ? `🟢 Radio Hogar verde activado para ${pet.name} en el mapa.`
            : `Radio Hogar desactivado para ${pet.name}.`),
      });
      onStatusToggled(res.data?.pet);
    } catch (err: unknown) {
      setOptimisticHomeRadio(null);
      setCardFeedback({
        severity: 'error',
        text: getApiErrorMessage(err, 'No se pudo cambiar el estado del Radio Hogar.'),
      });
    } finally {
      setLoadingHomeRadio(false);
    }
  };

  const handleToggleLost = async () => {
    setLoadingLost(true);
    setCardFeedback(null);
    try {
      const res = await api.patch(`/pets/${pet.id}/toggle-lost`);
      onStatusToggled(res.data?.pet);
    } catch (err: unknown) {
      setCardFeedback({
        severity: 'error',
        text: getApiErrorMessage(err, 'No se pudo actualizar el estado de emergencia.'),
      });
    } finally {
      setLoadingLost(false);
    }
  };

  const handleShare = async () => {
    const publicUrl = `${window.location.origin}/p/${pet.id}`;
    const shareText = pet.isLost
      ? `🚨 ¡URGENTE! Mi mascota ${pet.name} (${pet.breed}) se extravió cerca de ${pet.homeAddress || 'nuestro hogar'}. Por favor avísame si la ves o revisa su ficha aquí:`
      : `🐾 Ficha oficial de ${pet.name} en UbicaDog:`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `UbicaDog: ${pet.name}`,
          text: shareText,
          url: publicUrl,
        });
        return;
      } catch {
        // User dismissed share sheet
      }
    }

    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText} ${publicUrl}`)}`;
    window.open(waUrl, '_blank');

    try {
      await navigator.clipboard.writeText(`${shareText} ${publicUrl}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      // Clipboard denied
    }
  };

  return (
    <>
      <Card
        sx={{
          borderRadius: 3,
          overflow: 'hidden',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          border: pet.isLost
            ? '2px solid #DC2626'
            : effectiveHomeRadioActive
            ? '2px solid #10B981'
            : '1px solid',
          borderColor: pet.isLost
            ? '#DC2626'
            : effectiveHomeRadioActive
            ? '#10B981'
            : 'divider',
          boxShadow: pet.isLost
            ? '0 8px 24px rgba(220, 38, 38, 0.22)'
            : effectiveHomeRadioActive
            ? '0 8px 24px rgba(16, 185, 129, 0.18)'
            : '0 2px 10px rgba(0,0,0,0.05)',
          position: 'relative',
          transition: 'all 0.3s ease',
        }}
      >
        {/* Top Banner Status */}
        <Box
          sx={{
            py: 0.9,
            px: 2,
            backgroundColor: pet.isLost
              ? pet.isRedAlertActive
                ? '#B91C1C'
                : 'error.main'
              : effectiveHomeRadioActive
              ? '#059669'
              : 'success.main',
            color: 'white',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 1,
            flexWrap: 'wrap',
          }}
        >
          <Stack direction="row" spacing={0.8} alignItems="center" sx={{ minWidth: 0 }}>
            {pet.isLost ? <WarningIcon fontSize="small" /> : <SafeIcon fontSize="small" />}
            <Typography variant="caption" fontWeight="800" sx={{ letterSpacing: 0.2 }}>
              {pet.isLost
                ? pet.isRedAlertActive
                  ? '🔥 ALERTA ROJA 72H: EXTRAVIADA'
                  : '🚨 ALERTA ACTIVA: EXTRAVIADA'
                : effectiveHomeRadioActive
                ? '🟢 RADIO HOGAR ACTIVO (150m)'
                : '🟢 ESTADO: SEGURO EN HOGAR'}
            </Typography>
          </Stack>
          {pet.isLost && pet.radar && (
            <Chip
              label={pet.radar.daysLost === 0 ? 'Extraviado Hoy' : `${pet.radar.daysLost} días fuera`}
              size="small"
              sx={{ backgroundColor: 'white', color: 'error.main', fontWeight: 800, height: 22 }}
            />
          )}
        </Box>

        {/* Full Uncropped Pet Photo with Ambient Backdrop & Click-to-Zoom */}
        <PetPhotoFrame src={pet.photoUrl} alt={pet.name} height={230} borderRadius={0} />

        <CardContent sx={{ pb: 1.5, flexGrow: 1 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1} mb={0.8}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" fontWeight="800" noWrap>
                {pet.name}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {pet.species === 'dog' ? '🐶 Perro' : pet.species === 'cat' ? '🐱 Gato' : '🐾 Mascota'} •{' '}
                {pet.breed}
                {pet.age !== undefined ? ` • ${pet.age} años` : ''}
              </Typography>
            </Box>
            {pet.rewardAmount ? (
              <Chip
                label={`$${pet.rewardAmount.toLocaleString('es-CL')}`}
                color="warning"
                variant="filled"
                size="small"
                sx={{ fontWeight: 800, flexShrink: 0 }}
              />
            ) : null}
          </Stack>

          <Typography
            variant="caption"
            color="text.secondary"
            display="flex"
            alignItems="center"
            gap={0.5}
            mb={1}
          >
            <HomeIcon fontSize="inherit" /> Casa: {pet.homeAddress}
          </Typography>

          {pet.coOwnerEmails && pet.coOwnerEmails.length > 0 && (
            <Chip
              icon={<GroupIcon sx={{ fontSize: '14px !important' }} />}
              label={`Plan Manada: ${pet.coOwnerEmails.length + 1} tutores vinculados`}
              size="small"
              color="primary"
              variant="outlined"
              sx={{ mb: 1, fontWeight: 700, fontSize: '0.7rem' }}
            />
          )}

          {cardFeedback && (
            <Alert
              severity={cardFeedback.severity}
              onClose={() => setCardFeedback(null)}
              sx={{ my: 1, py: 0.3, borderRadius: 2, fontSize: '0.78rem' }}
            >
              {cardFeedback.text}
            </Alert>
          )}

          {/* GREEN HOME PRESENCE RADAR STATUS BOX */}
          {!pet.isLost && effectiveHomeRadioActive && (
            <Box
              sx={{
                p: 1.5,
                my: 1,
                borderRadius: 2,
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.08)',
                border: '1px solid #10B981',
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                <Typography variant="caption" fontWeight="800" color="success.main">
                  🟢 Mascota dentro del Radio Hogar (150m)
                </Typography>
                <Button
                  size="small"
                  color="success"
                  startIcon={<MapIcon fontSize="small" />}
                  onClick={() => navigate('/')}
                  sx={{ fontSize: '0.72rem', fontWeight: 800, py: 0, minHeight: 30 }}
                >
                  Ver Mapa
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary" display="block">
                Si alguien escanea su Placa QR fuera de los 150m de tu hogar, pasará automáticamente a{' '}
                <strong>Mascota Perdida</strong> y este radio verde se apagará.
              </Typography>
            </Box>
          )}

          {/* PREREQUISITE HINT WHEN PAID/PLATE BUT QR NOT YET DOWNLOADED */}
          {!pet.isLost && isUnlocked && !qrDownloaded && (
            <Box
              sx={{
                p: 1.2,
                my: 1,
                borderRadius: 2,
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(37, 99, 235, 0.12)' : 'rgba(37, 99, 235, 0.06)',
                border: '1px dashed #2563EB',
              }}
            >
              <Typography variant="caption" fontWeight="700" color="primary.main" display="block">
                🔓 Paso requerido para habilitar "Activar radio hogar":
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                Abre <strong>Placa QR</strong> y descarga tu código QR para el collar. Al descargarlo aparecerá el botón{' '}
                <strong>Activar radio hogar</strong>.
              </Typography>
            </Box>
          )}

          {/* DYNAMIC ESTIMATED WANDER RADIUS SECTION WHEN LOST */}
          {pet.isLost && pet.radar && (
            <Box
              sx={{
                p: 1.8,
                borderRadius: 2,
                bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2'),
                border: '1px solid',
                borderColor: 'error.light',
                my: 1.2,
              }}
            >
              <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.5}>
                <Stack direction="row" spacing={0.8} alignItems="center">
                  <RadarIcon color="error" fontSize="small" />
                  <Typography variant="caption" fontWeight="800" color="error.main">
                    Radio de Búsqueda Activo:
                  </Typography>
                </Stack>
                <Typography variant="subtitle1" fontWeight="900" color="error.main">
                  {pet.radar.formattedRadius}
                </Typography>
              </Box>

              <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                Distancia estimada: <strong>{pet.radar.radiusMeters} metros</strong> desde el hogar.
              </Typography>

              <LinearProgress
                variant="determinate"
                value={Math.min(100, (pet.radar.radiusMeters / 15000) * 100)}
                color="error"
                sx={{ height: 8, borderRadius: 4 }}
              />
            </Box>
          )}

          {/* Medical Record Short Preview */}
          <Box
            display="flex"
            justifyContent="space-between"
            alignItems="center"
            mt={1}
            p={1}
            bgcolor="action.hover"
            borderRadius={1.5}
            gap={1}
          >
            <Box overflow="hidden">
              <Typography variant="caption" fontWeight="700" display="block" color="text.secondary" noWrap>
                🩺 Microchip: {pet.microchipNumber || 'Sin chip'}
              </Typography>
            </Box>
            <Button
              size="small"
              variant="text"
              startIcon={<VetIcon fontSize="small" />}
              onClick={() => setMedicalOpen(true)}
              sx={{ fontSize: '0.75rem', fontWeight: 700, flexShrink: 0, minHeight: 36 }}
            >
              Ver Ficha
            </Button>
          </Box>
        </CardContent>

        <Divider />

        <CardActions sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
          {/* Primary Emergency Toggle Button */}
          <Button
            fullWidth
            size="large"
            variant="contained"
            color={pet.isLost ? 'success' : 'error'}
            onClick={handleToggleLost}
            disabled={loadingLost}
            startIcon={
              loadingLost ? (
                <CircularProgress size={20} color="inherit" />
              ) : pet.isLost ? (
                <SafeIcon />
              ) : (
                <WarningIcon />
              )
            }
            sx={{ py: 1.2, minHeight: 46, fontWeight: 800 }}
          >
            {pet.isLost ? '¡Mascota Recuperada! Desactivar Alerta' : '🚨 ACTIVAR: MI MASCOTA ESTÁ PERDIDA'}
          </Button>

          {/* Exclusive Green Home Presence Radar Button (ONLY when Paid/Plate + QR Downloaded + Not Lost) */}
          {canUseHomeRadio && (
            <Button
              fullWidth
              variant={effectiveHomeRadioActive ? 'contained' : 'outlined'}
              color="success"
              onClick={handleToggleHomeRadio}
              disabled={loadingHomeRadio}
              startIcon={
                loadingHomeRadio ? <CircularProgress size={18} color="inherit" /> : <RadarIcon />
              }
              sx={{
                minHeight: 44,
                fontWeight: 800,
                borderWidth: effectiveHomeRadioActive ? undefined : 2,
                '&:hover': { borderWidth: effectiveHomeRadioActive ? undefined : 2 },
              }}
            >
              {effectiveHomeRadioActive ? '🟢 Radio Hogar Activo (Apagar)' : 'Activar radio hogar'}
            </Button>
          )}

          {/* 72h Emergency Red Alert Pass when Lost */}
          {pet.isLost && (
            <Button
              fullWidth
              variant={pet.isRedAlertActive ? 'contained' : 'outlined'}
              color="error"
              startIcon={<FireIcon />}
              onClick={() => onBoostClick(pet)}
              disabled={Boolean(pet.isRedAlertActive)}
              sx={{ minHeight: 44, fontWeight: 800 }}
            >
              {pet.isRedAlertActive
                ? '🔥 Alerta Roja 72h Activa en Comuna'
                : '🔥 Impulsar Alerta Roja 72h ($1.990)'}
            </Button>
          )}

          {/* 2x2 Action Grid: Editar, Placa QR, Afiche, Compartir (all >= 44px touch targets) */}
          <Grid container spacing={1} sx={{ width: '100%', m: 0 }}>
            <Grid item xs={6} sx={{ pl: '0 !important', pr: 0.5, pt: '4px !important' }}>
              <Button
                fullWidth
                variant="outlined"
                color="inherit"
                startIcon={<EditIcon />}
                onClick={() => onEditClick?.(pet)}
                sx={{ fontWeight: 700, minHeight: 44 }}
              >
                Editar
              </Button>
            </Grid>
            <Grid item xs={6} sx={{ pr: '0 !important', pl: 0.5, pt: '4px !important' }}>
              <Button
                fullWidth
                variant="outlined"
                color="primary"
                startIcon={<QrIcon />}
                onClick={() => setQrOpen(true)}
                sx={{ fontWeight: 700, minHeight: 44 }}
              >
                Placa QR
              </Button>
            </Grid>
            <Grid item xs={6} sx={{ pl: '0 !important', pr: 0.5, pt: '8px !important' }}>
              <Button
                fullWidth
                variant="outlined"
                color="secondary"
                startIcon={<FlyerIcon />}
                onClick={() => onFlyerClick?.(pet)}
                sx={{ fontWeight: 700, minHeight: 44 }}
              >
                Afiche
              </Button>
            </Grid>
            <Grid item xs={6} sx={{ pr: '0 !important', pl: 0.5, pt: '8px !important' }}>
              <Button
                fullWidth
                variant="outlined"
                color="inherit"
                startIcon={<ShareIcon />}
                onClick={handleShare}
                sx={{ fontWeight: 700, minHeight: 44 }}
              >
                {copiedLink ? '¡Copiado!' : 'Compartir'}
              </Button>
            </Grid>
          </Grid>
        </CardActions>
      </Card>

      {/* Smart QR Collar Dialog (Physical & Digital Security + Radio Hogar Prerequisite) */}
      <Dialog
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <QrIcon color="primary" />
            <Typography variant="h6" fontWeight="800">
              Placa Inteligente QR • {pet.name}
            </Typography>
          </Stack>
          <IconButton onClick={() => setQrOpen(false)} size="small" aria-label="Cerrar diálogo QR">
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ textAlign: 'center', py: 2.5 }}>
          {qrDialogFeedback && (
            <Alert
              severity={qrDialogFeedback.severity}
              onClose={() => setQrDialogFeedback(null)}
              sx={{ mb: 2, textAlign: 'left', borderRadius: 2 }}
            >
              {qrDialogFeedback.text}
            </Alert>
          )}

          {isUnlocked ? (
            /* Paid Subscription or Plate Purchased: Full High-Res Download & Printable Pass */
            <Box>
              <Stack direction="row" spacing={1} justifyContent="center" flexWrap="wrap" gap={0.8} mb={1.5}>
                <Chip
                  icon={
                    platePurchased && !isProOrAdmin ? (
                      <SecurityIcon sx={{ fontSize: '15px !important' }} />
                    ) : (
                      <StarIcon sx={{ fontSize: '15px !important' }} />
                    )
                  }
                  label={
                    platePurchased && !isProOrAdmin
                      ? 'PLACA OFICIAL ACTIVA'
                      : 'PLAN PRO / MANADA ACTIVO'
                  }
                  color="success"
                  size="small"
                  sx={{ fontWeight: 800 }}
                />
                {pet.hasPhysicalPlateOrder && (
                  <Chip
                    icon={<ShippingIcon sx={{ fontSize: '15px !important' }} />}
                    label="Envío de Placa Metálica Solicitado"
                    color="primary"
                    variant="outlined"
                    size="small"
                    sx={{ fontWeight: 700 }}
                  />
                )}
              </Stack>

              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Descarga o imprime el código QR para el collar de <strong>{pet.name}</strong>. Al descargarlo, se habilitará el botón{' '}
                <strong>"Activar radio hogar"</strong> en verde (150m).
              </Typography>

              {/* Printable Collar Badge Template */}
              <Box
                sx={{
                  border: '2px dashed #2563EB',
                  borderRadius: 3,
                  p: 2.5,
                  bgcolor: 'white',
                  color: '#1e293b',
                  mb: 2,
                  maxWidth: 300,
                  mx: 'auto',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
                }}
              >
                <Typography variant="caption" fontWeight="800" color="primary.main" display="block">
                  🐾 UBICADOG • PLACA DE RESCATE
                </Typography>

                {pet.qrCodeUrl && (
                  <Box
                    component="img"
                    src={pet.qrCodeUrl}
                    alt={`QR ${pet.name}`}
                    sx={{
                      width: 170,
                      height: 170,
                      my: 1,
                      p: 1,
                      border: '1px solid #cbd5e1',
                      borderRadius: 2,
                    }}
                  />
                )}

                <Typography variant="subtitle1" fontWeight="900" color="black">
                  {pet.name.toUpperCase()}
                </Typography>
                <Typography variant="caption" display="block" color="#64748b">
                  Microchip: <strong>{pet.microchipNumber || 'Registrado'}</strong>
                </Typography>
                <Typography variant="caption" display="block" color="#2563EB" fontWeight="800">
                  ESCANÉAME CON LA CÁMARA
                </Typography>
              </Box>

              {qrDownloaded && !pet.isLost && (
                <Alert severity="success" sx={{ textAlign: 'left', borderRadius: 2, mb: 1 }}>
                  ✅ <strong>QR verificado:</strong> El botón <strong>"Activar radio hogar"</strong> ya está disponible en la tarjeta de {pet.name}.
                </Alert>
              )}

              <Typography variant="caption" color="text.secondary" display="block">
                Enlace público de rescate: <code>{window.location.origin}/p/{pet.id}</code>
              </Typography>
            </Box>
          ) : (
            /* Free Tier: Offer Digital QR ($4.500), Engraved Metal Plate w/ Shipping ($7.990), or Subscriptions */
            <Box py={0.5}>
              <Box
                sx={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  bgcolor: 'primary.light',
                  color: 'primary.dark',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  mb: 1.2,
                }}
              >
                <SecurityIcon fontSize="medium" />
              </Box>

              <Typography variant="h6" fontWeight="800" gutterBottom>
                Placa Inteligente QR + Radio Hogar Verde
              </Typography>

              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Sin la Placa QR en su collar no es posible detectar ni alertar si <strong>{pet.name}</strong> abandona el perímetro de casa. Elige una opción para desbloquear su QR y el botón <strong>"Activar radio hogar"</strong>:
              </Typography>

              <Stack spacing={2} sx={{ textAlign: 'left' }}>
                {/* Option 1A: Digital QR Kit $4.500 CLP */}
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2.5,
                    border: '2px solid',
                    borderColor: 'primary.main',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(37, 99, 235, 0.08)'
                        : 'rgba(37, 99, 235, 0.04)',
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5} gap={1}>
                    <Typography variant="subtitle2" fontWeight="800" color="primary.main">
                      Opción 1: Kit Placa QR Digital (Descarga Inmediata)
                    </Typography>
                    <Chip label="$4.500 CLP" size="small" color="primary" sx={{ fontWeight: 800 }} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                    Pago único para {pet.name}. Incluye plantilla oficial alta resolución para grabado/impresión y desbloquea el <strong>Radio Hogar Verde (150m)</strong> con alerta automática de escape.
                  </Typography>
                  <Button
                    fullWidth
                    variant="contained"
                    color="primary"
                    startIcon={
                      buyingVariant === 'digital' ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : (
                        <BuyIcon />
                      )
                    }
                    onClick={() => handlePurchasePlate('digital')}
                    disabled={buyingVariant !== null}
                    sx={{ fontWeight: 800, minHeight: 44 }}
                  >
                    {buyingVariant === 'digital' ? 'Activando...' : 'Comprar Placa QR Digital ($4.500 CLP)'}
                  </Button>
                </Box>

                {/* Option 1B: Physical Engraved Metal Plate + Home Delivery $7.990 CLP */}
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2.5,
                    border: '1px solid',
                    borderColor: 'success.main',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(16, 185, 129, 0.08)'
                        : 'rgba(16, 185, 129, 0.04)',
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5} gap={1}>
                    <Typography variant="subtitle2" fontWeight="800" color="success.main">
                      Opción 2: Placa Metálica Grabada + Envío a Domicilio
                    </Typography>
                    <Chip label="$7.990 CLP" size="small" color="success" sx={{ fontWeight: 800 }} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block" mb={1.2}>
                    Pago único. Recibe en tu puerta la placa de acero inoxidable grabada con láser lista para el collar + acceso inmediato al QR digital y Radio Hogar Verde.
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    label="Dirección de envío (Calle, número, depto, comuna)"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    sx={{ mb: 1.2 }}
                  />
                  <Button
                    fullWidth
                    variant="contained"
                    color="success"
                    startIcon={
                      buyingVariant === 'physical' ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : (
                        <ShippingIcon />
                      )
                    }
                    onClick={() => handlePurchasePlate('physical')}
                    disabled={buyingVariant !== null}
                    sx={{ fontWeight: 800, minHeight: 44 }}
                  >
                    {buyingVariant === 'physical'
                      ? 'Procesando pedido...'
                      : 'Pedir Placa Física con Envío ($7.990 CLP)'}
                  </Button>
                </Box>

                {/* Option 3: Pro Monthly / Annual / Family Pack */}
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2.5,
                    border: '1px solid',
                    borderColor: 'warning.main',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(245, 158, 11, 0.08)'
                        : 'rgba(245, 158, 11, 0.04)',
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5} gap={1}>
                    <Typography variant="subtitle2" fontWeight="800" color="warning.main">
                      Opción 3: Planes Tutor Pro o Manada Familiar
                    </Typography>
                    <Chip label="Desde $2.990/mes" size="small" color="warning" sx={{ fontWeight: 800 }} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                    Mascotas ilimitadas, QR y Radio Hogar Verde para todas, radio de búsqueda x2, afiches automáticos gratis y hasta 3 tutores en Plan Manada ($4.990/mes) o Plan Anual ($24.990/año).
                  </Typography>
                  <Button
                    fullWidth
                    variant="outlined"
                    color="warning"
                    startIcon={<StarIcon />}
                    onClick={() => {
                      setQrOpen(false);
                      navigate('/pricing');
                    }}
                    sx={{ fontWeight: 800, minHeight: 44 }}
                  >
                    Ver Planes Tutor Pro y Manada
                  </Button>
                </Box>
              </Stack>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
          {isUnlocked ? (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} width="100%">
              <Button
                fullWidth
                variant="contained"
                color="primary"
                startIcon={
                  downloadingQr ? <CircularProgress size={18} color="inherit" /> : <DownloadIcon />
                }
                disabled={downloadingQr}
                onClick={() => handleDownloadOrPrintQr('download')}
                sx={{ fontWeight: 800, minHeight: 44 }}
              >
                Descargar QR (Habilita Radio Hogar)
              </Button>
              <Button
                fullWidth
                variant="outlined"
                color="primary"
                startIcon={<PrintIcon />}
                disabled={downloadingQr}
                onClick={() => handleDownloadOrPrintQr('print')}
                sx={{ fontWeight: 800, minHeight: 44 }}
              >
                Imprimir Kit Placa
              </Button>
            </Stack>
          ) : (
            <Button
              fullWidth
              variant="text"
              color="inherit"
              onClick={() => setQrOpen(false)}
              sx={{ minHeight: 44 }}
            >
              Cerrar
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Medical Record Dialog (Offline Resilience) */}
      <Dialog
        open={medicalOpen}
        onClose={() => setMedicalOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <VetIcon color="primary" />
            <Typography variant="h6" fontWeight="800">
              Ficha Médica: {pet.name}
            </Typography>
          </Stack>
          <IconButton onClick={() => setMedicalOpen(false)} size="small">
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Box mb={2}>
            <Typography variant="subtitle2" fontWeight="700" color="text.secondary">
              Número de Microchip Nacional
            </Typography>
            <Typography variant="body1" fontWeight="800">
              {pet.microchipNumber || 'No registrado aún'}
            </Typography>
          </Box>

          <Box mb={2}>
            <Typography variant="subtitle2" fontWeight="700" color="text.secondary">
              Estado de Esterilización
            </Typography>
            <Typography variant="body1" fontWeight="600">
              {pet.medicalRecord?.sterilized ? '✅ Esterilizado / Castrado' : '❌ No esterilizado'}
            </Typography>
          </Box>

          <Box mb={2}>
            <Typography variant="subtitle2" fontWeight="700" color="text.secondary">
              Vacunas Registradas
            </Typography>
            {pet.medicalRecord?.vaccines && pet.medicalRecord.vaccines.length > 0 ? (
              <Stack direction="row" spacing={0.5} flexWrap="wrap" gap={0.5} mt={0.5}>
                {pet.medicalRecord.vaccines.map((vac, i) => (
                  <Chip key={i} label={vac} size="small" color="primary" variant="outlined" />
                ))}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                Sin vacunas cargadas
              </Typography>
            )}
          </Box>

          <Box mb={2}>
            <Typography variant="subtitle2" fontWeight="700" color="text.secondary">
              Alergias o Cuidados Crónicos
            </Typography>
            <Typography variant="body2">
              {pet.medicalRecord?.allergies || 'Ninguna alergia declarada.'}
            </Typography>
          </Box>

          {pet.medicalRecord?.notes && (
            <Box mb={1}>
              <Typography variant="subtitle2" fontWeight="700" color="text.secondary">
                Notas Médicas Veterinarias
              </Typography>
              <Typography variant="body2">{pet.medicalRecord.notes}</Typography>
            </Box>
          )}

          <Divider sx={{ my: 1.5 }} />

          <Typography variant="caption" color="text.secondary" display="block">
            ⚡ Esta ficha se sincroniza y almacena de forma segura en tu dispositivo para estar disponible incluso sin señal de Internet en la clínica veterinaria.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button fullWidth variant="outlined" onClick={() => setMedicalOpen(false)} sx={{ minHeight: 44 }}>
            Cerrar Ficha
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
