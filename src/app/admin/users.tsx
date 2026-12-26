import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Modal,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  supabase,
  isModalidadSchemaSupported,
  markModalidadSchemaSupported,
  isMissingModalidadColumnError,
} from '../../lib/supabase';
import {
  UserPlus,
  UserCircle,
  Save,
  X,
  Presentation,
  Sun,
  Zap,
  Search,
  Check,
  Building2,
  Sparkles,
  Eye,
  EyeOff,
} from 'lucide-react-native';
import { appAlert } from '../../lib/alert';
import { useRequireRole } from '../../lib/auth';

export type ModalidadAsignacion = 'INMEDIATO' | 'VERANO';

interface SedeItem {
  id: number;
  nombre: string;
}

interface SedeFormState {
  selected: boolean;
  modalidad: ModalidadAsignacion;
}

const LOCAL_MODALIDADES_KEY = '@usuarios_sedes_modalidades_cache';

export default function ManageUsersScreen() {
  const { authorized } = useRequireRole(['CREADOR', 'ADMIN'], 'Esta pantalla es exclusiva para el Creador.');
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [sedes, setSedes] = useState<SedeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<number, boolean>>({});

  // Filtros y Búsqueda
  const [busqueda, setBusqueda] = useState('');
  const [filtroTab, setFiltroTab] = useState<'TODOS' | 'INMEDIATO' | 'VERANO' | 'STAFF'>('TODOS');

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);

  // Form State
  const [formName, setFormName] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRol, setFormRol] = useState<'CREADOR' | 'LOGISTICA' | 'AUXILIAR'>('AUXILIAR');
  const [formModalidadGeneral, setFormModalidadGeneral] = useState<ModalidadAsignacion>('INMEDIATO');
  const [formSedes, setFormSedes] = useState<Record<number, SedeFormState>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (authorized) {
      loadData();
    }
  }, [authorized]);

  const getLocalModalidades = async (): Promise<Record<string, ModalidadAsignacion>> => {
    try {
      const raw = await AsyncStorage.getItem(LOCAL_MODALIDADES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  const saveLocalModalidades = async (
    userId: number,
    assignments: { sede_id: number; modalidad: ModalidadAsignacion }[],
    generalModalidad: ModalidadAsignacion
  ) => {
    try {
      const current = await getLocalModalidades();
      current[`user_${userId}`] = generalModalidad;
      assignments.forEach((a) => {
        current[`${userId}_${a.sede_id}`] = a.modalidad;
      });
      await AsyncStorage.setItem(LOCAL_MODALIDADES_KEY, JSON.stringify(current));
    } catch (e) {
      console.warn('Error guardando cache local de modalidades:', e);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: s } = await supabase.from('sedes').select('*').order('id');
      if (s) setSedes(s);

      const localMap = await getLocalModalidades();

      // Intentar consultar usuarios con sedes y modalidad
      let rawUsers: any[] = [];
      let fetchedWithModalidad = false;
      if (isModalidadSchemaSupported()) {
        try {
          const { data: uWithMod, error: errMod } = await supabase
            .from('usuarios')
            .select('*, usuario_sedes(sede_id, modalidad, sedes(id, nombre))')
            .order('id');

          if (errMod) {
            if (isMissingModalidadColumnError(errMod)) {
              markModalidadSchemaSupported(false);
            }
          } else if (uWithMod) {
            fetchedWithModalidad = true;
            rawUsers = uWithMod;
          }
        } catch (err) {
          console.warn('Fallo consulta avanzada de usuario_sedes, usando fallback base:', err);
        }
      }

      // Si falló por falta de columnas en BD, consultar estructura base
      if (!fetchedWithModalidad) {
        const { data: uBase } = await supabase
          .from('usuarios')
          .select('*, usuario_sedes(sede_id, sedes(id, nombre))')
          .order('id');
        if (uBase) rawUsers = uBase;
      }

      // Combinar datos con el mapa de modalidades local por robustez
      const processed = rawUsers.map((u) => {
        const userGeneralMod: ModalidadAsignacion =
          u.modalidad_asignacion || localMap[`user_${u.id}`] || 'INMEDIATO';

        const sedesEnriquecidas = (u.usuario_sedes || []).map((us: any) => {
          const modSede: ModalidadAsignacion =
            us.modalidad || localMap[`${u.id}_${us.sede_id}`] || userGeneralMod;
          return {
            ...us,
            modalidad: modSede,
          };
        });

        return {
          ...u,
          modalidad_asignacion: userGeneralMod,
          usuario_sedes: sedesEnriquecidas,
        };
      });

      setUsuarios(processed);
    } catch (e) {
      console.error('Error cargando personal:', e);
      appAlert('Error', 'No se pudieron cargar los datos de personal');
    } finally {
      setLoading(false);
    }
  };

  const openNewUserModal = () => {
    setEditingUser(null);
    setFormName('');
    setFormUsername('');
    setFormPassword('');
    setFormRol('AUXILIAR');
    setFormModalidadGeneral('INMEDIATO');

    const initialSedes: Record<number, SedeFormState> = {};
    sedes.forEach((s) => {
      initialSedes[s.id] = { selected: false, modalidad: 'INMEDIATO' };
    });
    setFormSedes(initialSedes);
    setModalVisible(true);
  };

  const openEditUserModal = (user: any) => {
    setEditingUser(user);
    setFormName(user.nombre_completo || '');
    setFormUsername(user.username || '');
    setFormPassword(user.password || '');

    let rolNormalizado: 'CREADOR' | 'LOGISTICA' | 'AUXILIAR' = 'AUXILIAR';
    if (user.rol === 'CREADOR' || user.rol === 'ADMIN') rolNormalizado = 'CREADOR';
    else if (user.rol === 'LOGISTICA') rolNormalizado = 'LOGISTICA';
    else rolNormalizado = 'AUXILIAR';
    setFormRol(rolNormalizado);

    const userMod: ModalidadAsignacion = user.modalidad_asignacion || 'INMEDIATO';
    setFormModalidadGeneral(userMod);

    const initialSedes: Record<number, SedeFormState> = {};
    sedes.forEach((s) => {
      initialSedes[s.id] = { selected: false, modalidad: userMod };
    });

    user.usuario_sedes?.forEach((us: any) => {
      if (initialSedes[us.sede_id]) {
        initialSedes[us.sede_id] = {
          selected: true,
          modalidad: us.modalidad || userMod,
        };
      }
    });

    setFormSedes(initialSedes);
    setModalVisible(true);
  };

  // Alternar selección de sede
  const toggleSedeSelection = (sedeId: number) => {
    setFormSedes((prev) => {
      const current = prev[sedeId] || { selected: false, modalidad: formModalidadGeneral };
      return {
        ...prev,
        [sedeId]: {
          ...current,
          selected: !current.selected,
        },
      };
    });
  };

  // Alternar modalidad individual de una sede
  const toggleSedeModalidad = (sedeId: number, modalidad: ModalidadAsignacion) => {
    setFormSedes((prev) => {
      const current = prev[sedeId] || { selected: true, modalidad };
      return {
        ...prev,
        [sedeId]: {
          ...current,
          modalidad,
          selected: true, // Si se le asigna modalidad, se activa automáticamente
        },
      };
    });
  };

  // Aplicar modalidad general a todas las sedes activadas
  const aplicarModalidadGeneralATodas = (mod: ModalidadAsignacion) => {
    setFormModalidadGeneral(mod);
    setFormSedes((prev) => {
      const updated: Record<number, SedeFormState> = {};
      Object.keys(prev).forEach((key) => {
        const id = Number(key);
        updated[id] = {
          ...prev[id],
          modalidad: mod,
        };
      });
      return updated;
    });
  };

  const saveUser = async () => {
    const cleanName = formName.trim();
    const cleanUsername = formUsername.trim().toLowerCase();
    const cleanPassword = formPassword.trim();

    if (!cleanName || !cleanUsername || !cleanPassword) {
      return appAlert('Aviso', 'Completa todos los campos obligatorios del usuario.');
    }

    setSaving(true);
    try {
      let userId = editingUser?.id;

      const baseUserPayload: any = {
        nombre_completo: cleanName,
        username: cleanUsername,
        password: cleanPassword,
        rol: formRol,
      };
      const includeModGeneral = formRol === 'AUXILIAR' && isModalidadSchemaSupported();
      const userPayload: any = includeModGeneral
        ? { ...baseUserPayload, modalidad_asignacion: formModalidadGeneral }
        : baseUserPayload;

      if (editingUser) {
        // Actualizar datos de usuario
        const { error } = await supabase
          .from('usuarios')
          .update(userPayload)
          .eq('id', userId);

        if (error) {
          if (includeModGeneral && isMissingModalidadColumnError(error)) {
            markModalidadSchemaSupported(false);
            const { error: errFallback } = await supabase
              .from('usuarios')
              .update(baseUserPayload)
              .eq('id', userId);
            if (errFallback) throw errFallback;
          } else {
            throw error;
          }
        }
      } else {
        // Crear nuevo usuario
        const { data, error } = await supabase
          .from('usuarios')
          .insert([userPayload])
          .select()
          .single();

        if (error) {
          if (includeModGeneral && isMissingModalidadColumnError(error)) {
            markModalidadSchemaSupported(false);
            const { data: dataFallback, error: errFallback } = await supabase
              .from('usuarios')
              .insert([baseUserPayload])
              .select()
              .single();
            if (errFallback) throw errFallback;
            userId = dataFallback.id;
          } else {
            throw error;
          }
        } else {
          userId = data.id;
        }
      }

      // Borrar asignaciones previas de sedes para este usuario
      await supabase.from('usuario_sedes').delete().eq('usuario_id', userId);

      // Si es AUXILIAR, insertar sedes con su modalidad
      if (formRol === 'AUXILIAR') {
        const selectedList = Object.keys(formSedes)
          .filter((sedeId) => formSedes[Number(sedeId)]?.selected)
          .map((sedeId) => ({
            usuario_id: userId,
            sede_id: Number(sedeId),
            modalidad: formSedes[Number(sedeId)].modalidad || formModalidadGeneral,
          }));

        if (selectedList.length > 0) {
          const baseList = selectedList.map(({ usuario_id, sede_id }) => ({
            usuario_id,
            sede_id,
          }));
          if (isModalidadSchemaSupported()) {
            const { error: sedesError } = await supabase
              .from('usuario_sedes')
              .insert(selectedList);

            if (sedesError) {
              if (isMissingModalidadColumnError(sedesError)) {
                markModalidadSchemaSupported(false);
                const { error: errBase } = await supabase
                  .from('usuario_sedes')
                  .insert(baseList);
                if (errBase) throw errBase;
              } else {
                throw sedesError;
              }
            }
          } else {
            const { error: errBase } = await supabase
              .from('usuario_sedes')
              .insert(baseList);
            if (errBase) throw errBase;
          }

          // Guardar en almacenamiento local para consistencia garantizada
          await saveLocalModalidades(userId, selectedList, formModalidadGeneral);
        }
      }

      appAlert(
        '¡Éxito!',
        editingUser
          ? `Cuenta de "${cleanName}" actualizada correctamente.`
          : `Cuenta creada exitosamente con modalidad ${formModalidadGeneral === 'VERANO' ? '☀️ Verano' : '⚡ Inmediato'}.`
      );
      setModalVisible(false);
      loadData();
    } catch (e: any) {
      console.error('Error guardando usuario:', e);
      appAlert('Error', e.message || 'No se pudo guardar la cuenta.');
    } finally {
      setSaving(false);
    }
  };

  const getRoleBadgeInfo = (rol: string) => {
    if (rol === 'CREADOR' || rol === 'ADMIN') {
      return { label: '👑 CREADOR', bg: '#fef3c7', text: '#b45309', iconColor: '#d97706' };
    }
    if (rol === 'LOGISTICA') {
      return { label: '🚚 GESTOR LOGÍSTICA', bg: '#ecfdf5', text: '#059669', iconColor: '#059669' };
    }
    return { label: '👨‍🏫 AUXILIAR DEPORTIVO', bg: '#eff6ff', text: '#2563eb', iconColor: '#3b82f6' };
  };

  // Filtrado de usuarios
  const usuariosFiltrados = useMemo(() => {
    return usuarios.filter((u) => {
      const matchText =
        (u.nombre_completo || '').toLowerCase().includes(busqueda.toLowerCase()) ||
        (u.username || '').toLowerCase().includes(busqueda.toLowerCase());

      if (!matchText) return false;

      const isAux = u.rol === 'AUXILIAR' || u.rol === 'VENDEDOR';
      const mod = u.modalidad_asignacion || 'INMEDIATO';

      if (filtroTab === 'INMEDIATO') return isAux && mod === 'INMEDIATO';
      if (filtroTab === 'VERANO') return isAux && mod === 'VERANO';
      if (filtroTab === 'STAFF') return !isAux;
      return true;
    });
  }, [usuarios, busqueda, filtroTab]);

  // Contadores para pestañas
  const conteo = useMemo(() => {
    const auxList = usuarios.filter((u) => u.rol === 'AUXILIAR' || u.rol === 'VENDEDOR');
    return {
      total: usuarios.length,
      inmediatos: auxList.filter((u) => (u.modalidad_asignacion || 'INMEDIATO') === 'INMEDIATO').length,
      verano: auxList.filter((u) => u.modalidad_asignacion === 'VERANO').length,
      staff: usuarios.filter((u) => u.rol !== 'AUXILIAR' && u.rol !== 'VENDEDOR').length,
    };
  }, [usuarios]);

  if (authorized === null) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }
  if (!authorized) return null;

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={{ marginTop: 10, color: '#64748b', fontSize: 13, fontWeight: '600' }}>
          Cargando personal y asignaciones...
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Cabecera Principal */}
        <View style={styles.header}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.title}>Personal & Auxiliares</Text>
            <Text style={styles.subtitle}>
              Asignación de sedes: modalidad <Text style={{ color: '#d97706', fontWeight: 'bold' }}>☀️ Verano</Text> o <Text style={{ color: '#2563eb', fontWeight: 'bold' }}>⚡ Inmediato</Text>
            </Text>
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={openNewUserModal} activeOpacity={0.8}>
            <UserPlus color="white" size={18} />
            <Text style={styles.addBtnText}>+ Nueva Cuenta</Text>
          </TouchableOpacity>
        </View>

        {/* Acceso a Entrevistas de Staff */}
        <TouchableOpacity
          style={styles.bannerEntrevistas}
          onPress={() => router.push('/entrevistas')}
          activeOpacity={0.8}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <View style={{ backgroundColor: '#f59e0b', padding: 8, borderRadius: 8 }}>
              <Presentation color="#0d1b2a" size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 13 }}>
                Entrevistas & Staff Deportivo
              </Text>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>
                Pitch interactivo, disponibilidad y asignación de turnos
              </Text>
            </View>
          </View>
          <Text style={{ color: '#f59e0b', fontWeight: 'bold', fontSize: 12 }}>Abrir →</Text>
        </TouchableOpacity>

        {/* Buscador de Personal */}
        <View style={styles.searchBarContainer}>
          <Search size={18} color="#64748b" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchBarInput}
            placeholder="Buscar por nombre o usuario..."
            placeholderTextColor="#94a3b8"
            value={busqueda}
            onChangeText={setBusqueda}
          />
          {busqueda.length > 0 && (
            <TouchableOpacity onPress={() => setBusqueda('')}>
              <X size={16} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>

        {/* Pestañas de Filtro por Modalidad */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsFilterScroll}>
          {[
            { id: 'TODOS' as const, label: `Todos (${conteo.total})` },
            { id: 'INMEDIATO' as const, label: `⚡ Inmediatos (${conteo.inmediatos})` },
            { id: 'VERANO' as const, label: `☀️ Verano (${conteo.verano})` },
            { id: 'STAFF' as const, label: `👑 Creador / Logística (${conteo.staff})` },
          ].map((tab) => {
            const isSelected = filtroTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.filterTabChip,
                  isSelected && styles.filterTabChipActive,
                  tab.id === 'VERANO' && isSelected && { backgroundColor: '#d97706', borderColor: '#d97706' },
                ]}
                onPress={() => setFiltroTab(tab.id)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.filterTabChipText,
                    isSelected && styles.filterTabChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Lista de Usuarios */}
        {usuariosFiltrados.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No se encontraron usuarios</Text>
            <Text style={styles.emptySub}>
              Prueba con otro término de búsqueda o cambia de filtro.
            </Text>
          </View>
        ) : (
          usuariosFiltrados.map((u) => {
            const badge = getRoleBadgeInfo(u.rol);
            const isAuxiliar = u.rol === 'AUXILIAR' || u.rol === 'VENDEDOR';
            const isLogistica = u.rol === 'LOGISTICA';
            const modGeneral: ModalidadAsignacion = u.modalidad_asignacion || 'INMEDIATO';

            return (
              <TouchableOpacity
                key={u.id}
                style={styles.userCard}
                onPress={() => openEditUserModal(u)}
                activeOpacity={0.75}
              >
                <View style={styles.userInfo}>
                  <UserCircle color={badge.iconColor} size={44} />
                  <View style={styles.userTexts}>
                    <View style={styles.userNameRow}>
                      <Text style={styles.userName} numberOfLines={1} ellipsizeMode="tail">
                        {u.nombre_completo}
                      </Text>
                      <View style={[styles.roleBadge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.roleText, { color: badge.text }]}>{badge.label}</Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.userUsername}>
                        Usuario: <Text style={{ fontWeight: 'bold' }}>@{u.username}</Text> • Clave:{' '}
                        <Text style={{ fontWeight: 'bold', color: '#0f172a' }}>
                          {revealedPasswords[u.id] ? u.password : '••••••'}
                        </Text>
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          setRevealedPasswords((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                        }
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{ padding: 2 }}
                      >
                        {revealedPasswords[u.id] ? (
                          <EyeOff size={14} color="#64748b" />
                        ) : (
                          <Eye size={14} color="#64748b" />
                        )}
                      </TouchableOpacity>
                    </View>

                    {/* Resumen de Sedes y Modalidad */}
                    {isAuxiliar ? (
                      <View style={styles.auxiliarMetaBox}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                          {/* Badge de Modalidad */}
                          <View
                            style={[
                              styles.modBadge,
                              modGeneral === 'VERANO'
                                ? { backgroundColor: '#fef3c7', borderColor: '#f59e0b' }
                                : { backgroundColor: '#eff6ff', borderColor: '#93c5fd' },
                            ]}
                          >
                            {modGeneral === 'VERANO' ? (
                              <>
                                <Sun size={12} color="#d97706" />
                                <Text style={[styles.modBadgeText, { color: '#b45309' }]}>
                                  TEMPORADA VERANO
                                </Text>
                              </>
                            ) : (
                              <>
                                <Zap size={12} color="#2563eb" />
                                <Text style={[styles.modBadgeText, { color: '#1e40af' }]}>
                                  INGRESO INMEDIATO
                                </Text>
                              </>
                            )}
                          </View>

                          <Text style={styles.sedesCountText}>
                            📍 {u.usuario_sedes?.length || 0} Sede(s) asignada(s)
                          </Text>
                        </View>

                        {/* Chips de Sedes asignadas */}
                        {u.usuario_sedes && u.usuario_sedes.length > 0 && (
                          <View style={styles.sedesChipsRow}>
                            {u.usuario_sedes.map((us: any) => {
                              const sNombre = us.sedes?.nombre || `Sede #${us.sede_id}`;
                              const isVeranoSede = us.modalidad === 'VERANO';
                              return (
                                <View
                                  key={us.sede_id}
                                  style={[
                                    styles.sedeMiniPill,
                                    isVeranoSede
                                      ? { backgroundColor: '#fffbeb', borderColor: '#fde68a' }
                                      : { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
                                  ]}
                                >
                                  <Text style={styles.sedeMiniPillIcon}>
                                    {isVeranoSede ? '☀️' : '⚡'}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.sedeMiniPillText,
                                      { color: isVeranoSede ? '#92400e' : '#166534' },
                                    ]}
                                  >
                                    {sNombre} ({isVeranoSede ? 'Verano' : 'Inmediato'})
                                  </Text>
                                </View>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    ) : isLogistica ? (
                      <Text style={[styles.userSedes, { color: '#059669' }]}>
                        📦 Acceso: Almacén Matriz, Pedidos & Despachos
                      </Text>
                    ) : (
                      <Text style={[styles.userSedes, { color: '#b45309' }]}>
                        👑 Acceso Maestro Total (Finanzas, Personal y Precios)
                      </Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Modal Crear / Editar Cuenta */}
      <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ flex: 1 }}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingUser ? 'Editar Cuenta y Asignación' : 'Crear Nueva Cuenta'}
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={{ padding: 4 }}>
                <X color="#64748b" size={24} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              
              {/* Selector de Nivel / Rol */}
              <Text style={styles.label}>Nivel / Rol de Cuenta</Text>
              <View style={styles.roleSelector}>
                <TouchableOpacity
                  style={[styles.roleOption, formRol === 'CREADOR' && styles.roleOptionActiveCreator]}
                  onPress={() => setFormRol('CREADOR')}
                  activeOpacity={0.7}
                >
                  <Text style={styles.roleOptionEmoji}>👑</Text>
                  <Text style={[styles.roleOptionText, formRol === 'CREADOR' && styles.roleOptionTextActive]}>
                    Creador
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.roleOption, formRol === 'LOGISTICA' && styles.roleOptionActiveLogistics]}
                  onPress={() => setFormRol('LOGISTICA')}
                  activeOpacity={0.7}
                >
                  <Text style={styles.roleOptionEmoji}>🚚</Text>
                  <Text style={[styles.roleOptionText, formRol === 'LOGISTICA' && styles.roleOptionTextActive]}>
                    Logística
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.roleOption, formRol === 'AUXILIAR' && styles.roleOptionActiveAuxiliar]}
                  onPress={() => setFormRol('AUXILIAR')}
                  activeOpacity={0.7}
                >
                  <Text style={styles.roleOptionEmoji}>👨‍🏫</Text>
                  <Text style={[styles.roleOptionText, formRol === 'AUXILIAR' && styles.roleOptionTextActive]}>
                    Auxiliar Deportivo
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Explicación de permisos */}
              <View style={styles.roleExplanationBox}>
                {formRol === 'CREADOR' && (
                  <Text style={styles.roleExplanationText}>
                    👑 <Text style={{ fontWeight: 'bold' }}>Creador:</Text> Acceso total al sistema, finanzas globales, precios y control absoluto para crear o revocar accesos a otras cuentas.
                  </Text>
                )}
                {formRol === 'LOGISTICA' && (
                  <Text style={styles.roleExplanationText}>
                    🚚 <Text style={{ fontWeight: 'bold' }}>Gestor de Logística:</Text> Acceso al Almacén Matriz, compras mayoristas, atención de pedidos de sedes y despachos.
                  </Text>
                )}
                {formRol === 'AUXILIAR' && (
                  <Text style={styles.roleExplanationText}>
                    👨‍🏫 <Text style={{ fontWeight: 'bold' }}>Auxiliar / Profesor:</Text> Asignado a sedes específicas en modalidad <Text style={{ fontWeight: 'bold', color: '#d97706' }}>Verano</Text> o <Text style={{ fontWeight: 'bold', color: '#2563eb' }}>Inmediato</Text>. Registra ventas, asistencia, materiales y referidos.
                  </Text>
                )}
              </View>

              <Text style={styles.label}>Nombre Completo *</Text>
              <TextInput
                style={styles.input}
                value={formName}
                onChangeText={setFormName}
                placeholder="Ej. Carlos Mendoza"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>Nombre de Usuario (Login) *</Text>
              <TextInput
                style={styles.input}
                value={formUsername}
                onChangeText={setFormUsername}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="ej. carlos.mendoza"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>Contraseña *</Text>
              <TextInput
                style={styles.input}
                value={formPassword}
                onChangeText={setFormPassword}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="******"
                placeholderTextColor="#94a3b8"
              />

              {/* SECCIÓN ESPECIAL: MODALIDADES Y ASIGNACIÓN DE SEDES PARA AUXILIARES */}
              {formRol === 'AUXILIAR' ? (
                <View style={styles.auxiliarConfigCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Sparkles size={20} color="#2563eb" />
                    <Text style={styles.sectionTitle}>Modalidad de Asignación de Sede</Text>
                  </View>
                  <Text style={styles.sectionSub}>
                    Define si este auxiliar se incorpora de forma inmediata o para la campaña vacacional de verano:
                  </Text>

                  {/* Selector de Modalidad Principal */}
                  <View style={styles.modalidadGrid}>
                    <TouchableOpacity
                      style={[
                        styles.modalidadCard,
                        formModalidadGeneral === 'INMEDIATO' && styles.modalidadCardActiveInmediato,
                      ]}
                      onPress={() => aplicarModalidadGeneralATodas('INMEDIATO')}
                      activeOpacity={0.8}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <View style={[styles.modalidadIconBox, { backgroundColor: '#dbeafe' }]}>
                          <Zap size={20} color="#2563eb" />
                        </View>
                        {formModalidadGeneral === 'INMEDIATO' && (
                          <View style={styles.checkPill}>
                            <Check size={12} color="#ffffff" />
                          </View>
                        )}
                      </View>
                      <Text style={[styles.modalidadTitle, formModalidadGeneral === 'INMEDIATO' && { color: '#1e40af' }]}>
                        ⚡ Ingreso Inmediato
                      </Text>
                      <Text style={styles.modalidadSub}>
                        Ciclo regular activo. Comienza a operar hoy mismo en la sede.
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.modalidadCard,
                        formModalidadGeneral === 'VERANO' && styles.modalidadCardActiveVerano,
                      ]}
                      onPress={() => aplicarModalidadGeneralATodas('VERANO')}
                      activeOpacity={0.8}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <View style={[styles.modalidadIconBox, { backgroundColor: '#fef3c7' }]}>
                          <Sun size={20} color="#d97706" />
                        </View>
                        {formModalidadGeneral === 'VERANO' && (
                          <View style={[styles.checkPill, { backgroundColor: '#d97706' }]}>
                            <Check size={12} color="#ffffff" />
                          </View>
                        )}
                      </View>
                      <Text style={[styles.modalidadTitle, formModalidadGeneral === 'VERANO' && { color: '#b45309' }]}>
                        ☀️ Temporada Verano
                      </Text>
                      <Text style={styles.modalidadSub}>
                        Campaña vacacional. Asignado para la temporada Enero - Febrero.
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Lista de Sedes y Asignación Individual */}
                  <View style={{ marginTop: 18 }}>
                    <Text style={[styles.label, { marginTop: 0 }]}>
                      Sedes Asignadas ({Object.values(formSedes).filter((s) => s.selected).length} seleccionadas)
                    </Text>
                    <Text style={styles.sectionSub}>
                      Activa las sedes donde trabajará y ajusta su modalidad individual si aplica:
                    </Text>

                    {sedes.map((sede) => {
                      const state = formSedes[sede.id] || { selected: false, modalidad: formModalidadGeneral };
                      const isSelected = state.selected;
                      const isVerano = state.modalidad === 'VERANO';

                      return (
                        <View
                          key={sede.id}
                          style={[
                            styles.sedeAssignmentRow,
                            isSelected && (isVerano ? styles.sedeRowActiveVerano : styles.sedeRowActiveInmediato),
                          ]}
                        >
                          <View style={styles.sedeToggleArea}>
                            <TouchableOpacity
                              style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                              onPress={() => toggleSedeSelection(sede.id)}
                              activeOpacity={0.7}
                            >
                              <Building2
                                size={18}
                                color={isSelected ? (isVerano ? '#d97706' : '#2563eb') : '#94a3b8'}
                                style={{ marginRight: 10 }}
                              />
                              <View style={{ flex: 1 }}>
                                <Text style={[styles.switchLabel, isSelected && { fontWeight: '700' }]}>
                                  {sede.nombre}
                                </Text>
                                <Text style={styles.sedeStateHint}>
                                  {isSelected
                                    ? isVerano
                                      ? '☀️ Asignado para Verano'
                                      : '⚡ Asignado Inmediato'
                                    : 'No asignada'}
                                </Text>
                              </View>
                            </TouchableOpacity>
                            <Switch
                              value={isSelected}
                              onValueChange={() => toggleSedeSelection(sede.id)}
                              trackColor={{ false: '#e2e8f0', true: isVerano ? '#f59e0b' : '#2563eb' }}
                            />
                          </View>

                          {/* Selector de Modalidad Específica para esta Sede */}
                          {isSelected && (
                            <View style={styles.sedeModalitySelectorRow}>
                              <Text style={styles.sedeModalityLabel}>Modalidad en {sede.nombre}:</Text>
                              <View style={styles.sedeModalityPills}>
                                <TouchableOpacity
                                  style={[
                                    styles.pillBtn,
                                    !isVerano && styles.pillBtnActiveInmediato,
                                  ]}
                                  onPress={() => toggleSedeModalidad(sede.id, 'INMEDIATO')}
                                  activeOpacity={0.7}
                                >
                                  <Zap size={12} color={!isVerano ? '#ffffff' : '#2563eb'} />
                                  <Text style={[styles.pillBtnText, !isVerano && styles.pillBtnTextActive]}>
                                    Inmediato
                                  </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  style={[
                                    styles.pillBtn,
                                    isVerano && styles.pillBtnActiveVerano,
                                  ]}
                                  onPress={() => toggleSedeModalidad(sede.id, 'VERANO')}
                                  activeOpacity={0.7}
                                >
                                  <Sun size={12} color={isVerano ? '#ffffff' : '#d97706'} />
                                  <Text style={[styles.pillBtnText, isVerano && styles.pillBtnTextActive]}>
                                    Verano
                                  </Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : (
                <View style={styles.globalNoticeBox}>
                  <Text style={styles.globalNoticeText}>
                    ℹ️ Las cuentas de tipo <Text style={{ fontWeight: 'bold' }}>{formRol === 'CREADOR' ? 'Creador' : 'Gestor de Logística'}</Text> tienen acceso global a todas las sedes automáticamente.
                  </Text>
                </View>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.saveBtn} onPress={saveUser} disabled={saving} activeOpacity={0.85}>
                {saving ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <>
                    <Save color="white" size={20} />
                    <Text style={styles.saveBtnText}>
                      {editingUser ? 'Guardar Cambios' : 'Crear y Asignar Cuenta'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 16, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    gap: 10,
  },
  title: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  subtitle: { fontSize: 13, color: '#64748b', marginTop: 2 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563eb',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6,
    flexShrink: 0,
  },
  addBtnText: { color: 'white', fontWeight: 'bold', fontSize: 13 },
  bannerEntrevistas: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0f172a',
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: '#f59e0b',
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchBarInput: {
    flex: 1,
    fontSize: 14,
    color: '#0f172a',
    height: '100%',
  },
  tabsFilterScroll: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  filterTabChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: 'white',
    marginRight: 8,
  },
  filterTabChipActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  filterTabChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
  },
  filterTabChipTextActive: {
    color: '#ffffff',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: 'white',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 4,
    textAlign: 'center',
  },
  userCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  userInfo: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  userTexts: { flex: 1 },
  userNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 8,
  },
  userName: { fontSize: 16, fontWeight: '700', color: '#0f172a', flex: 1 },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, flexShrink: 0 },
  roleText: { fontSize: 10, fontWeight: 'bold' },
  userUsername: { fontSize: 13, color: '#64748b', marginTop: 1 },
  auxiliarMetaBox: {
    marginTop: 6,
  },
  modBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  modBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  sedesCountText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  sedesChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  sedeMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  sedeMiniPillIcon: {
    fontSize: 10,
  },
  sedeMiniPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  userSedes: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  roleSelector: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  roleOption: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    backgroundColor: 'white',
  },
  roleOptionEmoji: { fontSize: 20, marginBottom: 4 },
  roleOptionActiveCreator: { backgroundColor: '#d97706', borderColor: '#d97706' },
  roleOptionActiveLogistics: { backgroundColor: '#059669', borderColor: '#059669' },
  roleOptionActiveAuxiliar: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  roleOptionText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  roleOptionTextActive: { color: 'white' },
  roleExplanationBox: {
    backgroundColor: '#f8fafc',
    padding: 12,
    borderRadius: 12,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  roleExplanationText: { fontSize: 12, color: '#334155', lineHeight: 18 },
  modalContainer: { flex: 1, backgroundColor: '#f8fafc' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    backgroundColor: 'white',
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#0f172a' },
  modalScroll: { padding: 18, paddingBottom: 40 },
  label: { fontSize: 14, fontWeight: '600', color: '#475569', marginBottom: 6, marginTop: 14 },
  input: {
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: '#0f172a',
  },
  auxiliarConfigCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 16,
    marginTop: 18,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  sectionSub: { fontSize: 12, color: '#64748b', marginTop: 2, marginBottom: 12, lineHeight: 16 },
  modalidadGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  modalidadCard: {
    flex: 1,
    padding: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
  },
  modalidadCardActiveInmediato: {
    backgroundColor: '#eff6ff',
    borderColor: '#2563eb',
  },
  modalidadCardActiveVerano: {
    backgroundColor: '#fffbeb',
    borderColor: '#f59e0b',
  },
  modalidadIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkPill: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalidadTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 6,
  },
  modalidadSub: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
    lineHeight: 15,
  },
  sedeAssignmentRow: {
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    overflow: 'hidden',
  },
  sedeRowActiveInmediato: {
    backgroundColor: '#ffffff',
    borderColor: '#bfdbfe',
  },
  sedeRowActiveVerano: {
    backgroundColor: '#ffffff',
    borderColor: '#fde68a',
  },
  sedeToggleArea: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  switchLabel: { fontSize: 15, fontWeight: '600', color: '#1e293b' },
  sedeStateHint: { fontSize: 11, color: '#64748b', marginTop: 1 },
  sedeModalitySelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#f1f5f9',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  sedeModalityLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  sedeModalityPills: {
    flexDirection: 'row',
    gap: 6,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: 'white',
  },
  pillBtnActiveInmediato: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  pillBtnActiveVerano: {
    backgroundColor: '#d97706',
    borderColor: '#d97706',
  },
  pillBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  pillBtnTextActive: {
    color: 'white',
  },
  globalNoticeBox: {
    backgroundColor: '#eff6ff',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    marginTop: 18,
  },
  globalNoticeText: { fontSize: 13, color: '#1e40af', lineHeight: 18 },
  modalFooter: {
    padding: 16,
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  saveBtn: {
    backgroundColor: '#10b981',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    gap: 10,
  },
  saveBtnText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
});
