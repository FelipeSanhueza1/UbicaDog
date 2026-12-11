import React, { useState } from 'react';
import { Box, Dialog, IconButton, Tooltip } from '@mui/material';
import { Close as CloseIcon, ZoomIn as ZoomIcon } from '@mui/icons-material';

interface PetPhotoFrameProps {
  src: string;
  alt: string;
  height?: number;
  allowZoom?: boolean;
  borderRadius?: number | string;
}

/**
 * Displays the entire pet photo without cropping heads/paws regardless of portrait or landscape aspect ratio,
 * using object-fit: contain over a soft ambient blurred backdrop, with optional click-to-zoom lightbox.
 */
export const PetPhotoFrame: React.FC<PetPhotoFrameProps> = ({
  src,
  alt,
  height = 240,
  allowZoom = true,
  borderRadius = 0,
}) => {
  const [zoomOpen, setZoomOpen] = useState(false);

  return (
    <>
      <Box
        onClick={() => {
          if (allowZoom && src) setZoomOpen(true);
        }}
        sx={{
          position: 'relative',
          width: '100%',
          height,
          borderRadius,
          overflow: 'hidden',
          cursor: allowZoom ? 'zoom-in' : 'default',
          bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#0B0F19' : '#E2E8F0'),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          '&:hover .pet-zoom-badge': {
            opacity: 1,
          },
        }}
      >
        {/* Ambient blurred fill so vertical/horizontal photos never show harsh bars */}
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url("${src}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'blur(20px) brightness(0.65)',
            transform: 'scale(1.18)',
          }}
        />

        {/* Full uncropped foreground photo */}
        <Box
          component="img"
          src={src}
          alt={alt}
          sx={{
            position: 'relative',
            zIndex: 1,
            maxWidth: '100%',
            maxHeight: '100%',
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transition: 'transform 0.25s ease',
          }}
        />

        {allowZoom && (
          <Tooltip title="Ver foto completa">
            <Box
              className="pet-zoom-badge"
              sx={{
                position: 'absolute',
                bottom: 8,
                right: 8,
                zIndex: 2,
                bgcolor: 'rgba(15, 23, 42, 0.72)',
                color: 'white',
                borderRadius: '50%',
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: { xs: 0.85, sm: 0 },
                transition: 'opacity 0.2s ease',
              }}
            >
              <ZoomIcon fontSize="small" />
            </Box>
          </Tooltip>
        )}
      </Box>

      {allowZoom && (
        <Dialog
          open={zoomOpen}
          onClose={() => setZoomOpen(false)}
          maxWidth="md"
          fullWidth
          PaperProps={{
            sx: {
              bgcolor: '#0B0F19',
              borderRadius: 3,
              overflow: 'hidden',
              position: 'relative',
            },
          }}
        >
          <IconButton
            onClick={() => setZoomOpen(false)}
            aria-label="Cerrar vista ampliada"
            sx={{
              position: 'absolute',
              top: 10,
              right: 10,
              zIndex: 10,
              bgcolor: 'rgba(0,0,0,0.6)',
              color: 'white',
              minWidth: 44,
              minHeight: 44,
              '&:hover': { bgcolor: 'rgba(0,0,0,0.85)' },
            }}
          >
            <CloseIcon />
          </IconButton>
          <Box
            display="flex"
            alignItems="center"
            justifyContent="center"
            p={1}
            sx={{ maxHeight: '85vh', minHeight: 280 }}
          >
            <Box
              component="img"
              src={src}
              alt={alt}
              sx={{
                maxWidth: '100%',
                maxHeight: '82vh',
                objectFit: 'contain',
              }}
            />
          </Box>
        </Dialog>
      )}
    </>
  );
};
