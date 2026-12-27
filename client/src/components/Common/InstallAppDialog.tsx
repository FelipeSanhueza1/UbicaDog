import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  Typography,
  Button,
  IconButton,
  Paper,
  Alert,
  Chip,
  Stack,
  Divider,
} from '@mui/material';
import {
  Close as CloseIcon,
  Android as AndroidIcon,
  Apple as AppleIcon,
  IosShare as IosShareIcon,
  AddBoxOutlined as AddBoxIcon,
  MoreVert as MoreVertIcon,
  InstallMobile as InstallMobileIcon,
  ContentCopy as CopyIcon,
  CheckCircle as CheckIcon,
  OpenInNew as OpenInNewIcon,
} from '@mui/icons-material';
import { ConfiguredStoreUrls, InstallEnvironment } from '../../utils/appInstall';

interface InstallAppDialogProps {
  open: boolean;
  onClose: () => void;
  environment: InstallEnvironment;
  stores: ConfiguredStoreUrls;
  canPromptNativePwa: boolean;
  onTriggerNativePwa: () => Promise<void>;
}

export const InstallAppDialog: React.FC<InstallAppDialogProps> = ({
  open,
  onClose,
  environment,
  stores,
  canPromptNativePwa,
  onTriggerNativePwa,
}) => {
  const [copied, setCopied] = useState(false);

  const appOriginUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://ubicadog.cl';

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(appOriginUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }
    } catch {
      // Clipboard API restricted
    }
  };

  const handleOpenStore = (url: string) => {
    window.location.assign(url);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          overflow: 'hidden',
        },
      }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1.5,
        }}
      >
        <Box display="flex" alignItems="center" gap={1.2}>
          <InstallMobileIcon color="primary" />
          <Typography variant="h6" fontWeight="800" fontSize="1.05rem">
            UbicaDog en tu Celular
          </Typography>
        </Box>
        <IconButton
          onClick={onClose}
          aria-label="Cerrar ventana de instalación"
          sx={{ minWidth: 44, minHeight: 44 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ pt: 2, pb: 2.5 }}>
        {environment.isStandalone && (
          <Alert severity="success" icon={<CheckIcon />} sx={{ mb: 2, borderRadius: 2 }}>
            Ya estás usando la aplicación instalada de UbicaDog en pantalla completa.
          </Alert>
        )}

        {/* Rescue Guide for Instagram / WhatsApp / TikTok In-App Browsers */}
        {environment.isInAppBrowser && (
          <Alert severity="warning" sx={{ mb: 2.5, borderRadius: 2 }}>
            <Typography variant="subtitle2" fontWeight="800" gutterBottom>
              Estás dentro del navegador de {environment.inAppName}
            </Typography>
            <Typography variant="caption" display="block" sx={{ mb: 1.2, lineHeight: 1.45 }}>
              Para descargar e instalar la app sin bloqueos, toca los <strong>3 puntos (⋯)</strong> en la esquina superior y elige{' '}
              <strong>
                &ldquo;Abrir en {environment.platform === 'ios' ? 'Safari' : 'Chrome / navegador externo'}&rdquo;
              </strong>
              .
            </Typography>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={copied ? <CheckIcon /> : <CopyIcon />}
              onClick={handleCopyLink}
              sx={{ minHeight: 44, fontWeight: 700 }}
            >
              {copied ? 'Enlace copiado' : 'Copiar enlace para Safari / Chrome'}
            </Button>
          </Alert>
        )}

        {/* Direct Native Store Buttons (Google Play & Apple App Store) */}
        <Typography variant="subtitle2" fontWeight="800" mb={1.2}>
          Descarga para tu dispositivo
        </Typography>

        <Stack spacing={1.5} mb={2.5}>
          {/* Android / Google Play Option */}
          {(environment.platform === 'android' || environment.platform === 'desktop') && (
            <Paper
              variant="outlined"
              sx={{
                p: 1.75,
                borderRadius: 2.5,
                borderColor: environment.platform === 'android' ? 'primary.main' : 'divider',
              }}
            >
              <Box display="flex" alignItems="center" justifyContent="space-between" mb={1} gap={1}>
                <Box display="flex" alignItems="center" gap={1}>
                  <AndroidIcon sx={{ color: '#10B981' }} />
                  <Typography variant="subtitle2" fontWeight="800">
                    Android · Google Play
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  color={stores.googlePlayUrl || canPromptNativePwa ? 'success' : 'primary'}
                  label={
                    stores.googlePlayUrl
                      ? 'Google Play'
                      : canPromptNativePwa
                      ? '1 Toque Listo'
                      : 'App Directa PWA'
                  }
                  sx={{ fontWeight: 700, fontSize: '0.68rem' }}
                />
              </Box>

              {stores.googlePlayUrl ? (
                <Button
                  fullWidth
                  variant="contained"
                  color="primary"
                  endIcon={<OpenInNewIcon />}
                  onClick={() => handleOpenStore(stores.googlePlayUrl!)}
                  sx={{ minHeight: 46, fontWeight: 800, borderRadius: 2 }}
                >
                  Abrir en Google Play Store
                </Button>
              ) : canPromptNativePwa ? (
                <Button
                  fullWidth
                  variant="contained"
                  color="primary"
                  startIcon={<InstallMobileIcon />}
                  onClick={async () => {
                    await onTriggerNativePwa();
                    onClose();
                  }}
                  sx={{ minHeight: 46, fontWeight: 800, borderRadius: 2 }}
                >
                  Instalar Ahora (1 Toque)
                </Button>
              ) : (
                <Box display="flex" alignItems="center" gap={1.2} pt={0.5}>
                  <MoreVertIcon color="primary" fontSize="small" />
                  <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.4 }}>
                    Toca el menú <strong>⋮</strong> arriba en Chrome y pulsa{' '}
                    <strong>&ldquo;Instalar aplicación&rdquo;</strong> para dejar el ícono directo en tu inicio.
                  </Typography>
                </Box>
              )}
            </Paper>
          )}

          {/* iPhone / iPad / Apple App Store Option */}
          {(environment.platform === 'ios' || environment.platform === 'desktop') && (
            <Paper
              variant="outlined"
              sx={{
                p: 1.75,
                borderRadius: 2.5,
                borderColor: environment.platform === 'ios' ? 'primary.main' : 'divider',
              }}
            >
              <Box display="flex" alignItems="center" justifyContent="space-between" mb={1} gap={1}>
                <Box display="flex" alignItems="center" gap={1}>
                  <AppleIcon />
                  <Typography variant="subtitle2" fontWeight="800">
                    iPhone / iPad · App Store
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  color={stores.appleAppStoreUrl ? 'success' : 'primary'}
                  label={stores.appleAppStoreUrl ? 'App Store' : 'Instalación Directa iOS'}
                  sx={{ fontWeight: 700, fontSize: '0.68rem' }}
                />
              </Box>

              {stores.appleAppStoreUrl ? (
                <Button
                  fullWidth
                  variant="contained"
                  color="primary"
                  endIcon={<OpenInNewIcon />}
                  onClick={() => handleOpenStore(stores.appleAppStoreUrl!)}
                  sx={{ minHeight: 46, fontWeight: 800, borderRadius: 2 }}
                >
                  Abrir en Apple App Store
                </Button>
              ) : (
                <Stack spacing={1} mt={0.5}>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      p: 1.2,
                      borderRadius: 2,
                      bgcolor: 'action.hover',
                    }}
                  >
                    <IosShareIcon color="primary" />
                    <Typography variant="caption" fontWeight="600" sx={{ lineHeight: 1.35 }}>
                      <strong>Paso 1:</strong> En Safari, toca el botón <strong>Compartir</strong> en la barra inferior.
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      p: 1.2,
                      borderRadius: 2,
                      bgcolor: 'action.hover',
                    }}
                  >
                    <AddBoxIcon color="primary" />
                    <Typography variant="caption" fontWeight="600" sx={{ lineHeight: 1.35 }}>
                      <strong>Paso 2:</strong> Elige <strong>&ldquo;Agregar a inicio&rdquo;</strong> para usar GPS y Alertas Push como app nativa.
                    </Typography>
                  </Box>
                </Stack>
              )}
            </Paper>
          )}
        </Stack>

        {environment.platform === 'desktop' && (
          <>
            <Divider sx={{ mb: 2 }} />
            <Box display="flex" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
              <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 180 }}>
                ¿Estás en tu computador? Copia el enlace y ábrelo en tu celular para descargarla directo.
              </Typography>
              <Button
                variant="outlined"
                size="small"
                startIcon={copied ? <CheckIcon /> : <CopyIcon />}
                onClick={handleCopyLink}
                sx={{ minHeight: 44, fontWeight: 700 }}
              >
                {copied ? 'Copiado' : 'Copiar Link'}
              </Button>
            </Box>
          </>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5 }}>
        <Button
          onClick={onClose}
          color="inherit"
          sx={{ minHeight: 44, fontWeight: 700 }}
        >
          Entendido
        </Button>
      </DialogActions>
    </Dialog>
  );
};
