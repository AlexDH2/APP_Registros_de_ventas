import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  supabase,
  isModalidadSchemaSupported,
  markModalidadSchemaSupported,
  isMissingModalidadColumnError,
} from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MapPin, ChevronRight, LogOut, User, Sun, Zap } from 'lucide-react-native';
import { confirmAndLogout } from '../lib/auth';
import { appAlert } from '../lib/alert';

type Sede = {
  id: number;
  nombre: string;
  modalidad?: 'INMEDIATO' | 'VERANO';
};

const LOCAL_MODALIDADES_KEY = '@usuarios_sedes_modalidades_cache';

export default function SellerSedesScreen() {
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [loading, setLoading] = useState(true);
  const [nombre, setNombre] = useState('');

  useEffect(() => {
    loadSedes();
  }, []);

  const loadSedes = async () => {
    setLoading(true);
    try {
      const usuarioId = await AsyncStorage.getItem('usuario_id');
      const nombreUsuario = await AsyncStorage.getItem('usuario_nombre');
      if (nombreUsuario) setNombre(nombreUsuario);

      if (!usuarioId) {
        router.replace('/');
        return;
      }

      // 1. Intentar consultar sedes asignadas con modalidad
      let sedesAsignadas: Sede[] = [];
      let loadedWithModalidad = false;
      if (isModalidadSchemaSupported()) {
        try {
          const { data: usData, error: usErr } = await supabase
            .from('usuario_sedes')
            .select('modalidad, sedes (id, nombre)')
            .eq('usuario_id', usuarioId);

          if (usErr) {
            if (isMissingModalidadColumnError(usErr)) {
              markModalidadSchemaSupported(false);
            }
          } else if (usData) {
            loadedWithModalidad = true;
            sedesAsignadas = usData
              .map((item: any) => ({
                id: item.sedes?.id,
                nombre: item.sedes?.nombre,
                modalidad: (item.modalidad as 'INMEDIATO' | 'VERANO') || 'INMEDIATO',
              }))
              .filter((s: any) => s.id && s.nombre);
          }
        } catch (e) {
          console.warn('Consulta avanzada de sedes falló, usando fallback:', e);
        }
      }

      // 2. Si no obtuvo con modalidad, consultar estructura base
      if (!loadedWithModalidad) {
        const { data, error } = await supabase
          .from('usuario_sedes')
          .select('sedes (id, nombre)')
          .eq('usuario_id', usuarioId);

        if (error) throw error;

        sedesAsignadas = (data || [])
          .map((item: any) => ({
            id: item.sedes?.id,
            nombre: item.sedes?.nombre,
            modalidad: 'INMEDIATO' as const,
          }))
          .filter((s: any) => s.id && s.nombre);
      }

      // 3. Enriquecer con mapa local de modalidades
      try {
        const rawLocal = await AsyncStorage.getItem(LOCAL_MODALIDADES_KEY);
        if (rawLocal) {
          const map = JSON.parse(rawLocal);
          sedesAsignadas = sedesAsignadas.map((s) => {
            const cached = map[`${usuarioId}_${s.id}`] || map[`user_${usuarioId}`];
            return {
              ...s,
              modalidad: (cached as 'INMEDIATO' | 'VERANO') || s.modalidad || 'INMEDIATO',
            };
          });
        }
      } catch (errLocal) {
        console.warn('Error leyendo cache local:', errLocal);
      }

      // Si solo tiene una sede asignada, bypass directo a Home
      if (sedesAsignadas.length === 1 && sedesAsignadas[0]?.id) {
        await AsyncStorage.setItem('sede_id', sedesAsignadas[0].id.toString());
        await AsyncStorage.setItem('sede_nombre', sedesAsignadas[0].nombre);
        await AsyncStorage.setItem('sede_modalidad', sedesAsignadas[0].modalidad || 'INMEDIATO');
        router.replace('/home');
        return;
      }

      setSedes(sedesAsignadas);
    } catch (error) {
      console.error('Error cargando sedes asignadas:', error);
      appAlert('Error', 'No se pudieron cargar tus sedes asignadas.');
    } finally {
      setLoading(false);
    }
  };

  const selectSede = async (sede: Sede) => {
    await AsyncStorage.setItem('sede_id', sede.id.toString());
    await AsyncStorage.setItem('sede_nombre', sede.nombre);
    await AsyncStorage.setItem('sede_modalidad', sede.modalidad || 'INMEDIATO');
    router.replace('/home');
  };

  const logout = () => {
    confirmAndLogout();
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.profileBadge}>
          <User color="#2563eb" size={20} />
          <Text style={styles.profileName}>{nombre} • Auxiliar / Profesor</Text>
        </View>
        <Text style={styles.title}>Mis Sedes</Text>
        <Text style={styles.subtitle}>Selecciona la sede donde trabajarás hoy</Text>
      </View>

      <FlatList
        data={sedes}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.listContainer}
        renderItem={({ item }) => {
          const isVerano = item.modalidad === 'VERANO';

          return (
            <TouchableOpacity
              style={[
                styles.card,
                isVerano ? styles.cardVerano : styles.cardInmediato,
              ]}
              onPress={() => selectSede(item)}
              activeOpacity={0.7}
            >
              <View style={styles.cardContent}>
                <View
                  style={[
                    styles.avatar,
                    { backgroundColor: isVerano ? '#fef3c7' : '#eff6ff' },
                  ]}
                >
                  <MapPin color={isVerano ? '#d97706' : '#2563eb'} size={24} />
                </View>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cardText}>{item.nombre}</Text>

                  {/* Badge de Modalidad */}
                  <View style={styles.modalityPillRow}>
                    <View
                      style={[
                        styles.modalityPill,
                        isVerano
                          ? { backgroundColor: '#fef3c7', borderColor: '#f59e0b' }
                          : { backgroundColor: '#eff6ff', borderColor: '#93c5fd' },
                      ]}
                    >
                      {isVerano ? (
                        <>
                          <Sun size={12} color="#d97706" />
                          <Text style={[styles.modalityPillText, { color: '#b45309' }]}>
                            TEMPORADA VERANO
                          </Text>
                        </>
                      ) : (
                        <>
                          <Zap size={12} color="#2563eb" />
                          <Text style={[styles.modalityPillText, { color: '#1e40af' }]}>
                            INGRESO INMEDIATO
                          </Text>
                        </>
                      )}
                    </View>

                    <Text style={styles.modalityHint}>
                      {isVerano ? 'Campaña Vacacional' : 'Ciclo Regular Activo'}
                    </Text>
                  </View>
                </View>
              </View>
              <ChevronRight color={isVerano ? '#d97706' : '#cbd5e1'} size={24} />
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No tienes ninguna sede asignada.</Text>
            <Text style={styles.emptySubtext}>
              Contacta con el administrador para que te asigne una sede en modalidad Verano o Inmediato.
            </Text>
          </View>
        }
      />

      <TouchableOpacity style={styles.logoutBtn} onPress={logout} activeOpacity={0.7}>
        <LogOut color="#ef4444" size={20} />
        <Text style={styles.logoutText}>Cerrar Sesión</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { padding: 24, backgroundColor: '#ffffff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  profileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#eff6ff',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 16,
  },
  profileName: { color: '#2563eb', fontWeight: '700', marginLeft: 8 },
  title: { fontSize: 26, fontWeight: '800', color: '#0f172a', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#64748b' },
  listContainer: { padding: 18 },
  card: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    borderWidth: 1.5,
  },
  cardInmediato: {
    borderColor: '#e2e8f0',
  },
  cardVerano: {
    borderColor: '#fde68a',
    backgroundColor: '#fffdfa',
  },
  cardContent: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  avatar: { padding: 12, borderRadius: 14, marginRight: 14 },
  cardText: { fontSize: 17, fontWeight: '700', color: '#1e293b' },
  modalityPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  modalityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  modalityPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  modalityHint: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '500',
  },
  emptyContainer: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyText: { fontSize: 16, color: '#475569', fontWeight: '700', textAlign: 'center' },
  emptySubtext: { fontSize: 13, color: '#94a3b8', marginTop: 6, textAlign: 'center', lineHeight: 18 },
  logoutBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: 'white',
  },
  logoutText: { color: '#ef4444', fontWeight: 'bold', fontSize: 16, marginLeft: 10 },
});
