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
} from '@mui/material';
import {
  MyLocation as GpsIcon,
  Phone as PhoneIcon,
} from '@mui/icons-material';
import { Sighting, LostRadarPet } from '../../types';
import { getUserCoordinates } from '../../services/geoService';
import { sendUserLocation } from '../../services/socket';

export interface HomeLocationData {
  lat: number;
  lng: number;
  address: string;
  safeRadiusMeters?: number;
  isProtected?: boolean;
  protectedPets?: string[];
}

interface UbicaMapProps {
  sightings: Sighting[];
  lostPets: LostRadarPet[];
  homeLocation?: HomeLocationData | null;
  onMapClick?: (lat: number, lng: number) => void;
  flyToCoords?: { lat: number; lng: number } | null;
  onUserLocationFound?: (lat: number, lng: number) => void;
}

// Custom DivIcons
const createHomeIcon = (isProtected: boolean) => {
  return L.divIcon({
    className: 'home-pin',
    html: `
      <div style="
        background-color: ${isProtected ? '#0D9488' : '#2563EB'};
        width: 40px;
        height: 40px;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 14px rgba(13, 148, 136, 0.45);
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

const createLostPetRadarIcon = (photoUrl: string) => {
  return L.divIcon({
    className: 'radar-custom-marker',
    html: `
      <div class="radar-wave-container">
        <div class="radar-wave-circle"></div>
        <div class="radar-wave-circle radar-wave-circle-delay-1"></div>
        <div class="radar-wave-circle radar-wave-circle-delay-2"></div>
        <img class="pet-avatar-pin" src="${photoUrl}" alt="Lost Pet" />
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
  onLocate: (lat: number, lng: number) => void;
  onError: (msg: string) => void;
}) {
  const map = useMap();
  const [loading, setLoading] = useState(false);

  const handleLocate = async () => {
    setLoading(true);
    try {
      const coords = await getUserCoordinates();
      map.flyTo([coords.lat, coords.lng], 16, { duration: 1.5 });
      sendUserLocation(coords.lat, coords.lng);
      onLocate(coords.lat, coords.lng);
    } catch (err: any) {
      onError(err.message || 'No pudimos acceder a tu ubicación GPS.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ position: 'absolute', bottom: { xs: 85, sm: 28 }, right: { xs: 16, sm: 28 }, zIndex: 1000 }}>
      <Tooltip title="Centrar en mi ubicación GPS">
        <Fab
          color="primary"
          onClick={handleLocate}
          size="medium"
          disabled={loading}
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

export const UbicaMap: React.FC<UbicaMapProps> = ({
  sightings,
  lostPets,
  homeLocation,
  onMapClick,
  flyToCoords,
  onUserLocationFound,
}) => {
  const centerLat = homeLocation?.lat || -33.4489;
  const centerLng = homeLocation?.lng || -70.6693;

  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const handleLocationFound = (lat: number, lng: number) => {
    setUserPos({ lat, lng });
    onUserLocationFound?.(lat, lng);
  };

  return (
    <Box sx={{ position: 'relative', width: '100%', height: '100%' }}>
      {gpsError && (
        <Snackbar
          open={Boolean(gpsError)}
          autoHideDuration={6000}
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
        />

        <MapClickHandler onClick={onMapClick} />
        <MapFlyController flyToCoords={flyToCoords} />
        <LocateControl onLocate={handleLocationFound} onError={(msg) => setGpsError(msg)} />

        {/* 0. HOME LOCATION & SAFE GEOFENCE PERIMETER */}
        {homeLocation && (
          <React.Fragment>
            {homeLocation.isProtected && (
              <Circle
                center={[homeLocation.lat, homeLocation.lng]}
                radius={homeLocation.safeRadiusMeters || 150}
                pathOptions={{
                  color: '#0D9488',
                  fillColor: '#10B981',
                  fillOpacity: 0.16,
                  weight: 2.5,
                  dashArray: '5, 5',
                }}
              />
            )}
            <Marker
              position={[homeLocation.lat, homeLocation.lng]}
              icon={createHomeIcon(Boolean(homeLocation.isProtected))}
            >
              <Popup>
                <Box p={1} sx={{ minWidth: 220 }}>
                  <Typography variant="subtitle1" fontWeight="800" color="primary.main">
                    🏠 Tu Hogar
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                    📍 {homeLocation.address}
                  </Typography>
                  {homeLocation.isProtected ? (
                    <Box
                      p={1}
                      borderRadius={1.5}
                      bgcolor="rgba(16, 185, 129, 0.1)"
                      border="1px solid #10B981"
                    >
                      <Typography variant="caption" fontWeight="800" color="success.main" display="block">
                        🛡️ Perímetro Seguro Activo (150 m)
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {homeLocation.protectedPets && homeLocation.protectedPets.length > 0
                          ? `Protegiendo a: ${homeLocation.protectedPets.join(', ')}`
                          : 'Placa QR y collar vinculados con alerta de fuga perimetral.'}
                      </Typography>
                    </Box>
                  ) : (
                    <Box
                      p={1}
                      borderRadius={1.5}
                      bgcolor="rgba(245, 158, 11, 0.1)"
                      border="1px dashed #F59E0B"
                    >
                      <Typography variant="caption" fontWeight="700" color="warning.dark" display="block">
                        🔒 Perímetro Seguro No Activado
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        Adquiere una Placa Oficial ($4.500 CLP) o activa el Plan Pro para visualizar el radio seguro de 150m y recibir alertas de escape si tu mascota sale de la zona.
                      </Typography>
                    </Box>
                  )}
                </Box>
              </Popup>
            </Marker>
          </React.Fragment>
        )}

        {/* CURRENT USER GPS POSITION MARKER */}
        {userPos && (
          <Marker position={[userPos.lat, userPos.lng]} icon={createUserLocationIcon()}>
            <Popup>
              <Box p={0.5}>
                <Typography variant="subtitle2" fontWeight="800" color="primary">
                  📍 Tu Ubicación Actual
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  GPS activo ({userPos.lat.toFixed(4)}, {userPos.lng.toFixed(4)})
                </Typography>
              </Box>
            </Popup>
          </Marker>
        )}

        {/* 1. LOST PETS WITH EXPANDING RADAR */}
        {lostPets.map((pet) => (
          <React.Fragment key={pet.petId}>
            <Circle
              center={[pet.centerLatitude, pet.centerLongitude]}
              radius={pet.radiusMeters}
              pathOptions={{
                color: '#EF4444',
                fillColor: '#F97316',
                fillOpacity: 0.12,
                weight: 2,
                dashArray: '6, 6',
              }}
            />
            <Marker
              position={[pet.centerLatitude, pet.centerLongitude]}
              icon={createLostPetRadarIcon(pet.photoUrl)}
            >
              <Popup>
                <Card sx={{ maxWidth: 280, boxShadow: 'none' }}>
                  <CardMedia component="img" height="130" image={pet.photoUrl} alt={pet.petName} />
                  <CardContent sx={{ p: 1.5 }}>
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
                <CardMedia component="img" height="120" image={s.photoUrl} alt="Sighting" />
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
                      sx={{ mt: 1 }}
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
