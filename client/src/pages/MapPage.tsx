import React, { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Paper,
  Typography,
  Chip,
  Stack,
  Button,
  IconButton,
  TextField,
  InputAdornment,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  CircularProgress,
  Divider,
  Tooltip,
} from '@mui/material';
import {
  AddLocationAlt as ReportIcon,
  Warning as WarningIcon,
  ChevronLeft as CompressLeftIcon,
  Search as SearchIcon,
  Close as ClearIcon,
  Security as SecurityIcon,
  LocationOn as PinIcon,
  Radar as RadarIcon,
  Lock as LockIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { UbicaMap } from '../components/Map/UbicaMap';
import { api } from '../services/api';
import { socket } from '../services/socket';
import {
  searchPlaces,
  resolveSelectedPlace,
  getUserCoordinates,
  GeocodedPlace,
  calculateDistanceKm,
} from '../services/geoService';
import { useAuth } from '../context/AuthContext';
import { Sighting, LostRadarPet, Pet } from '../types';

interface MapPageProps {
  onOpenQuickReport: () => void;
  lastReportedSighting?: Sighting | null;
  onActiveCoordsChange?: (coords: { lat: number; lng: number }) => void;
}

export const MapPage: React.FC<MapPageProps> = ({
  onOpenQuickReport,
  lastReportedSighting,
  onActiveCoordsChange,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sightings, setSightings] = useState<Sighting[]>([]);
  const [lostPets, setLostPets] = useState<LostRadarPet[]>([]);
  const [myPets, setMyPets] = useState<Pet[]>([]);
  const [togglingHomePetId, setTogglingHomePetId] = useState<string | null>(null);

  const [speciesFilter, setSpeciesFilter] = useState<'all' | 'dog' | 'cat' | 'other'>('all');
  const [collarFilter] = useState<'all' | 'with_collar' | 'no_collar'>('all');
  const [radarRadiusKm, setRadarRadiusKm] = useState<number>(5);
  const [currentUserCoords, setCurrentUserCoords] = useState<{ lat: number; lng: number } | null>(
    user?.homeLatitude && user?.homeLongitude ? { lat: user.homeLatitude, lng: user.homeLongitude } : null
  );
  const [panelCollapsed, setPanelCollapsed] = useState(false);

  // Address and street search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodedPlace[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [noSearchMatches, setNoSearchMatches] = useState(false);
  const [flyToCoords, setFlyToCoords] = useState<{ lat: number; lng: number } | null>(
    user?.homeLatitude && user?.homeLongitude ? { lat: user.homeLatitude, lng: user.homeLongitude } : null
  );

  const isProOrAdmin = Boolean(
    (user?.subscriptionTier && user.subscriptionTier !== 'free') || user?.role === 'admin'
  );

  // Only pets with (Pro/Annual/Manada OR Purchased QR Plate) AND downloaded QR AND not currently lost
  const eligibleHomeRadioPets = myPets.filter(
    (p) => !p.isLost && Boolean(p.hasDownloadedQr) && (isProOrAdmin || Boolean(p.hasPurchasedPlate))
  );
  const activeHomeRadioPets = eligibleHomeRadioPets.filter((p) => Boolean(p.homeRadioActive));

  const homeLocation =
    user?.homeLatitude !== undefined && user?.homeLongitude !== undefined
      ? {
          lat: user.homeLatitude,
          lng: user.homeLongitude,
          address: user.homeAddress || 'Tu Hogar Registrado',
          safeRadiusMeters: 150,
          hasActiveHomeRadio: activeHomeRadioPets.length > 0,
          activePetNames: activeHomeRadioPets.map((p) => p.name),
        }
      : null;

  const fetchData = useCallback(async () => {
    try {
      const requests: Promise<any>[] = [api.get('/sightings'), api.get('/pets/radar-active')];
      if (user) {
        requests.push(api.get('/pets/my-pets').catch(() => ({ data: { pets: [] } })));
      }
      const [sightingsRes, radarRes, myPetsRes] = await Promise.all(requests);
      setSightings(sightingsRes.data.sightings || []);
      setLostPets(radarRes.data.radarPets || []);
      if (myPetsRes?.data?.pets) {
        setMyPets(myPetsRes.data.pets);
      }
    } catch (err) {
      console.error('Error fetching map data', err);
    }
  }, [user]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleTogglePetHomeRadio = async (pet: Pet) => {
    const nextActive = !pet.homeRadioActive;
    setTogglingHomePetId(pet.id);
    // Optimistically flip home radio state immediately for instant UI responsiveness
    setMyPets((prev) =>
      prev.map((p) => (p.id === pet.id ? { ...p, homeRadioActive: nextActive } : p))
    );
    if (nextActive) {
      setFlyToCoords({ lat: pet.homeLatitude, lng: pet.homeLongitude });
    }

    try {
      const res = await api.patch(`/pets/${pet.id}/toggle-home-radio`);
      if (res.data?.pet) {
        setMyPets((prev) =>
          prev.map((p) => (p.id === pet.id ? { ...p, ...res.data.pet } : p))
        );
      }
    } catch (err) {
      // Roll back optimistic state on failure
      setMyPets((prev) =>
        prev.map((p) => (p.id === pet.id ? { ...p, homeRadioActive: pet.homeRadioActive } : p))
      );
      console.error('Error toggling home radio from map', err);
    } finally {
      setTogglingHomePetId(null);
    }
  };

  // Center map automatically on user's saved Home once AuthContext finishes loading
  useEffect(() => {
    if (user?.homeLatitude !== undefined && user?.homeLongitude !== undefined) {
      const coords = { lat: user.homeLatitude, lng: user.homeLongitude };
      setCurrentUserCoords(coords);
      setFlyToCoords(coords);
      onActiveCoordsChange?.(coords);
    } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
      let cancelled = false;
      getUserCoordinates({
        desiredAccuracyMeters: 30,
        refinementWindowMs: 3500,
        timeoutMs: 8000,
      })
        .then((coords) => {
          if (cancelled) return;
          const next = { lat: coords.lat, lng: coords.lng };
          setCurrentUserCoords(next);
          setFlyToCoords(next);
          onActiveCoordsChange?.(next);
        })
        .catch(() => {
          // Keep default center if GPS not yet permitted
        });
      return () => {
        cancelled = true;
      };
    }
  }, [user?.id, user?.homeLatitude, user?.homeLongitude]);

  const handleUserLocationFound = (lat: number, lng: number) => {
    const coords = { lat, lng };
    setCurrentUserCoords(coords);
    onActiveCoordsChange?.(coords);
  };

  // Real-time socket updates for sightings, perimeter escapes (auto-off green radar -> lost pet), and home radio toggles
  useEffect(() => {
    const handleNewSighting = (newSighting: Sighting) => {
      setSightings((prev) => [newSighting, ...prev.filter((s) => s.id !== newSighting.id)]);
    };

    const handleRadarWave = (payload: any) => {
      if (payload.type === 'sighting' && payload.data) {
        setSightings((prev) => [payload.data, ...prev.filter((s) => s.id !== payload.data.id)]);
      } else if (payload.type === 'perimeter_escape') {
        if (payload.data) {
          setSightings((prev) => [payload.data, ...prev.filter((s) => s.id !== payload.data.id)]);
        }
        // Refresh both lostPets and myPets so the Green Home Radar turns OFF and Red Lost Radar turns ON immediately
        void fetchData();
      } else if (payload.type === 'lost_pet') {
        void fetchData();
      }
    };

    const handleHomeRadioSync = (incomingPet?: Pet) => {
      if (incomingPet && incomingPet.id) {
        let matched = false;
        setMyPets((prev) => {
          if (!prev.some((p) => p.id === incomingPet.id)) return prev;
          matched = true;
          return prev.map((p) => (p.id === incomingPet.id ? { ...p, ...incomingPet } : p));
        });
        if (incomingPet.isLost === false) {
          setLostPets((prev) => prev.filter((lp) => lp.petId !== incomingPet.id));
        }
        if (matched && !incomingPet.isLost) {
          return;
        }
      }
      void fetchData();
    };

    socket.on('sighting:new', handleNewSighting);
    socket.on('radar:wave', handleRadarWave);
    socket.on('pet:home-radio:updated', handleHomeRadioSync);
    socket.on('pet:updated', handleHomeRadioSync);

    return () => {
      socket.off('sighting:new', handleNewSighting);
      socket.off('radar:wave', handleRadarWave);
      socket.off('pet:home-radio:updated', handleHomeRadioSync);
      socket.off('pet:updated', handleHomeRadioSync);
    };
  }, [fetchData]);

  // If a sighting was just submitted by the user in this session, inject immediately and fly to it
  useEffect(() => {
    if (lastReportedSighting) {
      setSightings((prev) => [
        lastReportedSighting,
        ...prev.filter((s) => s.id !== lastReportedSighting.id),
      ]);
      setFlyToCoords({ lat: lastReportedSighting.latitude, lng: lastReportedSighting.longitude });
    }
  }, [lastReportedSighting]);

  // Fast debounced Google-Maps-style search biased towards user's coordinates
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      setNoSearchMatches(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      setNoSearchMatches(false);
      const places = await searchPlaces(searchQuery, currentUserCoords || flyToCoords);
      setSearchResults(places);
      setNoSearchMatches(places.length === 0);
      setIsSearching(false);
    }, 340);

    return () => clearTimeout(timer);
  }, [searchQuery, currentUserCoords]);

  const handleSelectPlace = async (place: GeocodedPlace) => {
    setSearchResults([]);
    setNoSearchMatches(false);
    setSearchQuery(place.primaryText || place.displayName.split(',')[0]);
    const resolved = await resolveSelectedPlace(place);
    const coords = { lat: resolved.lat, lng: resolved.lng };
    setFlyToCoords(coords);
    setCurrentUserCoords(coords);
    onActiveCoordsChange?.(coords);
  };

  const radarAnchor = currentUserCoords || flyToCoords;

  const filteredSightings = sightings.filter((s) => {
    if (speciesFilter !== 'all' && s.species !== speciesFilter) return false;
    if (collarFilter !== 'all' && s.collarStatus !== collarFilter) return false;
    if (radarRadiusKm && radarAnchor) {
      const dist = calculateDistanceKm(radarAnchor.lat, radarAnchor.lng, s.latitude, s.longitude);
      if (dist > radarRadiusKm) return false;
    }
    return true;
  });

  const filteredLostPets = lostPets.filter((p) => {
    if (speciesFilter !== 'all' && p.species !== speciesFilter) return false;
    if (radarRadiusKm && radarAnchor) {
      const dist = calculateDistanceKm(
        radarAnchor.lat,
        radarAnchor.lng,
        p.centerLatitude,
        p.centerLongitude
      );
      if (dist > radarRadiusKm) return false;
    }
    return true;
  });

  return (
    <Box sx={{ position: 'relative', width: '100%', height: 'calc(100vh - 65px)', overflow: 'hidden' }}>
      <UbicaMap
        sightings={filteredSightings}
        lostPets={filteredLostPets}
        homeRadioPets={activeHomeRadioPets}
        homeLocation={homeLocation}
        flyToCoords={flyToCoords}
        onUserLocationFound={handleUserLocationFound}
      />

      {homeLocation && (
        <Chip
          icon={<SecurityIcon sx={{ fontSize: '15px !important' }} />}
          label={
            activeHomeRadioPets.length > 0
              ? `🟢 Radio Hogar Activo (${activeHomeRadioPets.map((p) => p.name).join(', ')})`
              : '🏠 Hogar en Mapa'
          }
          color={activeHomeRadioPets.length > 0 ? 'success' : 'default'}
          size="small"
          onClick={() => setFlyToCoords({ lat: homeLocation.lat, lng: homeLocation.lng })}
          sx={{
            position: 'absolute',
            bottom: { xs: 82, sm: 24 },
            left: { xs: 16, sm: 24 },
            zIndex: 1000,
            backdropFilter: 'blur(8px)',
            bgcolor:
              activeHomeRadioPets.length > 0
                ? undefined
                : (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(17, 24, 39, 0.92)'
                      : 'rgba(255, 255, 255, 0.95)',
            color: activeHomeRadioPets.length > 0 ? undefined : 'text.primary',
            border: activeHomeRadioPets.length > 0 ? undefined : '1px solid',
            borderColor: 'divider',
            boxShadow: 2,
            fontWeight: 800,
          }}
        />
      )}

      {/* Global Address Search Bar (Next to Leaflet zoom controls) */}
      <Box
        sx={{
          position: 'absolute',
          top: { xs: 12, sm: 16 },
          left: { xs: 58, sm: 66 },
          zIndex: 1000,
          width: { xs: 'calc(100vw - 80px)', sm: 310, md: 360 },
          maxWidth: 380,
        }}
      >
        <Paper
          elevation={3}
          sx={{
            display: 'flex',
            alignItems: 'center',
            p: '4px 10px',
            borderRadius: 3,
            backgroundColor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(17, 24, 39, 0.94)' : 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <TextField
            fullWidth
            size="small"
            placeholder="Buscar dirección, calle y número..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            variant="standard"
            InputProps={{
              disableUnderline: true,
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" sx={{ color: 'primary.main', mr: 0.5 }} />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  {isSearching ? (
                    <CircularProgress size={16} />
                  ) : searchQuery ? (
                    <IconButton
                      size="small"
                      aria-label="Limpiar búsqueda"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchResults([]);
                        setNoSearchMatches(false);
                      }}
                    >
                      <ClearIcon fontSize="small" />
                    </IconButton>
                  ) : null}
                </InputAdornment>
              ),
              sx: { fontSize: '0.88rem' },
            }}
          />
        </Paper>

        {/* Search Results Dropdown */}
        {(searchResults.length > 0 || noSearchMatches) && (
          <Paper
            elevation={4}
            sx={{
              mt: 0.5,
              maxHeight: 280,
              overflowY: 'auto',
              borderRadius: 2.5,
              backgroundColor: (theme) =>
                theme.palette.mode === 'dark' ? 'rgba(17, 24, 39, 0.98)' : 'rgba(255, 255, 255, 0.98)',
            }}
          >
            {noSearchMatches ? (
              <Box p={2}>
                <Typography variant="caption" color="text.secondary">
                  No encontramos coincidencias exactas. Prueba escribiendo calle y comuna o ciudad (ej. "Riquelme La Florida").
                </Typography>
              </Box>
            ) : (
              <List dense disablePadding>
                {searchResults.map((place, idx) => (
                  <ListItem key={idx} disablePadding divider={idx < searchResults.length - 1}>
                    <ListItemButton onClick={() => handleSelectPlace(place)} sx={{ py: 1 }}>
                      <PinIcon fontSize="small" color="primary" sx={{ mr: 1.2, flexShrink: 0 }} />
                      <ListItemText
                        primary={place.primaryText || place.displayName.split(',')[0]}
                        secondary={place.secondaryText || place.displayName.split(',').slice(1, 3).join(', ')}
                        primaryTypographyProps={{ fontWeight: 800, fontSize: '0.85rem' }}
                        secondaryTypographyProps={{ fontSize: '0.73rem' }}
                      />
                      {place.distanceLabel && (
                        <Chip
                          label={place.distanceLabel}
                          size="small"
                          variant="outlined"
                          sx={{ ml: 1, fontSize: '0.68rem', fontWeight: 700, flexShrink: 0 }}
                        />
                      )}
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            )}
          </Paper>
        )}
      </Box>

      {/* Floating Control Overlay - Below Zoom Buttons on Mobile, Compresses Right-to-Left to Symbol Only */}
      <Paper
        elevation={4}
        sx={{
          position: 'absolute',
          top: { xs: 88, sm: 16 },
          left: { xs: 10, sm: 'auto' },
          right: { xs: 'auto', sm: 16 },
          zIndex: 999,
          borderRadius: panelCollapsed ? '12px' : 3,
          overflow: 'hidden',
          backdropFilter: 'blur(10px)',
          backgroundColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(17, 24, 39, 0.94)' : 'rgba(255, 255, 255, 0.95)',
          width: panelCollapsed ? 44 : { xs: 'calc(100vw - 20px)', sm: 365 },
          maxWidth: panelCollapsed ? 44 : { xs: 'calc(100vw - 20px)', sm: 365 },
          height: panelCollapsed ? 44 : 'auto',
          maxHeight: panelCollapsed ? 44 : 460,
          minHeight: 44,
          transition:
            'width 0.28s cubic-bezier(0.4, 0, 0.2, 1), max-width 0.28s cubic-bezier(0.4, 0, 0.2, 1), max-height 0.28s cubic-bezier(0.4, 0, 0.2, 1), border-radius 0.25s ease',
        }}
      >
        {panelCollapsed ? (
          <Tooltip title="Abrir Radar en Vivo" placement="right">
            <IconButton
              onClick={() => setPanelCollapsed(false)}
              aria-label="Abrir Radar en Vivo"
              sx={{
                width: 44,
                height: 44,
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <WarningIcon color="error" fontSize="small" />
            </IconButton>
          </Tooltip>
        ) : (
          <Box
            sx={{
              width: { xs: 'calc(100vw - 20px)', sm: 365 },
              boxSizing: 'border-box',
              p: { xs: 1.5, sm: 2 },
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
              <Box display="flex" alignItems="center" gap={1}>
                <WarningIcon color="error" fontSize="small" />
                <Typography variant="subtitle2" fontWeight="800">
                  Radar en Vivo
                </Typography>
              </Box>
              <Box display="flex" alignItems="center" gap={0.5}>
                <Chip
                  label={`${filteredLostPets.length} Perdidos • ${filteredSightings.length} Vistos`}
                  size="small"
                  color="error"
                  variant="outlined"
                  sx={{ fontWeight: 700, fontSize: '0.75rem' }}
                />
                <IconButton
                  onClick={() => setPanelCollapsed(true)}
                  aria-label="Comprimir Radar en Vivo"
                  sx={{ minWidth: 44, minHeight: 44, mr: -1, my: -0.75 }}
                >
                  <CompressLeftIcon fontSize="small" />
                </IconButton>
              </Box>
            </Stack>

            <Box pt={0.5}>
              {/* Species Filters */}
              <Typography variant="caption" fontWeight="800" color="text.secondary" display="block" mb={0.5}>
                ESPECIES:
              </Typography>
              <Stack direction="row" spacing={0.8} mb={1.2}>
                <Chip
                  label="Todos"
                  size="small"
                  color={speciesFilter === 'all' ? 'primary' : 'default'}
                  onClick={() => setSpeciesFilter('all')}
                  clickable
                />
                <Chip
                  label="🐶 Perros"
                  size="small"
                  color={speciesFilter === 'dog' ? 'primary' : 'default'}
                  onClick={() => setSpeciesFilter('dog')}
                  clickable
                />
                <Chip
                  label="🐱 Gatos"
                  size="small"
                  color={speciesFilter === 'cat' ? 'primary' : 'default'}
                  onClick={() => setSpeciesFilter('cat')}
                  clickable
                />
              </Stack>

              {/* Location-Anchored Radar Radius Filter: strictly 1 km, 3 km, 5 km, 10 km */}
              <Typography variant="caption" fontWeight="800" color="text.secondary" display="block" mb={0.5}>
                {radarAnchor ? 'RADIO DESDE TU UBICACIÓN:' : 'RADIO DE BÚSQUEDA:'}
              </Typography>
              <Stack direction="row" spacing={0.8} flexWrap="wrap" gap={0.5}>
                {[
                  { label: '1 km', value: 1 },
                  { label: '3 km', value: 3 },
                  { label: '5 km', value: 5 },
                  { label: '10 km', value: 10 },
                ].map((r) => (
                  <Chip
                    key={r.label}
                    label={r.label}
                    size="small"
                    color={radarRadiusKm === r.value ? 'error' : 'default'}
                    variant={radarRadiusKm === r.value ? 'filled' : 'outlined'}
                    onClick={() => setRadarRadiusKm(r.value)}
                    clickable
                    sx={{ fontWeight: 700, fontSize: '0.75rem' }}
                  />
                ))}
              </Stack>

              {/* GREEN HOME RADIO OPTION FOR REGISTERED PETS */}
              {user && myPets.length > 0 && (
                <>
                  <Divider sx={{ my: 1.4 }} />
                  <Typography variant="caption" fontWeight="800" color="success.main" display="block" mb={0.6}>
                    🟢 RADIO HOGAR (MASCOTA EN CASA • 150m):
                  </Typography>

                  {eligibleHomeRadioPets.length > 0 ? (
                    <Stack spacing={0.8}>
                      {eligibleHomeRadioPets.map((pet) => (
                        <Button
                          key={pet.id}
                          fullWidth
                          size="small"
                          color="success"
                          variant={pet.homeRadioActive ? 'contained' : 'outlined'}
                          disabled={togglingHomePetId === pet.id}
                          startIcon={
                            togglingHomePetId === pet.id ? (
                              <CircularProgress size={15} color="inherit" />
                            ) : (
                              <RadarIcon fontSize="small" />
                            )
                          }
                          onClick={() => handleTogglePetHomeRadio(pet)}
                          sx={{ fontWeight: 800, minHeight: 40, fontSize: '0.78rem', justifyContent: 'flex-start' }}
                        >
                          {pet.homeRadioActive
                            ? `🟢 ${pet.name} en Hogar (Radio Activo)`
                            : `Activar radio hogar (${pet.name})`}
                        </Button>
                      ))}
                    </Stack>
                  ) : myPets.some((p) => !p.isLost) ? (
                    <Button
                      fullWidth
                      size="small"
                      variant="outlined"
                      color="inherit"
                      startIcon={<LockIcon fontSize="small" />}
                      onClick={() => navigate('/my-pets')}
                      sx={{
                        fontWeight: 700,
                        minHeight: 40,
                        fontSize: '0.75rem',
                        textAlign: 'left',
                        justifyContent: 'flex-start',
                      }}
                    >
                      Requiere Placa QR o Plan Pro + Descargar QR
                    </Button>
                  ) : (
                    <Typography variant="caption" color="error.main" fontWeight="700">
                      🚨 Radio Hogar apagado automáticamente: mascota en alerta de pérdida.
                    </Typography>
                  )}
                </>
              )}
            </Box>
          </Box>
        )}
      </Paper>

      {/* Floating Bottom Action for Street Sighting */}
      <Box
        sx={{
          position: 'absolute',
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1000,
        }}
      >
        <Button
          variant="contained"
          color="secondary"
          size="large"
          startIcon={<ReportIcon />}
          onClick={onOpenQuickReport}
          sx={{
            px: 3,
            py: 1.4,
            minHeight: 44,
            fontWeight: 800,
            fontSize: '0.95rem',
            borderRadius: 50,
            whiteSpace: 'nowrap',
            boxShadow: '0 8px 24px rgba(249, 115, 22, 0.45)',
          }}
        >
          ¿Viste una Mascota en la Calle? Publicar Aquí
        </Button>
      </Box>
    </Box>
  );
};
