import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as Location from 'expo-location';
import { api } from '../services/api';

const DEFAULT_COORDS = { latitude: -33.4489, longitude: -70.6693 };

export const QuickReportScreen = ({ navigation }: any) => {
  const [species, setSpecies] = useState<'dog' | 'cat' | 'other'>('dog');
  const [collarStatus, setCollarStatus] = useState<'with_collar' | 'no_collar' | 'unknown'>('unknown');
  const [breed, setBreed] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('Obteniendo ubicación GPS...');
  const [locating, setLocating] = useState(false);
  const [notes, setNotes] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const captureGps = useCallback(async () => {
    setLocating(true);
    setGpsStatus('Refinando señal GPS satelital...');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsStatus('Permiso de ubicación denegado. Ingresa la calle manualmente.');
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const nextCoords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
      setCoords(nextCoords);

      const accuracy = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
      setGpsStatus(accuracy ? `GPS preciso (±${accuracy} m)` : 'Ubicación GPS fijada');

      try {
        const reversed = await Location.reverseGeocodeAsync(nextCoords);
        if (reversed && reversed[0]) {
          const item = reversed[0];
          const parts = [
            [item.street, item.streetNumber].filter(Boolean).join(' ').trim(),
            item.district || item.subregion || item.city,
          ].filter(Boolean);
          if (parts.length > 0) {
            setAddress(parts.join(', '));
          }
        }
      } catch {
        // Keep manual address input editable if reverse geocoding fails
      }
    } catch {
      setGpsStatus('No se pudo fijar GPS. Verifica que esté activado o escribe la dirección.');
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    void captureGps();
  }, [captureGps]);

  const handleSubmit = async () => {
    if (!address.trim() && !coords) {
      Alert.alert(
        'Ubicación requerida',
        'Usa tu GPS o escribe la calle y comuna donde viste a la mascota.'
      );
      return;
    }

    setLoading(true);
    try {
      const targetCoords = coords || DEFAULT_COORDS;
      await api.post('/sightings', {
        species,
        collarStatus,
        condition: 'wandering',
        breed: breed.trim() || (species === 'dog' ? 'Perro callejero' : species === 'cat' ? 'Gato callejero' : 'Mascota avistada'),
        photoUrl:
          'https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=600&q=80',
        latitude: targetCoords.latitude,
        longitude: targetCoords.longitude,
        address: address.trim() || `${targetCoords.latitude.toFixed(5)}, ${targetCoords.longitude.toFixed(5)}`,
        seenAt: new Date().toISOString(),
        notes: notes.trim(),
        contactPhone: phone.trim(),
      });

      Alert.alert(
        '¡Publicado!',
        'El avistamiento fue difundido en el mapa y avisado a los vecinos cercanos.'
      );
      navigation.goBack();
    } catch (err: any) {
      // Preserve form state so user can retry without retyping
      const msg =
        err?.response?.data?.error ||
        'No se pudo publicar el avistamiento. Revisa tu conexión e inténtalo de nuevo.';
      Alert.alert('Error al publicar', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
      <Text style={styles.title}>🚨 Reportar Mascota en la Calle</Text>
      <Text style={styles.subtitle}>Rápido y sencillo: reporta en segundos con GPS real</Text>

      {/* GPS Capture Banner */}
      <View style={styles.gpsBox}>
        <Text style={styles.gpsText}>📍 {gpsStatus}</Text>
        <TouchableOpacity
          style={styles.gpsBtn}
          onPress={() => void captureGps()}
          disabled={locating}
        >
          {locating ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.gpsBtnText}>Usar mi GPS preciso</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Species */}
      <Text style={styles.label}>1. Especie</Text>
      <View style={styles.row}>
        {(['dog', 'cat', 'other'] as const).map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.chip, species === s && styles.chipActive]}
            onPress={() => setSpecies(s)}
          >
            <Text style={[styles.chipText, species === s && styles.chipTextActive]}>
              {s === 'dog' ? '🐶 Perro' : s === 'cat' ? '🐱 Gato' : '🐾 Otro'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Collar */}
      <Text style={styles.label}>2. ¿Tiene collar visible?</Text>
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.chip, collarStatus === 'with_collar' && styles.chipAlert]}
          onPress={() => setCollarStatus('with_collar')}
        >
          <Text style={[styles.chipText, collarStatus === 'with_collar' && styles.chipTextActive]}>
            🔔 Con Collar
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, collarStatus === 'no_collar' && styles.chipActive]}
          onPress={() => setCollarStatus('no_collar')}
        >
          <Text style={[styles.chipText, collarStatus === 'no_collar' && styles.chipTextActive]}>
            🚫 Sin Collar
          </Text>
        </TouchableOpacity>
      </View>

      {/* Address */}
      <Text style={styles.label}>3. Lugar donde se vio</Text>
      <TextInput
        style={styles.input}
        value={address}
        onChangeText={setAddress}
        placeholder="Calle, número y comuna"
      />

      {/* Breed */}
      <Text style={styles.label}>4. Raza o color aproximado</Text>
      <TextInput
        style={styles.input}
        value={breed}
        onChangeText={setBreed}
        placeholder="Ej. Mestizo café mediano"
      />

      {/* Phone */}
      <Text style={styles.label}>5. Teléfono de contacto (opcional)</Text>
      <TextInput
        style={styles.input}
        value={phone}
        onChangeText={setPhone}
        placeholder="+56 9 1234 5678"
        keyboardType="phone-pad"
      />

      {/* Notes */}
      <Text style={styles.label}>6. Notas adicionales</Text>
      <TextInput
        style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]}
        value={notes}
        onChangeText={setNotes}
        placeholder="Ej. Asustado, se refugió bajo un auto..."
        multiline
      />

      <TouchableOpacity
        style={[styles.submitBtn, loading && { opacity: 0.7 }]}
        onPress={() => void handleSubmit()}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.submitBtnText}>Emitir Alerta en el Mapa</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  title: { fontSize: 22, fontWeight: '800', color: '#0F172A', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#64748B', marginBottom: 14 },
  gpsBox: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  gpsText: { fontSize: 13, fontWeight: '700', color: '#1E3A8A' },
  gpsBtn: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  gpsBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  label: { fontSize: 14, fontWeight: '700', color: '#334155', marginBottom: 8, marginTop: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#2563EB' },
  chipAlert: { backgroundColor: '#EF4444' },
  chipText: { fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  input: {
    minHeight: 46,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    color: '#0F172A',
  },
  submitBtn: {
    minHeight: 48,
    backgroundColor: '#F97316',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    marginBottom: 40,
  },
  submitBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
});
