import React from 'react';
import {
  Container,
  Paper,
  Box,
  Typography,
  Button,
  Divider,
  Stack,
  Alert,
} from '@mui/material';
import {
  ArrowBack as BackIcon,
  Shield as PrivacyIcon,
  Gavel as TermsIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';

interface LegalPageProps {
  section: 'privacy' | 'terms';
}

export const LegalPage: React.FC<LegalPageProps> = ({ section }) => {
  const navigate = useNavigate();
  const isPrivacy = section === 'privacy';

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 } }}>
      <Button
        startIcon={<BackIcon />}
        onClick={() => navigate('/')}
        sx={{ mb: 2, minHeight: 44, fontWeight: 700 }}
      >
        Volver al Mapa
      </Button>

      <Paper elevation={2} sx={{ p: { xs: 2.5, md: 4 }, borderRadius: 3 }}>
        <Box display="flex" alignItems="center" gap={1.5} mb={1}>
          {isPrivacy ? (
            <PrivacyIcon color="primary" fontSize="large" />
          ) : (
            <TermsIcon color="primary" fontSize="large" />
          )}
          <Typography variant="h4" fontWeight="800" fontSize={{ xs: '1.5rem', md: '2rem' }}>
            {isPrivacy ? 'Política de Privacidad' : 'Términos y Condiciones'}
          </Typography>
        </Box>
        <Typography variant="caption" color="text.secondary" display="block" mb={3}>
          UbicaDog Chile • Última actualización: Diciembre 2026 • Referencia legal: Ley N.º 21.719 de Protección de Datos Personales
        </Typography>

        <Stack direction="row" spacing={1} mb={3} flexWrap="wrap" useFlexGap>
          <Button
            variant={isPrivacy ? 'contained' : 'outlined'}
            onClick={() => navigate('/privacy')}
            sx={{ minHeight: 44, fontWeight: 700 }}
          >
            Privacidad y Datos
          </Button>
          <Button
            variant={!isPrivacy ? 'contained' : 'outlined'}
            onClick={() => navigate('/terms')}
            sx={{ minHeight: 44, fontWeight: 700 }}
          >
            Términos de Uso
          </Button>
        </Stack>

        <Divider sx={{ mb: 3 }} />

        {isPrivacy ? (
          <Stack spacing={2.5}>
            <Box>
              <Typography variant="h6" fontWeight="800" gutterBottom>
                1. Qué datos recopilamos y para qué
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                En UbicaDog recopilamos únicamente los datos necesarios para proteger y rescatar mascotas: nombre, correo electrónico, contraseña cifrada con <strong>bcrypt</strong>, teléfono de contacto (opcional), dirección de envío únicamente cuando solicitas una Placa Metálica Física, fotografías de mascotas/avistamientos y coordenadas de geolocalización <strong>GPS únicamente cuando tú otorgas permiso</strong> en tu dispositivo.
              </Typography>
            </Box>

            <Box>
              <Typography variant="h6" fontWeight="800" gutterBottom>
                2. Uso de terceros y seguridad
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                Trabajamos con proveedores confiables para operar el servicio: <strong>Google Maps Platform</strong> (mapas y geocodificación exacta), <strong>Mercado Pago Chile</strong> y <strong>Flow.cl</strong> (pagos seguros en CLP sin almacenar datos de tu tarjeta en nuestros servidores), <strong>Resend / SendGrid</strong> (correos de alerta de fuga perimetral) y <strong>Web Push (VAPID)</strong> para notificaciones de rescate. No vendemos ni alquilamos tus datos personales a terceros ni mostramos publicidad invasiva.
              </Typography>
            </Box>

            <Box>
              <Typography variant="h6" fontWeight="800" gutterBottom>
                3. Eliminación de cuenta y derechos sobre tus datos
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                Puedes solicitar o ejecutar la eliminación inmediata y permanente de tu cuenta, fichas de mascotas, placas QR asociadas y tokens de notificación en cualquier momento desde <strong>Mi Perfil → Privacidad y Eliminación de Cuenta → Eliminar mi Cuenta</strong> (tanto en la web como en la app móvil). Los reportes anónimos de avistamientos callejeros se disocian de tu identidad para conservar el historial comunitario de rescate.
              </Typography>
            </Box>

            <Alert severity="info" sx={{ borderRadius: 2 }}>
              Contacto de privacidad y soporte: <strong>contacto@ubicadog.cl</strong>
            </Alert>
          </Stack>
        ) : (
          <Stack spacing={2.5}>
            <Box>
              <Typography variant="h6" fontWeight="800" gutterBottom>
                1. Propósito comunitario de UbicaDog
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                UbicaDog es una red comunitaria georreferenciada orientada exclusivamente a reportar avistamientos de animales en la calle, gestionar fichas médicas/QR de mascotas y facilitar el reencuentro con sus familias.
              </Typography>
            </Box>

            <Box>
              <Typography variant="h6" fontWeight="800" gutterBottom>
                2. Edad mínima, veracidad de reportes y conducta
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                Para contratar planes de pago o solicitar placas físicas debes ser mayor de 18 años o contar con autorización de un adulto responsable. Queda estrictamente prohibido publicar reportes falsos, suplantar identidades, subir contenido ajeno a animales o realizar pruebas automatizadas contra la plataforma sin autorización escrita.
              </Typography>
            </Box>

            <Box>
              <Typography variant="h6" fontWeight="800" gutterBottom>
                3. Planes, pagos en CLP y limitaciones técnicas del GPS
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                Los planes y productos oficiales se cobran en Pesos Chilenos (CLP) a través de Mercado Pago Chile o Flow.cl. La precisión del GPS y del <strong>Radio Hogar Verde (150 m)</strong> depende de la señal satelital, antena y permisos del teléfono del usuario o rescatista, por lo que UbicaDog opera como una herramienta de apoyo comunitario y no reemplaza medidas físicas de resguardo animal.
              </Typography>
            </Box>

            <Alert severity="info" sx={{ borderRadius: 2 }}>
              ¿Dudas sobre pedidos de placas físicas o suscripciones? Escríbenos a <strong>contacto@ubicadog.cl</strong>
            </Alert>
          </Stack>
        )}
      </Paper>
    </Container>
  );
};
