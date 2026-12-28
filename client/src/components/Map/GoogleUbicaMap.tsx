import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Typography,
  Card,
  CardMedia,
  CardContent,
  Button,
  Fab,
  Tooltip,
  Snackbar,
  Alert,
  Chip,
  IconButton,
  Paper,
  ToggleButtonGroup,
  ToggleButton,
  CircularProgress,
} from '@mui/material';
import {
  MyLocation as GpsIcon,
  Phone as PhoneIcon,
  Close as CloseIcon,
  SatelliteAlt as SatelliteIcon,
  Map as MapIcon,
} from '@mui/icons-material';
import { Sighting, LostRadarPet, Pet } from '../../types';
import { getUserCoordinates, loadGoogleMapsSdk } from '../../services/geoService';
import { sendUserLocation } from '../../services/socket';
import { useAppTheme } from '../../theme/ThemeContext';
import type { HomeLocationData } from './UbicaMap';

interface GoogleUbicaMapProps {
  sightings: Sighting[];
  lostPets: LostRadarPet[];
  homeRadioPets?: Pet[];
  homeLocation?: HomeLocationData | null;
  onMapClick?: (lat: number, lng: number) => void;
  flyToCoords?: { lat: number; lng: number } | null;
  onUserLocationFound?: (lat: number, lng: number) => void;
  onAuthFailure: () => void;
}

type SelectedFeature =
  | { kind: 'home'; data: HomeLocationData }
  | { kind: 'home_radio_pet'; data: Pet }
  | { kind: 'lost_pet'; data: LostRadarPet }
  | { kind: 'sighting'; data: Sighting }
  | { kind: 'user'; data: { lat: number; lng: number; accuracy?: number } };

const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#111827' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#111827' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94A3B8' }] },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#E2E8F0' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#94A3B8' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#132A24' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#1E293B' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#0F172A' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#334155' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#0B172A' }],
  },
];

const LIGHT_MAP_STYLES = [
  {
    featureType: 'poi.business',
    elementType: 'labels',
    stylers: [{ visibility: 'simplified' }],
  },
];

function escapeAttr(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function createHtmlOverlay(
  gmaps: any,
  map: any,
  position: { lat: number; lng: number },
  html: string,
  anchor: { x: number; y: number },
  onClick?: () => void,
  zIndex = 2
) {
  class HtmlMarkerOverlay extends gmaps.OverlayView {
    private container: HTMLDivElement | null = null;

    onAdd() {
      const div = document.createElement('div');
      div.style.position = 'absolute';
      div.style.cursor = onClick ? 'pointer' : 'default';
      div.style.zIndex = String(zIndex);
      div.style.userSelect = 'none';
      div.innerHTML = html;

      if (onClick) {
        div.addEventListener('click', (e) => {
          e.stopPropagation();
          onClick();
        });
      }

      this.container = div;
      const panes = this.getPanes();
      panes?.overlayMouseTarget?.appendChild(div);
    }

    draw() {
      if (!this.container) return;
      const projection = this.getProjection();
      if (!projection) return;
      const latLng = new gmaps.LatLng(position.lat, position.lng);
      const point = projection.fromLatLngToDivPixel(latLng);
      if (point) {
        this.container.style.left = `${point.x - anchor.x}px`;
        this.container.style.top = `${point.y - anchor.y}px`;
      }
    }

    onRemove() {
      if (this.container?.parentNode) {
        this.container.parentNode.removeChild(this.container);
      }
      this.container = null;
    }
  }

  const overlay = new HtmlMarkerOverlay();
  overlay.setMap(map);
  return overlay;
}

export const GoogleUbicaMap: React.FC<GoogleUbicaMapProps> = ({
  sightings,
  lostPets,
  homeRadioPets = [],
  homeLocation,
  onMapClick,
  flyToCoords,
  onUserLocationFound,
  onAuthFailure,
}) => {
  const { mode } = useAppTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const gmapsRef = useRef<any>(null);
  const onMapClickRef = useRef(onMapClick);
  const onAuthFailureRef = useRef(onAuthFailure);

  onMapClickRef.current = onMapClick;
  onAuthFailureRef.current = onAuthFailure;

  const [mapReady, setMapReady] = useState(false);
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [userPos, setUserPos] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedFeature | null>(null);

  const centerLat = homeLocation?.lat || -33.4489;
  const centerLng = homeLocation?.lng || -70.6693;

  // Hook Google Maps global auth failure callback so bad keys/billing smoothly fall back to Leaflet
  useEffect(() => {
    const win = window as any;
    const prevAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      console.warn('⚠️ [GoogleUbicaMap] Google Maps auth failure detectado. Cambiando a respaldo OpenStreetMap.');
      onAuthFailureRef.current();
    };
    return () => {
      win.gm_authFailure = prevAuthFailure;
    };
  }, []);

  // Initialize Google Map once
  useEffect(() => {
    let cancelled = false;
    let clickListener: any = null;

    loadGoogleMapsSdk().then((gmaps) => {
      if (cancelled) return;
      if (!gmaps?.Map || !containerRef.current) {
        onAuthFailureRef.current();
        return;
      }

      gmapsRef.current = gmaps;
      const map = new gmaps.Map(containerRef.current, {
        center: { lat: centerLat, lng: centerLng },
        zoom: homeLocation ? 15 : 13,
        mapTypeId: mapType,
        styles: mode === 'dark' ? DARK_MAP_STYLES : LIGHT_MAP_STYLES,
        disableDefaultUI: true,
        zoomControl: true,
        zoomControlOptions: {
          position: gmaps.ControlPosition.LEFT_TOP,
        },
        gestureHandling: 'greedy',
        clickableIcons: false,
        maxZoom: 21,
      });

      clickListener = map.addListener('click', (event: any) => {
        setSelected(null);
        if (onMapClickRef.current && event?.latLng) {
          onMapClickRef.current(event.latLng.lat(), event.latLng.lng());
        }
      });

      mapRef.current = map;
      setMapReady(true);
    });

    return () => {
      cancelled = true;
      if (clickListener && typeof clickListener.remove === 'function') {
        clickListener.remove();
      }
      mapRef.current = null;
      gmapsRef.current = null;
    };
  }, []);

  // Sync map theme (light / dark) & mapType (roadmap / hybrid)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setMapTypeId(mapType);
    map.setOptions({
      styles: mapType === 'roadmap' ? (mode === 'dark' ? DARK_MAP_STYLES : LIGHT_MAP_STYLES) : [],
    });
  }, [mode, mapType, mapReady]);

  // Smooth fly to requested coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToCoords) return;
    map.panTo({ lat: flyToCoords.lat, lng: flyToCoords.lng });
    if (map.getZoom() < 15) {
      map.setZoom(16);
    }
  }, [flyToCoords, mapReady]);

  // Sync all overlays (home, green home radio, user GPS, lost pets, street sightings) with full cleanup
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = gmapsRef.current;
    if (!map || !gmaps || !mapReady) return;

    const cleanups: Array<() => void> = [];

    // 1. User Home Marker
    if (homeLocation) {
      const homeHtml = `
        <div style="
          background-color: ${homeLocation.hasActiveHomeRadio ? '#10B981' : '#2563EB'};
          width: 40px;
          height: 40px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 14px ${
            homeLocation.hasActiveHomeRadio ? 'rgba(16, 185, 129, 0.55)' : 'rgba(37, 99, 235, 0.45)'
          };
          border: 2px solid white;
        ">
          <div style="transform: rotate(45deg); font-size: 20px;">🏠</div>
        </div>
      `;
      const overlay = createHtmlOverlay(
        gmaps,
        map,
        { lat: homeLocation.lat, lng: homeLocation.lng },
        homeHtml,
        { x: 20, y: 40 },
        () => setSelected({ kind: 'home', data: homeLocation }),
        4
      );
      cleanups.push(() => overlay.setMap(null));
    }

    // 2. Active Green Home Radio (150 m)
    for (const pet of homeRadioPets) {
      const circle = new gmaps.Circle({
        map,
        center: { lat: pet.homeLatitude, lng: pet.homeLongitude },
        radius: 150,
        strokeColor: '#059669',
        strokeOpacity: 0.9,
        strokeWeight: 3,
        fillColor: '#10B981',
        fillOpacity: 0.24,
        clickable: false,
      });
      cleanups.push(() => circle.setMap(null));

      const petHtml = `
        <div style="position: relative; width: 52px; height: 52px; display: flex; align-items: center; justify-content: center;">
          <div style="
            position: absolute;
            width: 52px;
            height: 52px;
            border-radius: 50%;
            background-color: rgba(16, 185, 129, 0.35);
            animation: radarPulse 2.4s ease-out infinite;
          "></div>
          <img
            src="${escapeAttr(pet.photoUrl)}"
            alt="${escapeAttr(pet.name)}"
            style="
              width: 40px;
              height: 40px;
              border-radius: 50%;
              object-fit: cover;
              border: 3px solid #10B981;
              box-shadow: 0 3px 10px rgba(16, 185, 129, 0.55);
              background: #0F172A;
              position: relative;
              z-index: 2;
            "
          />
        </div>
      `;
      const overlay = createHtmlOverlay(
        gmaps,
        map,
        { lat: pet.homeLatitude, lng: pet.homeLongitude },
        petHtml,
        { x: 26, y: 26 },
        () => setSelected({ kind: 'home_radio_pet', data: pet }),
        6
      );
      cleanups.push(() => overlay.setMap(null));
    }

    // 3. Current User GPS Position + Accuracy Halo
    if (userPos) {
      if (userPos.accuracy && userPos.accuracy > 8 && userPos.accuracy < 2500) {
        const accCircle = new gmaps.Circle({
          map,
          center: { lat: userPos.lat, lng: userPos.lng },
          radius: userPos.accuracy,
          strokeColor: '#2563EB',
          strokeOpacity: 0.7,
          strokeWeight: 1.5,
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
          clickable: false,
        });
        cleanups.push(() => accCircle.setMap(null));
      }

      const gpsHtml = `
        <div style="position: relative; width: 28px; height: 28px;">
          <div style="
            position: absolute;
            width: 28px;
            height: 28px;
            border-radius: 50%;
            background-color: rgba(37, 99, 235, 0.35);
            animation: radarPulse 2s ease-out infinite;
          "></div>
          <div style="
            position: absolute;
            top: 5px;
            left: 5px;
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background-color: #2563EB;
            border: 3px solid white;
            box-shadow: 0 2px 8px rgba(0,0,0,0.45);
          "></div>
        </div>
      `;
      const overlay = createHtmlOverlay(
        gmaps,
        map,
        { lat: userPos.lat, lng: userPos.lng },
        gpsHtml,
        { x: 14, y: 14 },
        () => setSelected({ kind: 'user', data: userPos }),
        7
      );
      cleanups.push(() => overlay.setMap(null));
    }

    // 4. Lost Pets with Expanding Red Radar
    for (const pet of lostPets) {
      const circle = new gmaps.Circle({
        map,
        center: { lat: pet.centerLatitude, lng: pet.centerLongitude },
        radius: pet.radiusMeters,
        strokeColor: pet.isRedAlertActive ? '#DC2626' : '#EF4444',
        strokeOpacity: 0.85,
        strokeWeight: pet.isRedAlertActive ? 3.5 : 2,
        fillColor: pet.isRedAlertActive ? '#DC2626' : '#F97316',
        fillOpacity: pet.isRedAlertActive ? 0.22 : 0.13,
        clickable: false,
      });
      cleanups.push(() => circle.setMap(null));

      const borderStyle = pet.isRedAlertActive
        ? 'border: 3px solid #DC2626; box-shadow: 0 0 16px #DC2626;'
        : '';
      const lostHtml = `
        <div class="radar-wave-container" style="width: 60px; height: 60px;">
          <div class="radar-wave-circle"></div>
          <div class="radar-wave-circle radar-wave-circle-delay-1"></div>
          <div class="radar-wave-circle radar-wave-circle-delay-2"></div>
          <img class="pet-avatar-pin" src="${escapeAttr(pet.photoUrl)}" alt="${escapeAttr(pet.petName)}" style="${borderStyle}" />
        </div>
      `;
      const overlay = createHtmlOverlay(
        gmaps,
        map,
        { lat: pet.centerLatitude, lng: pet.centerLongitude },
        lostHtml,
        { x: 30, y: 30 },
        () => setSelected({ kind: 'lost_pet', data: pet }),
        8
      );
      cleanups.push(() => overlay.setMap(null));
    }

    // 5. Street Sightings
    for (const s of sightings) {
      const hasCollar = s.collarStatus === 'with_collar';
      const bgColor = hasCollar ? '#EF4444' : '#2563EB';
      const label = s.species === 'dog' ? '🐶' : s.species === 'cat' ? '🐱' : '🐾';
      const sightHtml = `
        <div style="
          background-color: ${bgColor};
          width: 38px;
          height: 38px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 10px rgba(0,0,0,0.3);
          border: 2px solid white;
        ">
          <div style="transform: rotate(45deg); font-size: 18px; position: relative;">
            ${label}
            ${hasCollar ? `<span style="position: absolute; top:-6px; right:-6px; font-size: 11px;">🔔</span>` : ''}
          </div>
        </div>
      `;
      const overlay = createHtmlOverlay(
        gmaps,
        map,
        { lat: s.latitude, lng: s.longitude },
        sightHtml,
        { x: 19, y: 38 },
        () => setSelected({ kind: 'sighting', data: s }),
        5
      );
      cleanups.push(() => overlay.setMap(null));
    }

    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [mapReady, homeLocation, homeRadioPets, userPos, lostPets, sightings]);

  const handleLocate = async () => {
    setLocating(true);
    let flewInitial = false;
    try {
      const coords = await getUserCoordinates({
        desiredAccuracyMeters: 22,
        onProgress: (partial) => {
          setUserPos({ lat: partial.lat, lng: partial.lng, accuracy: partial.accuracy });
          onUserLocationFound?.(partial.lat, partial.lng);
          if (!flewInitial && mapRef.current) {
            flewInitial = true;
            mapRef.current.panTo({ lat: partial.lat, lng: partial.lng });
            mapRef.current.setZoom(16);
          }
        },
      });
      setUserPos({ lat: coords.lat, lng: coords.lng, accuracy: coords.accuracy });
      onUserLocationFound?.(coords.lat, coords.lng);
      sendUserLocation(coords.lat, coords.lng);
      if (mapRef.current) {
        mapRef.current.panTo({ lat: coords.lat, lng: coords.lng });
        mapRef.current.setZoom(coords.precisionLevel === 'high' ? 17 : 16);
      }
    } catch (err: any) {
      setGpsError(err?.message || 'No pudimos acceder a tu ubicación GPS.');
    } finally {
      setLocating(false);
    }
  };

  return (
    <Box sx={{ position: 'relative', width: '100%', height: '100%' }}>
      {!mapReady && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            bgcolor: 'background.default',
          }}
        >
          <CircularProgress color="primary" />
          <Typography variant="body2" fontWeight={700} color="text.secondary">
            Cargando Google Maps...
          </Typography>
        </Box>
      )}

      <Box ref={containerRef} sx={{ width: '100%', height: '100%' }} />

      {/* Map Type Switcher: Roadmap / Satellite */}
      <Paper
        elevation={4}
        sx={{
          position: 'absolute',
          bottom: { xs: 85, sm: 28 },
          left: { xs: 16, sm: 24 },
          zIndex: 1000,
          borderRadius: 2.5,
          overflow: 'hidden',
        }}
      >
        <ToggleButtonGroup
          value={mapType}
          exclusive
          size="small"
          onChange={(_e, next) => {
            if (next) setMapType(next);
          }}
          aria-label="Tipo de mapa Google"
        >
          <ToggleButton
            value="roadmap"
            sx={{ minHeight: 44, px: 1.5, fontWeight: 700, textTransform: 'none', gap: 0.6 }}
          >
            <MapIcon fontSize="small" />
            Mapa
          </ToggleButton>
          <ToggleButton
            value="hybrid"
            sx={{ minHeight: 44, px: 1.5, fontWeight: 700, textTransform: 'none', gap: 0.6 }}
          >
            <SatelliteIcon fontSize="small" />
            Satélite
          </ToggleButton>
        </ToggleButtonGroup>
      </Paper>

      {/* Progressive GPS FAB */}
      <Box sx={{ position: 'absolute', bottom: { xs: 85, sm: 28 }, right: { xs: 16, sm: 28 }, zIndex: 1000 }}>
        <Tooltip title={locating ? 'Refinando señal satelital GPS...' : 'Centrar en mi ubicación GPS precisa'}>
          <Fab
            color="primary"
            onClick={handleLocate}
            size="medium"
            disabled={locating}
            aria-label="Centrar en mi ubicación GPS"
            sx={{
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.45)',
            }}
          >
            {locating ? <CircularProgress size={22} color="inherit" /> : <GpsIcon />}
          </Fab>
        </Tooltip>
      </Box>

      {/* Floating MUI Detail Card for Selected Marker */}
      {selected && (
        <Box
          sx={{
            position: 'absolute',
            bottom: { xs: 148, sm: 88 },
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1100,
            width: 'min(340px, calc(100vw - 24px))',
          }}
        >
          <Card elevation={8} sx={{ borderRadius: 3, overflow: 'hidden', position: 'relative' }}>
            <IconButton
              aria-label="Cerrar detalle"
              onClick={() => setSelected(null)}
              sx={{
                position: 'absolute',
                top: 6,
                right: 6,
                zIndex: 2,
                minWidth: 44,
                minHeight: 44,
                bgcolor: 'rgba(15, 23, 42, 0.68)',
                color: '#FFFFFF',
                '&:hover': { bgcolor: 'rgba(15, 23, 42, 0.88)' },
              }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>

            {selected.kind === 'home' && (
              <CardContent sx={{ p: 2, pr: 6 }}>
                <Typography variant="subtitle1" fontWeight="800" color="primary.main">
                  🏠 Tu Hogar
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                  📍 {selected.data.address}
                </Typography>
                {selected.data.hasActiveHomeRadio ? (
                  <Alert severity="success" sx={{ py: 0.5, borderRadius: 2 }}>
                    <Typography variant="caption" fontWeight="800" display="block">
                      Radio Hogar Verde Activo (150 m)
                    </Typography>
                    <Typography variant="caption" display="block">
                      {selected.data.activePetNames && selected.data.activePetNames.length > 0
                        ? `En el hogar: ${selected.data.activePetNames.join(', ')}.`
                        : 'Monitoreo perimetral activo.'}
                    </Typography>
                  </Alert>
                ) : (
                  <Alert severity="info" sx={{ py: 0.5, borderRadius: 2 }}>
                    <Typography variant="caption" display="block">
                      Con tu Placa QR descargada (o Plan Tutor Pro), activa el Radio Hogar Verde de 150 m.
                    </Typography>
                  </Alert>
                )}
              </CardContent>
            )}

            {selected.kind === 'home_radio_pet' && (
              <>
                <CardMedia
                  component="img"
                  height="140"
                  image={selected.data.photoUrl}
                  alt={selected.data.name}
                  sx={{ objectFit: 'contain', bgcolor: '#0F172A' }}
                />
                <CardContent sx={{ p: 1.5 }}>
                  <Chip
                    label="🟢 SIGUE EN EL HOGAR (150m)"
                    color="success"
                    size="small"
                    sx={{ fontWeight: 800, mb: 0.8, fontSize: '0.7rem' }}
                  />
                  <Typography variant="subtitle1" fontWeight="800">
                    {selected.data.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    📍 {selected.data.homeAddress}
                  </Typography>
                </CardContent>
              </>
            )}

            {selected.kind === 'lost_pet' && (
              <>
                <CardMedia
                  component="img"
                  height="145"
                  image={selected.data.photoUrl}
                  alt={selected.data.petName}
                  sx={{ objectFit: 'contain', bgcolor: '#0F172A' }}
                />
                <CardContent sx={{ p: 1.5 }}>
                  {selected.data.isRedAlertActive && (
                    <Chip
                      label="🔥 ALERTA ROJA 72H PRIORITARIA"
                      color="error"
                      size="small"
                      sx={{ fontWeight: 800, mb: 0.8, fontSize: '0.68rem' }}
                    />
                  )}
                  <Typography variant="h6" fontWeight="800" color="error.main">
                    ¡{selected.data.petName.toUpperCase()} PERDIDO!
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Radio estimado: <strong>{selected.data.formattedRadius}</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {selected.data.daysLost} días fuera • {selected.data.homeAddress}
                  </Typography>
                </CardContent>
              </>
            )}

            {selected.kind === 'sighting' && (
              <>
                <CardMedia
                  component="img"
                  height="140"
                  image={selected.data.photoUrl}
                  alt={selected.data.breed || 'Avistamiento'}
                  sx={{ objectFit: 'contain', bgcolor: '#0F172A' }}
                />
                <CardContent sx={{ p: 1.5 }}>
                  <Typography variant="subtitle1" fontWeight="700">
                    {selected.data.breed || 'Mascota avistada'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    📍 {selected.data.address}
                  </Typography>
                  {selected.data.contactPhone && (
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={<PhoneIcon />}
                      href={`tel:${selected.data.contactPhone}`}
                      sx={{ mt: 1, minHeight: 44, fontWeight: 700 }}
                    >
                      Llamar: {selected.data.contactPhone}
                    </Button>
                  )}
                </CardContent>
              </>
            )}

            {selected.kind === 'user' && (
              <CardContent sx={{ p: 2, pr: 6 }}>
                <Typography variant="subtitle2" fontWeight="800" color="primary">
                  📍 Tu Ubicación Actual
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  GPS activo ({selected.data.lat.toFixed(5)}, {selected.data.lng.toFixed(5)})
                </Typography>
                {selected.data.accuracy && (
                  <Typography variant="caption" fontWeight="700" color="primary.main" display="block">
                    Precisión: ±{Math.round(selected.data.accuracy)} m
                  </Typography>
                )}
              </CardContent>
            )}
          </Card>
        </Box>
      )}

      {gpsError && (
        <Snackbar
          open={Boolean(gpsError)}
          autoHideDuration={7000}
          onClose={() => setGpsError(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          sx={{ bottom: { xs: 90, sm: 40 } }}
        >
          <Alert severity="warning" onClose={() => setGpsError(null)} sx={{ borderRadius: 2 }}>
            {gpsError}
          </Alert>
        </Snackbar>
      )}
    </Box>
  );
};
