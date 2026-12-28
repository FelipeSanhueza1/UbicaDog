import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Modal,
  Linking,
} from 'react-native';
import {
  api,
  WEB_BASE_URL,
  MobileUser,
  getStoredUser,
  setStoredSession,
  clearStoredSession,
} from '../services/api';

export const MyPetsScreen = () => {
  const [user, setUser] = useState<MobileUser | null>(() => getStoredUser());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [pets, setPets] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionPetId, setActionPetId] = useState<string | null>(null);

  // Account deletion modal (required by Apple App Store 5.1.1(v) & Google Play)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchMyPets = useCallback(async () => {
    if (!getStoredUser()) return;
    setLoading(true);
    try {
      const res = await api.get('/pets/my-pets');
      setPets(res.data?.pets || []);
    } catch (err: any) {
      if (err?.response?.status === 401) {
        clearStoredSession();
        setUser(null);
      } else {
        Alert.alert('Error', err?.response?.data?.error || 'No se pudieron cargar tus mascotas.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void fetchMyPets();
    }
  }, [user, fetchMyPets]);

  const handleAuthSubmit = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Campos requeridos', 'Ingresa tu correo y contraseña.');
      return;
    }
    if (authMode === 'register' && !name.trim()) {
      Alert.alert('Nombre requerido', 'Ingresa tu nombre completo.');
      return;
    }

    setAuthLoading(true);
    try {
      const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        authMode === 'login'
          ? { email: email.trim(), password }
          : { name: name.trim(), email: email.trim(), password };
      const res = await api.post(endpoint, payload);
      if (res.data?.token && res.data?.user) {
        setStoredSession(res.data.token, res.data.user);
        setUser(res.data.user);
        setPassword('');
      }
    } catch (err: any) {
      Alert.alert(
        'No se pudo ingresar',
        err?.response?.data?.error || 'Verifica tus datos y conexión a internet.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    clearStoredSession();
    setUser(null);
    setPets([]);
  };

  const handleToggleLost = (pet: any) => {
    const nextLabel = pet.isLost ? 'marcar como encontrada' : 'activar Alerta de Mascota Perdida';
    Alert.alert(
      'Estado de Búsqueda',
      `¿Deseas ${nextLabel} para ${pet.name}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          onPress: async () => {
            setActionPetId(pet.id);
            try {
              await api.patch(`/pets/${pet.id}/toggle-lost`);
              await fetchMyPets();
            } catch (err: any) {
              Alert.alert('Error', err?.response?.data?.error || 'No se pudo actualizar el estado.');
            } finally {
              setActionPetId(null);
            }
          },
        },
      ]
    );
  };

  const handleToggleHomeRadio = async (pet: any) => {
    setActionPetId(pet.id);
    try {
      await api.patch(`/pets/${pet.id}/toggle-home-radio`);
      await fetchMyPets();
    } catch (err: any) {
      Alert.alert(
        'Radio Hogar Verde',
        err?.response?.data?.error ||
          'Descarga tu Placa QR o activa Plan Tutor Pro en ubicadog.cl para habilitar el perímetro de 150m.'
      );
    } finally {
      setActionPetId(null);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await api.delete('/auth/account', {
        data: {
          ...(deletePassword ? { currentPassword: deletePassword } : {}),
          ...(deleteConfirmText ? { confirmText: deleteConfirmText } : {}),
        },
      });
      setDeleteModalOpen(false);
      setDeletePassword('');
      setDeleteConfirmText('');
      clearStoredSession();
      setUser(null);
      setPets([]);
      Alert.alert('Cuenta eliminada', 'Tu cuenta y datos asociados fueron eliminados permanentemente.');
    } catch (err: any) {
      Alert.alert(
        'Error al eliminar',
        err?.response?.data?.error || 'Verifica tu contraseña o escribe ELIMINAR.'
      );
    } finally {
      setDeleting(false);
    }
  };

  if (!user) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
        <Text style={styles.title}>🐾 Mis Mascotas y Placas QR</Text>
        <Text style={styles.subtitle}>
          Ingresa a tu cuenta UbicaDog para gestionar tus mascotas, activar el Radio Hogar Verde (150m) o reportar pérdidas en 1 toque.
        </Text>

        <View style={styles.switchRow}>
          <TouchableOpacity
            style={[styles.switchBtn, authMode === 'login' && styles.switchBtnActive]}
            onPress={() => setAuthMode('login')}
          >
            <Text style={[styles.switchText, authMode === 'login' && styles.switchTextActive]}>
              Iniciar Sesión
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.switchBtn, authMode === 'register' && styles.switchBtnActive]}
            onPress={() => setAuthMode('register')}
          >
            <Text style={[styles.switchText, authMode === 'register' && styles.switchTextActive]}>
              Crear Cuenta
            </Text>
          </TouchableOpacity>
        </View>

        {authMode === 'register' && (
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Nombre completo"
          />
        )}

        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="Correo electrónico"
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder="Contraseña (mínimo 6 caracteres)"
          secureTextEntry
        />

        <TouchableOpacity
          style={[styles.primaryBtn, authLoading && { opacity: 0.7 }]}
          onPress={() => void handleAuthSubmit()}
          disabled={authLoading}
        >
          {authLoading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {authMode === 'login' ? 'Ingresar' : 'Registrarme'}
            </Text>
          )}
        </TouchableOpacity>

        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => void Linking.openURL(`${WEB_BASE_URL}/privacy`)}>
            <Text style={styles.legalLink}>Política de Privacidad</Text>
          </TouchableOpacity>
          <Text style={styles.legalSep}>•</Text>
          <TouchableOpacity onPress={() => void Linking.openURL(`${WEB_BASE_URL}/terms`)}>
            <Text style={styles.legalLink}>Términos y Condiciones</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.accountHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{user.name}</Text>
          <Text style={styles.subtitle}>{user.email}</Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutBtnText}>Salir</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={pets}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 32 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Aún no tienes mascotas registradas</Text>
              <Text style={styles.emptyDesc}>
                Registra tu primera mascota desde la web o app en minutos para generar su Placa QR oficial.
              </Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => void Linking.openURL(`${WEB_BASE_URL}/my-pets`)}
              >
                <Text style={styles.primaryBtnText}>Abrir Mis Mascotas en la Web</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.card, item.isLost && styles.cardLost]}>
              <Image source={{ uri: item.photoUrl }} style={styles.image} />
              <View style={styles.info}>
                <View style={styles.headerRow}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.species}>
                    {item.species === 'dog' ? '🐶 Perro' : item.species === 'cat' ? '🐱 Gato' : '🐾 Mascota'}
                  </Text>
                </View>
                <Text style={styles.breed}>{item.breed}</Text>
                <Text style={styles.address}>📍 {item.homeAddress}</Text>

                <View style={styles.btnStack}>
                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      { backgroundColor: item.homeRadioActive ? '#059669' : '#2563EB' },
                    ]}
                    disabled={actionPetId === item.id}
                    onPress={() => void handleToggleHomeRadio(item)}
                  >
                    <Text style={styles.actionBtnText}>
                      {item.homeRadioActive ? '🟢 Radio Hogar 150m ACTIVO' : 'Activar radio hogar'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      { backgroundColor: item.isLost ? '#10B981' : '#EF4444' },
                    ]}
                    disabled={actionPetId === item.id}
                    onPress={() => handleToggleLost(item)}
                  >
                    <Text style={styles.actionBtnText}>
                      {item.isLost ? '✅ MARCAR COMO ENCONTRADA' : '🚨 ACTIVAR: MASCOTA PERDIDA'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.outlineBtn}
                    onPress={() => void Linking.openURL(`${WEB_BASE_URL}/p/${item.id}`)}
                  >
                    <Text style={styles.outlineBtnText}>Ver Ficha Pública QR</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
          ListFooterComponent={
            <View style={styles.footerBox}>
              <TouchableOpacity
                style={styles.deleteAccountBtn}
                onPress={() => setDeleteModalOpen(true)}
              >
                <Text style={styles.deleteAccountBtnText}>Eliminar mi Cuenta</Text>
              </TouchableOpacity>
              <View style={styles.legalRow}>
                <TouchableOpacity onPress={() => void Linking.openURL(`${WEB_BASE_URL}/privacy`)}>
                  <Text style={styles.legalLink}>Privacidad</Text>
                </TouchableOpacity>
                <Text style={styles.legalSep}>•</Text>
                <TouchableOpacity onPress={() => void Linking.openURL(`${WEB_BASE_URL}/terms`)}>
                  <Text style={styles.legalLink}>Términos</Text>
                </TouchableOpacity>
              </View>
            </View>
          }
        />
      )}

      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>¿Eliminar tu cuenta?</Text>
            <Text style={styles.modalDesc}>
              Esta acción borra permanentemente tu cuenta, mascotas registradas y tokens de alertas.
            </Text>
            <TextInput
              style={styles.input}
              value={deletePassword}
              onChangeText={setDeletePassword}
              placeholder="Contraseña actual (si usas clave)"
              secureTextEntry
            />
            <TextInput
              style={styles.input}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder='O escribe "ELIMINAR"'
              autoCapitalize="characters"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <TouchableOpacity
                style={[styles.outlineBtn, { flex: 1 }]}
                disabled={deleting}
                onPress={() => setDeleteModalOpen(false)}
              >
                <Text style={styles.outlineBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { flex: 1, backgroundColor: '#DC2626', marginTop: 0 }]}
                disabled={deleting}
                onPress={() => void handleDeleteAccount()}
              >
                {deleting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.actionBtnText}>Eliminar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', padding: 16 },
  accountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  title: { fontSize: 22, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B', marginBottom: 10 },
  switchRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginVertical: 12,
  },
  switchBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  switchBtnActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  switchText: { fontWeight: '700', color: '#64748B' },
  switchTextActive: { color: '#0F172A' },
  input: {
    minHeight: 46,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    marginBottom: 12,
    color: '#0F172A',
  },
  primaryBtn: {
    minHeight: 48,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  logoutBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  logoutBtnText: { color: '#DC2626', fontWeight: '700' },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A', marginBottom: 6 },
  emptyDesc: { fontSize: 13, color: '#64748B', marginBottom: 14, lineHeight: 19 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 3,
  },
  cardLost: { borderColor: '#EF4444', borderWidth: 2 },
  image: { width: '100%', height: 180, backgroundColor: '#0F172A' },
  info: { padding: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  species: { fontSize: 14, fontWeight: '600', color: '#2563EB' },
  breed: { fontSize: 14, color: '#64748B', marginTop: 2 },
  address: { fontSize: 13, color: '#475569', marginTop: 6 },
  btnStack: { gap: 10, marginTop: 14 },
  actionBtn: {
    minHeight: 44,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  outlineBtn: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  outlineBtnText: { color: '#0F172A', fontWeight: '700', fontSize: 14 },
  footerBox: { marginTop: 12, gap: 12, alignItems: 'center' },
  deleteAccountBtn: {
    minHeight: 44,
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
  },
  deleteAccountBtnText: { color: '#DC2626', fontWeight: '800', fontSize: 14 },
  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  legalLink: { color: '#2563EB', fontSize: 13, fontWeight: '600' },
  legalSep: { color: '#94A3B8' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: { fontSize: 19, fontWeight: '800', color: '#DC2626', marginBottom: 6 },
  modalDesc: { fontSize: 13, color: '#475569', marginBottom: 14, lineHeight: 19 },
});
