import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { WEB_BASE_URL } from '../services/api';

const PLANS = [
  {
    tag: 'PLAN COMUNITARIO',
    title: 'Gratuito para Siempre',
    price: '$0 CLP',
    featured: false,
    accent: '#2563EB',
    benefits: [
      'Publicar mascotas callejeras ilimitadamente',
      'Mapa radar interactivo en tiempo real',
      'Registro de hasta 1 mascota propia',
    ],
  },
  {
    tag: 'MÁS POPULAR',
    title: 'Plan Tutor Pro (Mensual)',
    price: '$2.990 CLP / mes',
    featured: true,
    accent: '#2563EB',
    benefits: [
      'Registro ilimitado de mascotas',
      'Radio de búsqueda expandido al doble (x2)',
      'Alertas Push prioritarias en 5 km',
      'Placas QR + Radio Hogar Verde (150 m) + Afiches gratis',
    ],
  },
  {
    tag: 'AHORRA 3 MESES',
    title: 'Plan Tutor Pro (Anual)',
    price: '$24.990 CLP / año',
    featured: false,
    accent: '#059669',
    benefits: [
      'Todos los beneficios de Tutor Pro durante 12 meses',
      'Ahorro directo sobre $10.800 CLP anuales',
    ],
  },
  {
    tag: 'HASTA 3 TUTORES',
    title: 'Plan Manada / Hogar Múltiple',
    price: '$4.990 CLP / mes',
    featured: false,
    accent: '#7C3AED',
    benefits: [
      'Hasta 3 tutores o cuidadores vinculados al mismo hogar',
      'Todos reciben alertas simultáneas ante escape perimetral',
    ],
  },
  {
    tag: 'PRODUCTO FÍSICO + ENVÍO',
    title: 'Placa Metálica Grabada + QR',
    price: '$7.990 CLP',
    featured: false,
    accent: '#F97316',
    benefits: [
      'Placa física grabada con envío a domicilio en Chile',
      'QR digital inmediato y activación del Radio Hogar Verde (150 m)',
    ],
  },
];

export const SubscriptionScreen = () => {
  const openPricingPortal = () => {
    void Linking.openURL(`${WEB_BASE_URL}/pricing`);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
      <Text style={styles.header}>⭐ Planes UbicaDog</Text>
      <Text style={styles.subtitle}>
        Sin publicidad. Tu cuenta web y tu app móvil comparten automáticamente los mismos planes y Placas QR.
      </Text>

      {PLANS.map((plan) => (
        <View
          key={plan.title}
          style={[
            styles.planCard,
            plan.featured && { borderColor: plan.accent, borderWidth: 2 },
          ]}
        >
          <Text style={[styles.planTag, { color: plan.accent }]}>{plan.tag}</Text>
          <Text style={styles.planTitle}>{plan.title}</Text>
          <Text style={[styles.planPrice, { color: plan.accent }]}>{plan.price}</Text>
          {plan.benefits.map((b) => (
            <Text key={b} style={styles.benefit}>
              ✓ {b}
            </Text>
          ))}
        </View>
      ))}

      <TouchableOpacity style={styles.manageBtn} onPress={openPricingPortal}>
        <Text style={styles.manageBtnText}>Gestionar Plan y Placas en UbicaDog Web</Text>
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
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { fontSize: 24, fontWeight: '800', color: '#0F172A', marginTop: 6 },
  subtitle: { fontSize: 13, color: '#64748B', marginBottom: 18, lineHeight: 19 },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  planTag: { fontSize: 11, fontWeight: '800', marginBottom: 4 },
  planTitle: { fontSize: 19, fontWeight: '800', color: '#0F172A' },
  planPrice: { fontSize: 24, fontWeight: '900', marginVertical: 6 },
  benefit: { fontSize: 13, color: '#334155', marginVertical: 3, fontWeight: '600' },
  manageBtn: {
    minHeight: 48,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
  },
  manageBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    marginTop: 20,
    marginBottom: 32,
  },
  legalLink: { color: '#2563EB', fontSize: 13, fontWeight: '600' },
  legalSep: { color: '#94A3B8' },
});
