import React, { useEffect, useState, useCallback } from 'react';
import {
  Container,
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  CardActions,
  Chip,
  Button,
  Stack,
  TextField,
  MenuItem,
  CircularProgress,
  LinearProgress,
  Alert,
} from '@mui/material';
import {
  AddLocationAlt as ReportIcon,
  Phone as PhoneIcon,
  LocationOn as PinIcon,
  AccessTime as TimeIcon,
} from '@mui/icons-material';
import { api, getApiErrorMessage } from '../services/api';
import { socket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { calculateDistanceKm } from '../services/geoService';
import { PetPhotoFrame } from '../components/Common/PetPhotoFrame';
import { Sighting } from '../types';

interface SightingsPageProps {
  onOpenQuickReport: () => void;
  lastReportedSighting?: Sighting | null;
}

export const SightingsPage: React.FC<SightingsPageProps> = ({
  onOpenQuickReport,
  lastReportedSighting,
}) => {
  const { user } = useAuth();
  const [sightings, setSightings] = useState<Sighting[]>([]);
  const [species, setSpecies] = useState<string>('all');
  const [collarStatus, setCollarStatus] = useState<string>('all');
  const [radiusKm, setRadiusKm] = useState<string>(
    user?.homeLatitude && user?.homeLongitude ? '25' : 'all'
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchSightings = useCallback(async () => {
    setRefreshing(true);
    setFetchError(null);
    try {
      const res = await api.get('/sightings', {
        params: {
          species: species !== 'all' ? species : undefined,
          collarStatus: collarStatus !== 'all' ? collarStatus : undefined,
        },
      });
      setSightings(res.data.sightings || []);
    } catch (err) {
      console.error('Error fetching sightings', err);
      setFetchError(getApiErrorMessage(err, 'No pudimos cargar los avistamientos en este momento.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [species, collarStatus]);

  useEffect(() => {
    void fetchSightings();
  }, [fetchSightings]);

  useEffect(() => {
    const handleNew = (newSighting: Sighting) => {
      setSightings((prev) => [newSighting, ...prev.filter((s) => s.id !== newSighting.id)]);
    };

    const handleWave = (payload: any) => {
      if ((payload.type === 'sighting' || payload.type === 'perimeter_escape') && payload.data) {
        setSightings((prev) => [payload.data, ...prev.filter((s) => s.id !== payload.data.id)]);
      }
    };

    socket.on('sighting:new', handleNew);
    socket.on('radar:wave', handleWave);

    return () => {
      socket.off('sighting:new', handleNew);
      socket.off('radar:wave', handleWave);
    };
  }, []);

  useEffect(() => {
    if (lastReportedSighting) {
      setSightings((prev) => [
        lastReportedSighting,
        ...prev.filter((s) => s.id !== lastReportedSighting.id),
      ]);
    }
  }, [lastReportedSighting]);

  const anchorLat = user?.homeLatitude;
  const anchorLng = user?.homeLongitude;

  const displayedSightings = sightings.filter((s) => {
    if (species !== 'all' && s.species !== species) return false;
    if (collarStatus !== 'all' && s.collarStatus !== collarStatus) return false;
    if (radiusKm !== 'all' && anchorLat !== undefined && anchorLng !== undefined) {
      const dist = calculateDistanceKm(anchorLat, anchorLng, s.latitude, s.longitude);
      if (dist > Number(radiusKm)) return false;
    }
    return true;
  });

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      {refreshing && sightings.length > 0 && (
        <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />
      )}

      {/* Title & Action */}
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight="800">
            Avistamientos en la Calle
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Reportes en tiempo real de mascotas encontradas por vecinos de la comunidad.
          </Typography>
        </Box>
        <Button
          variant="contained"
          color="secondary"
          startIcon={<ReportIcon />}
          onClick={onOpenQuickReport}
          sx={{ fontWeight: 700, minHeight: 44 }}
        >
          Publicar Avistamiento Callejero
        </Button>
      </Box>

      {/* Filters */}
      <Box display="flex" gap={2} mb={4} flexWrap="wrap">
        <TextField
          select
          size="small"
          label="Filtrar por Especie"
          value={species}
          onChange={(e) => setSpecies(e.target.value)}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="all">Todas las especies</MenuItem>
          <MenuItem value="dog">🐶 Solo Perros</MenuItem>
          <MenuItem value="cat">🐱 Solo Gatos</MenuItem>
          <MenuItem value="other">🐾 Otros</MenuItem>
        </TextField>

        <TextField
          select
          size="small"
          label="Collar o Placa"
          value={collarStatus}
          onChange={(e) => setCollarStatus(e.target.value)}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="all">Cualquier estado</MenuItem>
          <MenuItem value="with_collar">🔔 Con Collar</MenuItem>
          <MenuItem value="no_collar">🚫 Sin Collar</MenuItem>
        </TextField>

        {anchorLat !== undefined && anchorLng !== undefined && (
          <TextField
            select
            size="small"
            label="Distancia desde mi Hogar"
            value={radiusKm}
            onChange={(e) => setRadiusKm(e.target.value)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="5">Hasta 5 km</MenuItem>
            <MenuItem value="15">Hasta 15 km</MenuItem>
            <MenuItem value="25">Hasta 25 km (Mi ciudad)</MenuItem>
            <MenuItem value="all">Todos sin límite</MenuItem>
          </TextField>
        )}
      </Box>

      {fetchError && (
        <Alert
          severity="error"
          sx={{ mb: 3, borderRadius: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => void fetchSightings()} sx={{ fontWeight: 700 }}>
              Reintentar carga
            </Button>
          }
        >
          {fetchError}
        </Alert>
      )}

      {/* Grid */}
      {loading && sightings.length === 0 ? (
        <Box display="flex" justifyContent="center" py={8}>
          <CircularProgress />
        </Box>
      ) : displayedSightings.length === 0 ? (
        <Typography variant="body1" color="text.secondary" textAlign="center" py={6}>
          No hay avistamientos activos en tu zona con los filtros seleccionados.
        </Typography>
      ) : (
        <Grid container spacing={3}>
          {displayedSightings.map((s) => (
            <Grid item xs={12} sm={6} md={4} key={s.id}>
              <Card sx={{ borderRadius: 3, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <PetPhotoFrame src={s.photoUrl} alt={s.breed || 'Mascota'} height={240} />
                <CardContent sx={{ flexGrow: 1 }}>
                  <Stack direction="row" spacing={1} mb={1} flexWrap="wrap" gap={0.5}>
                    <Chip
                      label={s.species === 'dog' ? '🐶 Perro' : s.species === 'cat' ? '🐱 Gato' : '🐾 Mascota'}
                      size="small"
                      color="primary"
                    />
                    <Chip
                      label={
                        s.collarStatus === 'with_collar'
                          ? '🔔 Con Collar'
                          : s.collarStatus === 'no_collar'
                          ? 'Sin Collar'
                          : 'Dudoso'
                      }
                      size="small"
                      color={s.collarStatus === 'with_collar' ? 'secondary' : 'default'}
                    />
                  </Stack>

                  <Typography variant="h6" fontWeight="700" gutterBottom>
                    {s.breed || 'Mascota avistada'}
                  </Typography>

                  <Typography variant="body2" color="text.secondary" display="flex" alignItems="center" gap={0.5} mb={0.5}>
                    <PinIcon fontSize="small" color="action" /> {s.address}
                  </Typography>

                  <Typography variant="caption" color="text.secondary" display="flex" alignItems="center" gap={0.5} mb={1.5}>
                    <TimeIcon fontSize="small" color="action" /> Visto:{' '}
                    {new Date(s.seenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })},{' '}
                    {new Date(s.seenAt).toLocaleDateString()}
                  </Typography>

                  {s.notes && (
                    <Typography variant="body2" sx={{ fontStyle: 'italic', bgcolor: 'action.hover', p: 1, borderRadius: 1.5 }}>
                      "{s.notes}"
                    </Typography>
                  )}
                </CardContent>

                {s.contactPhone && (
                  <CardActions sx={{ p: 2, pt: 0 }}>
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={<PhoneIcon />}
                      href={`tel:${s.contactPhone}`}
                      sx={{ minHeight: 44 }}
                    >
                      Llamar a Quien Vio la Mascota
                    </Button>
                  </CardActions>
                )}
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Container>
  );
};
