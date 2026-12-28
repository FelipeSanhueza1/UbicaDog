import React, { useState, useEffect } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  useMapEvents,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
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
} from '@mui/material';
import {
  MyLocation as GpsIcon,
  Phone as PhoneIcon,
} from '@mui/icons-material';
import { Sighting, LostRadarPet, Pet } from '../../types';
import { getUserCoordinates, isGoogleMapsConfigured } from '../../services/geoService';
import { sendUserLocation } from '../../services/socket';
import { GoogleUbicaMap } from './GoogleUbicaMap';

export interface HomeLocationData {
  lat: number;
  lng: number;
  address: string;
  safeRadiusMeters?: number;
  hasActiveHomeRadio?: boolean;
  activePetNames?: string[];
}

interface UbicaMapProps {
  sightings: Sighting[];
  lostPets: LostRadarPet[];
  homeRadioPets?: Pet[];
  homeLocation?: HomeLocationData | null;
  onMapClick?: (lat: number, lng: number) => void;
  flyToCoords?: { lat: number; lng: number } | null;
  onUserLocationFound?: (lat: number, lng: number) => void;
}

// Custom DivIcons
const createHomeIcon = (hasActiveHomeRadio: boolean) => {
  return L.divIcon({
    className: 'home-pin',
    html: `
      <div style="
        background-color: ${hasActiveHomeRadio ? '#10B981' : '#2563EB'};
        width: 40px;
        height: 40px;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 14px ${hasActiveHomeRadio ? 'rgba(16, 185, 129, 0.55)' : 'rgba(37, 99, 235, 0.45)'};
        border: 2px solid white;
      ">
        <div style="transform: rotate(45deg); font-size: 20px;">
          🏠
        </div>
      </div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 40],
  });
};

const createHomeSafePetIcon = (photoUrl: string) => {
  return L.divIcon({
    className: 'home-safe-pet-marker',
    html: `
      <div style="
        position: relative;
        width: 52px;
        height: 52px;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <div style="
          position: absolute;
          width: 52px;
          height: 52px;
          border-radius: 50%;
          background-color: rgba(16, 185, 129, 0.35);
          animation: radarPulse 2.4s ease-out infinite;
        "></div>
        <img
          src="${photoUrl}"
          alt="Safe Pet"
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
    `,
    iconSize: [52, 52],
    iconAnchor: [26, 26],
  });
};

const createLostPetRadarIcon = (photoUrl: string, isRedAlertActive?: boolean) => {
  const borderStyle = isRedAlertActive ? 'border: 3px solid #DC2626; box-shadow: 0 0 16px #DC2626;' : '';
  return L.divIcon({
    className: 'radar-custom-marker',
    html: `
      <div class="radar-wave-container">
        <div class="radar-wave-circle"></div>
        <div class="radar-wave-circle radar-wave-circle-delay-1"></div>
        <div class="radar-wave-circle radar-wave-circle-delay-2"></div>
        <img class="pet-avatar-pin" src="${photoUrl}" alt="Lost Pet" style="${borderStyle}" />
      </div>
    `,
    iconSize: [60, 60],
    iconAnchor: [30, 30],
  });
};

const createSightingIcon = (species: string, hasCollar: boolean) => {
  const bgColor = hasCollar ? '#EF4444' : '#2563EB';
  const label = species === 'dog' ? '🐶' : species === 'cat' ? '🐱' : '🐾';

  return L.divIcon({
    className: 'sighting-pin',
    html: `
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
    `,
    iconSize: [38, 38],
    iconAnchor: [19, 38],
  });
};

const createUserLocationIcon = () => {
  return L.divIcon({
    className: 'user-location-marker',
    html: `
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
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
};

function MapClickHandler({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      if (onClick) {
        onClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

function MapFlyController({ flyToCoords }: { flyToCoords?: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (flyToCoords) {
      map.flyTo([flyToCoords.lat, flyToCoords.lng], 15, { duration: 1.4 });
    }
  }, [flyToCoords, map]);
  return null;
}

function LocateControl({
  onLocate,
  onError,
}: {
  onLocate: (lat: number, lng: number, accuracy?: number) => void;
  onError: (msg: string) => void;
}) {
  const map = useMap();
  const [loading, setLoading] = useState(false);

  const handleLocate = async () => {
    setLoading(true);
    let flewInitial = false;
    try {
      const coords = await getUserCoordinates({
        desiredAccuracyMeters: 22,
        onProgress: (partial) => {
          onLocate(partial.lat, partial.lng, partial.accuracy);
          if (!flewInitial) {
            flewInitial = true;
            map.flyTo([partial.lat, partial.lng], 16, { duration: 1.2 });
          }
        },
      });
      map.flyTo([coords.lat, coords.lng], coords.precisionLevel === 'high' ? 17 : 16, {
        duration: 1.1,
      });
      sendUserLocation(coords.lat, coords.lng);
      onLocate(coords.lat, coords.lng, coords.accuracy);
    } catch (err: any) {
      onError(err.message || 'No pudimos acceder a tu ubicación GPS.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ position: 'absolute', bottom: { xs: 85, sm: 28 }, right: { xs: 16, sm: 28 }, zIndex: 1000 }}>
      <Tooltip title={loading ? 'Refinando señal satelital GPS...' : 'Centrar en mi ubicación GPS precisa'}>
        <Fab
          color="primary"
          onClick={handleLocate}
          size="medium"
          disabled={loading}
          aria-label="Centrar en mi ubicación GPS"
          sx={{
            boxShadow: '0 4px 14px rgba(37, 99, 235, 0.45)',
          }}
        >
          <GpsIcon />
        </Fab>
      </Tooltip>
    </Box>
  );
}

export function resolveMapEngine(params: {
  googleApiKeyConfigured: boolean;
  googleAuthFailed: boolean;
}): 'google' | 'leaflet' {
  if (params.googleApiKeyConfigured && !params.googleAuthFailed) {
    return 'google';
  }
  return 'leaflet';
}

export const UbicaMap: React.FC<UbicaMapProps> = ({
  sightings,
  lostPets,
  homeRadioPets = [],
  homeLocation,
  onMapClick,
  flyToCoords,
  onUserLocationFound,
}) => {
  const centerLat = homeLocation?.lat || -33.4489;
  const centerLng = homeLocation?.lng || -70.6693;

  const [userPos, setUserPos] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  const activeEngine = resolveMapEngine({
    googleApiKeyConfigured: isGoogleMapsConfigured(),
    googleAuthFailed,
  });

  if (activeEngine === 'google') {
    return (
      <GoogleUbicaMap
        sightings={sightings}
        lostPets={lostPets}
        homeRadioPets={homeRadioPets}
        homeLocation={homeLocation}
        onMapClick={onMapClick}
        flyToCoords={flyToCoords}
        onUserLocationFound={onUserLocationFound}
        onAuthFailure={() => setGoogleAuthFailed(true)}
      />
    );
  }

  const handleLocationFound = (lat: number, lng: number, accuracy?: number) => {
    setUserPos({ lat, lng, accuracy });
    onUserLocationFound?.(lat, lng);
  };

  return (
    <Box sx={{ position: 'relative', width: '100%', height: '100%' }}>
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

      <MapContainer
        center={[centerLat, centerLng]}
        zoom={homeLocation ? 15 : 13}
        scrollWheelZoom={true}
        style={{ width: '100%', height: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <MapClickHandler onClick={onMapClick} />
        <MapFlyController flyToCoords={flyToCoords} />
        <LocateControl onLocate={handleLocationFound} onError={(msg) => setGpsError(msg)} />

        {/* 0. USER HOME MARKER */}
        {homeLocation && (
          <Marker
            position={[homeLocation.lat, homeLocation.lng]}
            icon={createHomeIcon(Boolean(homeLocation.hasActiveHomeRadio))}
          >
            <Popup>
              <Box p={1} sx={{ minWidth: 220 }}>
                <Typography variant="subtitle1" fontWeight="800" color="primary.main">
                  🏠 Tu Hogar
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                  📍 {homeLocation.address}
                </Typography>
                {homeLocation.hasActiveHomeRadio ? (
                  <Box
                    p={1}
                    borderRadius={1.5}
                    bgcolor="rgba(16, 185, 129, 0.12)"
                    border="1px solid #10B981"
                  >
                    <Typography variant="caption" fontWeight="800" color="success.main" display="block">
                      🟢 Radio Hogar Verde Activo (150 m)
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {homeLocation.activePetNames && homeLocation.activePetNames.length > 0
                        ? `En el hogar: ${homeLocation.activePetNames.join(', ')}. Si abandonan esta zona, pasarán automáticamente a Mascota Perdida y este radar verde se apagará.`
                        : 'Monitoreo perimetral activo.'}
                    </Typography>
                  </Box>
                ) : (
                  <Box
                    p={1}
                    borderRadius={1.5}
                    bgcolor="rgba(37, 99, 235, 0.08)"
                    border="1px dashed #2563EB"
                  >
                    <Typography variant="caption" fontWeight="700" color="primary.main" display="block">
                      ⚪ Radio Hogar Apagado
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      Con tu Placa QR descargada (o Plan Tutor Pro), usa el botón "Activar radio hogar" para encender el perímetro verde de 150m.
                    </Typography>
                  </Box>
                )}
              </Box>
            </Popup>
          </Marker>
        )}

        {/* 0.5. ACTIVE GREEN HOME PRESENCE RADAR (150m) — Turns OFF automatically if pet escapes */}
        {homeRadioPets.map((pet) => (
          <React.Fragment key={`home-radio-${pet.id}`}>
            <Circle
              center={[pet.homeLatitude, pet.homeLongitude]}
              radius={150}
              pathOptions={{
                color: '#059669',
                fillColor: '#10B981',
                fillOpacity: 0.24,
                weight: 3,
              }}
            />
            <Marker
              position={[pet.homeLatitude, pet.homeLongitude]}
              icon={createHomeSafePetIcon(pet.photoUrl)}
            >
              <Popup>
                <Card sx={{ maxWidth: 260, boxShadow: 'none' }}>
                  <CardMedia
                    component="img"
                    height="140"
                    image={pet.photoUrl}
                    alt={pet.name}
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
                      {pet.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      📍 {pet.homeAddress}
                    </Typography>
                    <Typography variant="caption" color="success.main" fontWeight="700" display="block" mt={0.5}>
                      Placa QR vinculada: si sale de esta zona verde pasará automáticamente a Mascota Perdida.
                    </Typography>
                  </CardContent>
                </Card>
              </Popup>
            </Marker>
          </React.Fragment>
        ))}

        {/* CURRENT USER GPS POSITION MARKER + ACCURACY HALO */}
        {userPos && (
          <React.Fragment>
            {userPos.accuracy && userPos.accuracy > 8 && userPos.accuracy < 2500 && (
              <Circle
                center={[userPos.lat, userPos.lng]}
                radius={userPos.accuracy}
                pathOptions={{
                  color: '#2563EB',
                  fillColor: '#3B82F6',
                  fillOpacity: 0.12,
                  weight: 1.5,
                  dashArray: '4, 4',
                }}
              />
            )}
            <Marker position={[userPos.lat, userPos.lng]} icon={createUserLocationIcon()}>
              <Popup>
                <Box p={0.5}>
                  <Typography variant="subtitle2" fontWeight="800" color="primary">
                    📍 Tu Ubicación Actual
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    GPS activo ({userPos.lat.toFixed(5)}, {userPos.lng.toFixed(5)})
                  </Typography>
                  {userPos.accuracy && (
                    <Typography variant="caption" fontWeight="700" color="primary.main" display="block">
                      Precisión: ±{Math.round(userPos.accuracy)} m
                    </Typography>
                  )}
                </Box>
              </Popup>
            </Marker>
          </React.Fragment>
        )}

        {/* 1. LOST PETS WITH EXPANDING RED RADAR */}
        {lostPets.map((pet) => (
          <React.Fragment key={pet.petId}>
            <Circle
              center={[pet.centerLatitude, pet.centerLongitude]}
              radius={pet.radiusMeters}
              pathOptions={{
                color: pet.isRedAlertActive ? '#DC2626' : '#EF4444',
                fillColor: pet.isRedAlertActive ? '#DC2626' : '#F97316',
                fillOpacity: pet.isRedAlertActive ? 0.22 : 0.13,
                weight: pet.isRedAlertActive ? 3.5 : 2,
                dashArray: pet.isRedAlertActive ? undefined : '6, 6',
              }}
            />
            <Marker
              position={[pet.centerLatitude, pet.centerLongitude]}
              icon={createLostPetRadarIcon(pet.photoUrl, pet.isRedAlertActive)}
            >
              <Popup>
                <Card sx={{ maxWidth: 280, boxShadow: 'none' }}>
                  <CardMedia
                    component="img"
                    height="145"
                    image={pet.photoUrl}
                    alt={pet.petName}
                    sx={{ objectFit: 'contain', bgcolor: '#0F172A' }}
                  />
                  <CardContent sx={{ p: 1.5 }}>
                    {pet.isRedAlertActive && (
                      <Chip
                        label="🔥 ALERTA ROJA 72H PRIORITARIA"
                        color="error"
                        size="small"
                        sx={{ fontWeight: 800, mb: 0.8, fontSize: '0.68rem' }}
                      />
                    )}
                    <Typography variant="h6" fontWeight="800" color="error.main">
                      ¡{pet.petName.toUpperCase()} PERDIDO!
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Radio estimado: <strong>{pet.formattedRadius}</strong>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {pet.daysLost} días fuera • {pet.homeAddress}
                    </Typography>
                  </CardContent>
                </Card>
              </Popup>
            </Marker>
          </React.Fragment>
        ))}

        {/* 2. STREET SIGHTINGS */}
        {sightings.map((s) => (
          <Marker
            key={s.id}
            position={[s.latitude, s.longitude]}
            icon={createSightingIcon(s.species, s.collarStatus === 'with_collar')}
          >
            <Popup>
              <Card sx={{ maxWidth: 280, boxShadow: 'none' }}>
                <CardMedia
                  component="img"
                  height="140"
                  image={s.photoUrl}
                  alt="Sighting"
                  sx={{ objectFit: 'contain', bgcolor: '#0F172A' }}
                />
                <CardContent sx={{ p: 1.5 }}>
                  <Typography variant="subtitle1" fontWeight="700">
                    {s.breed}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    📍 {s.address}
                  </Typography>
                  {s.contactPhone && (
                    <Button
                      fullWidth
                      variant="outlined"
                      size="small"
                      startIcon={<PhoneIcon />}
                      href={`tel:${s.contactPhone}`}
                      sx={{ mt: 1, minHeight: 40 }}
                    >
                      Llamar: {s.contactPhone}
                    </Button>
                  )}
                </CardContent>
              </Card>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </Box>
  );
};
