import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from 'react-native';
import MapView, { Marker, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import { io } from 'socket.io-client';
import { api, SOCKET_BASE_URL } from '../services/api';

const DEFAULT_REGION = {
  latitude: -33.4489,
  longitude: -70.6693,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

export const MapScreen = ({ navigation }: any) => {
  const mapRef = useRef<MapView | null>(null);
  const [sightings, setSightings] = useState<any[]>([]);
  const [lostPets, setLostPets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapType, setMapType] = useState<'standard' | 'hybrid'>('standard');
  const [locating, setLocating] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [sightingsRes, radarRes] = await Promise.all([
        api.get('/sightings'),
        api.get('/pets/radar-active'),
      ]);
      setSightings(sightingsRes.data.sightings || []);
      setLostPets(radarRes.data.radarPets || []);
    } catch (e) {
      console.log('Error fetching map data:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const centerOnUserGps = useCallback(async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      mapRef.current?.animateToRegion(
        {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        },
        700
      );
    } catch (err) {
      console.log('GPS error on MapScreen:', err);
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
    void centerOnUserGps();

    const socket = io(SOCKET_BASE_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    const handleSightingNew = (incoming: any) => {
      if (!incoming?.id) return;
      setSightings((prev) => [incoming, ...prev.filter((s) => s.id !== incoming.id)]);
    };

    const handleRadarWave = (payload: any) => {
      if ((payload?.type === 'sighting' || payload?.type === 'perimeter_escape') && payload.data) {
        setSightings((prev) => [
          payload.data,
          ...prev.filter((s) => s.id !== payload.data.id),
        ]);
      }
      if (payload?.type === 'lost_pet' || payload?.type === 'perimeter_escape') {
        void fetchData();
      }
    };

    socket.on('sighting:new', handleSightingNew);
    socket.on('radar:wave', handleRadarWave);

    return () => {
      socket.off('sighting:new', handleSightingNew);
      socket.off('radar:wave', handleRadarWave);
      socket.disconnect();
    };
  }, [fetchData, centerOnUserGps]);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        mapType={mapType}
        style={styles.map}
        showsUserLocation
        showsMyLocationButton={false}
        initialRegion={DEFAULT_REGION}
      >
        {/* LOST PETS WITH EXPANDING RADAR CIRCLES */}
        {lostPets.map((pet) => (
          <React.Fragment key={pet.petId}>
            <Circle
              center={{ latitude: pet.centerLatitude, longitude: pet.centerLongitude }}
              radius={pet.radiusMeters}
              fillColor={
                pet.isRedAlertActive ? 'rgba(220, 38, 38, 0.25)' : 'rgba(249, 115, 22, 0.2)'
              }
              strokeColor={pet.isRedAlertActive ? '#DC2626' : '#EF4444'}
              strokeWidth={pet.isRedAlertActive ? 3 : 2}
            />
            <Circle
              center={{ latitude: pet.centerLatitude, longitude: pet.centerLongitude }}
              radius={Math.round(pet.radiusMeters * 0.4)}
              fillColor="rgba(239, 68, 68, 0.3)"
              strokeColor="#EA580C"
              strokeWidth={1}
            />
            <Marker
              coordinate={{ latitude: pet.centerLatitude, longitude: pet.centerLongitude }}
              title={`¡${pet.petName} PERDIDO!`}
              description={`Radio: ${pet.formattedRadius} • ${pet.daysLost} días`}
            >
              <View style={styles.lostMarkerOuter}>
                <Image source={{ uri: pet.photoUrl }} style={styles.lostMarkerAvatar} />
              </View>
            </Marker>
          </React.Fragment>
        ))}

        {/* STREET SIGHTINGS MARKERS */}
        {sightings.map((s) => (
          <Marker
            key={s.id}
            coordinate={{ latitude: s.latitude, longitude: s.longitude }}
            title={s.breed || 'Mascota avistada'}
            description={`${s.collarStatus === 'with_collar' ? '🔔 Con Collar' : 'Sin collar'} • ${s.address || ''}`}
          >
            <View
              style={[
                styles.sightingMarker,
                { backgroundColor: s.collarStatus === 'with_collar' ? '#EF4444' : '#2563EB' },
              ]}
            >
              <Text style={{ fontSize: 16 }}>
                {s.species === 'dog' ? '🐶' : s.species === 'cat' ? '🐱' : '🐾'}
              </Text>
            </View>
          </Marker>
        ))}
      </MapView>

      {loading && (
        <View style={styles.loadingPill}>
          <ActivityIndicator size="small" color="#2563EB" />
          <Text style={styles.loadingText}>Cargando radar...</Text>
        </View>
      )}

      {/* Map Controls: Map/Satellite toggle + Refresh + GPS */}
      <View style={styles.topRightControls}>
        <TouchableOpacity
          style={styles.controlBtn}
          onPress={() => setMapType((prev) => (prev === 'standard' ? 'hybrid' : 'standard'))}
          accessibilityLabel="Cambiar tipo de mapa"
        >
          <Text style={styles.controlBtnText}>{mapType === 'standard' ? '🛰️ Satélite' : '🗺️ Mapa'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.controlBtn}
          onPress={() => void fetchData()}
          accessibilityLabel="Actualizar radar"
        >
          <Text style={styles.controlBtnText}>🔄</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.gpsBtn}
        onPress={() => void centerOnUserGps()}
        disabled={locating}
        accessibilityLabel="Centrar en mi ubicación GPS"
      >
        {locating ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Text style={{ fontSize: 20 }}>🎯</Text>
        )}
      </TouchableOpacity>

      {/* Floating Street Sighting Button */}
      <TouchableOpacity
        style={styles.floatingButton}
        onPress={() => navigation.navigate('QuickReport')}
        activeOpacity={0.85}
      >
        <Text style={styles.floatingButtonText}>🚨 Reportar Callejero</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  loadingPill: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    elevation: 4,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  topRightControls: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    gap: 8,
  },
  controlBtn: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  controlBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  gpsBtn: {
    position: 'absolute',
    right: 16,
    bottom: 92,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
  },
  lostMarkerOuter: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    elevation: 6,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
  },
  lostMarkerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  sightingMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    elevation: 4,
  },
  floatingButton: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    minHeight: 48,
    backgroundColor: '#F97316',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 30,
    elevation: 8,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  floatingButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
});
