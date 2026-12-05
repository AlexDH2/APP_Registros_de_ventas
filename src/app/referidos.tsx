import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Linking,
  Modal,
  Share,
  Platform,
  useWindowDimensions,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ArrowLeft,
  UserPlus,
  Users,
  Phone,
  Search,
  MessageCircle,
  Check,
  X,
  RefreshCw,
  Download,
  Building2,
  CheckCircle2,
  User,
  PhoneCall,
  Trash2,
  Settings,
  Sparkles,
  ClipboardList,
  Clock,
} from 'lucide-react-native';
import { fonts } from '../theme';
import { useAppTheme } from '../context/ThemeContext';
import ModalAjustes from '../components/ModalAjustes';
import { supabase } from '../lib/supabase';
import { ReferidoAlumno, EstadoReferido } from '../types/referidos';
import {
  registrarReferido,
  listarReferidos,
  actualizarEstadoReferido,
  eliminarReferido,
  sincronizarReferidosOffline,
  calcularMetricasReferidos,
  exportarReferidosCSV,
} from '../lib/referidosService';

const DEPORTES_DISPONIBLES = [
  { id: 'Fútbol', label: '⚽ Fútbol', color: '#16a34a', bg: '#dcfce7' },
  { id: 'Vóley', label: '🏐 Vóley', color: '#2563eb', bg: '#dbeafe' },
  { id: 'Básquet', label: '🏀 Básquet', color: '#ea580c', bg: '#ffedd5' },
  { id: 'Psicomotricidad', label: '🤸 Psicomotricidad', color: '#9333ea', bg: '#f3e8ff' },
  { id: 'Artes Marciales', label: '🥋 Taekwondo / Marcial', color: '#dc2626', bg: '#fee2e2' },
  { id: 'Otro Taller', label: '🎨 Otro Taller', color: '#0891b2', bg: '#cffafe' },
];

const EDADES_RAPIDAS = ['4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16+'];

export default function ReferidosScreen() {
  const { theme, isDark } = useAppTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

  // Sesión y contexto
  const [colaboradorNombre, setColaboradorNombre] = useState<string>('Auxiliar');
  const [colaboradorRol, setColaboradorRol] = useState<string>('');
  const [sedeActivaNombre, setSedeActivaNombre] = useState<string>('');
  const [sedeActivaId, setSedeActivaId] = useState<number | null>(null);
  const [listaSedes, setListaSedes] = useState<{ id: number; nombre: string }[]>([]);

  // Pestaña activa ('FORMULARIO' | 'DIRECTORIO')
  const [activeTab, setActiveTab] = useState<'FORMULARIO' | 'DIRECTORIO'>('FORMULARIO');
  const [modalAjustesVisible, setModalAjustesVisible] = useState(false);

  // Estados del Formulario
  const [nombreAlumno, setNombreAlumno] = useState('');
  const [edadAlumno, setEdadAlumno] = useState('');
  const [nombreApoderado, setNombreApoderado] = useState('');
  const [telefonoReferencia, setTelefonoReferencia] = useState('');
  const [deporteInteresado, setDeporteInteresado] = useState('Fútbol');
  const [otroDeporteTexto, setOtroDeporteTexto] = useState('');
  const [notas, setNotas] = useState('');
  const [sedeSeleccionadaId, setSedeSeleccionadaId] = useState<number | null>(null);
  const [sedeSeleccionadaNombre, setSedeSeleccionadaNombre] = useState<string>('');
  const [guardando, setGuardando] = useState(false);

  // Modal de confirmación de éxito
  const [modalExitoVisible, setModalExitoVisible] = useState(false);
  const [ultimoReferidoGuardado, setUltimoReferidoGuardado] = useState<ReferidoAlumno | null>(null);

  // Estados del Directorio / Lista
  const [referidos, setReferidos] = useState<ReferidoAlumno[]>([]);
  const [loadingLista, setLoadingLista] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('TODOS');
  const [filtroDeporte, setFiltroDeporte] = useState<string>('TODOS');
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Modal para cambiar estado
  const [modalEstadoVisible, setModalEstadoVisible] = useState(false);
  const [referidoParaCambiar, setReferidoParaCambiar] = useState<ReferidoAlumno | null>(null);

  useFocusEffect(
    useCallback(() => {
      cargarContexto();
      cargarLista();
    }, [])
  );

  const cargarContexto = async () => {
    try {
      const uNombre = await AsyncStorage.getItem('usuario_nombre');
      const uRol = await AsyncStorage.getItem('usuario_rol');
      const sNombre = await AsyncStorage.getItem('sede_nombre');
      const sId = await AsyncStorage.getItem('sede_id');

      if (uNombre) setColaboradorNombre(uNombre);
      if (uRol) setColaboradorRol(uRol.toUpperCase());
      if (sNombre) {
        setSedeActivaNombre(sNombre);
        setSedeSeleccionadaNombre(sNombre);
      }
      if (sId) {
        const parsedId = parseInt(sId, 10);
        setSedeActivaId(parsedId);
        setSedeSeleccionadaId(parsedId);
      }

      // Cargar catálogo de sedes
      const { data } = await supabase.from('sedes').select('id, nombre').order('nombre');
      if (data) setListaSedes(data);
    } catch (e) {
      console.warn('Error al cargar contexto:', e);
    }
  };

  const cargarLista = async () => {
    try {
      setLoadingLista(true);
      const data = await listarReferidos({
        busqueda,
        estado: filtroEstado,
        deporte: filtroDeporte,
      });
      setReferidos(data);
    } catch (e) {
      console.warn('Error al cargar lista:', e);
    } finally {
      setLoadingLista(false);
    }
  };

  // Re-cargar lista cuando cambien los filtros
  useEffect(() => {
    cargarLista();
  }, [busqueda, filtroEstado, filtroDeporte]);

  const handleSincronizarOffline = async () => {
    try {
      setSyncingOffline(true);
      const res = await sincronizarReferidosOffline();
      if (res.sincronizados > 0) {
        Alert.alert(
          'Sincronización Exitosa',
          `Se subieron ${res.sincronizados} referidos a la nube en tiempo real.`
        );
      } else {
        Alert.alert('Al día', 'Todos los referidos están sincronizados con la nube.');
      }
      cargarLista();
    } catch {
      Alert.alert('Aviso', 'No se pudo sincronizar en este momento. Revisa tu conexión.');
    } finally {
      setSyncingOffline(false);
    }
  };

  const validarFormulario = (): boolean => {
    if (!nombreAlumno.trim()) {
      Alert.alert('Falta Información', 'Por favor ingresa el nombre completo del alumno.');
      return false;
    }
    if (!edadAlumno.trim()) {
      Alert.alert('Falta Información', 'Por favor ingresa o selecciona la edad del alumno.');
      return false;
    }
    if (!nombreApoderado.trim()) {
      Alert.alert('Falta Información', 'Por favor ingresa el nombre del apoderado (papá, mamá o tutor).');
      return false;
    }
    const cleanTel = telefonoReferencia.replace(/\D/g, '');
    if (!cleanTel || cleanTel.length < 7) {
      Alert.alert(
        'Teléfono Inválido',
        'Por favor ingresa un número de teléfono o celular válido (mínimo 7 u 9 dígitos).'
      );
      return false;
    }
    return true;
  };

  const handleGuardar = async () => {
    if (!validarFormulario()) return;

    setGuardando(true);
    try {
      const deporteFinal =
        deporteInteresado === 'Otro Taller' && otroDeporteTexto.trim()
          ? otroDeporteTexto.trim()
          : deporteInteresado;

      const resultado = await registrarReferido({
        nombre_alumno: nombreAlumno,
        edad_alumno: edadAlumno,
        nombre_apoderado: nombreApoderado,
        telefono_referencia: telefonoReferencia,
        deporte_interesado: deporteFinal,
        sede_id: sedeSeleccionadaId || sedeActivaId,
        sede_nombre: sedeSeleccionadaNombre || sedeActivaNombre || 'Sede General',
        auxiliar_nombre: colaboradorNombre,
        estado: 'PENDIENTE',
        notas: notas.trim() || undefined,
      });

      if (resultado.success) {
        setUltimoReferidoGuardado(resultado.data);
        setModalExitoVisible(true);
        cargarLista();
      }
    } catch (err: any) {
      Alert.alert('Error al guardar', err?.message || 'No se pudo registrar el referido.');
    } finally {
      setGuardando(false);
    }
  };

  const resetFormulario = () => {
    setNombreAlumno('');
    setEdadAlumno('');
    setNombreApoderado('');
    setTelefonoReferencia('');
    setDeporteInteresado('Fútbol');
    setOtroDeporteTexto('');
    setNotas('');
    setModalExitoVisible(false);
  };

  // Abrir WhatsApp con mensaje personalizado de contacto
  const abrirWhatsApp = (referido: ReferidoAlumno) => {
    const cleanPhone = referido.telefono_referencia.replace(/\D/g, '');
    const phoneWithCode = cleanPhone.startsWith('51') ? cleanPhone : `51${cleanPhone}`;
    const apoderado = referido.nombre_apoderado.trim();
    const alumno = referido.nombre_alumno.trim();
    const deporte = referido.deporte_interesado;
    const sede = referido.sede_nombre ? ` (${referido.sede_nombre})` : '';

    const mensaje = `¡Hola ${apoderado}! 👋 Te saludamos de la Academia Campeones Lima${sede}. Vimos tu interés en nuestras clases de ${deporte} para ${alumno} 🏅. ¿En qué horario te gustaría que asista a su clase de prueba gratuita?`;

    const url = `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(mensaje)}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Error', 'No se pudo abrir WhatsApp en este dispositivo.');
    });
  };

  // Llamar directamente al apoderado
  const llamarApoderado = (telefono: string) => {
    const cleanPhone = telefono.replace(/\D/g, '');
    Linking.openURL(`tel:${cleanPhone}`).catch(() => {
      Alert.alert('Error', 'No se pudo iniciar la llamada.');
    });
  };

  // Cambiar estado comercial
  const handleCambiarEstado = async (nuevoEstado: EstadoReferido) => {
    if (!referidoParaCambiar || !referidoParaCambiar.id) return;
    const ok = await actualizarEstadoReferido(referidoParaCambiar.id, nuevoEstado);
    if (ok) {
      setModalEstadoVisible(false);
      setReferidoParaCambiar(null);
      cargarLista();
    } else {
      Alert.alert('Error', 'No se pudo actualizar el estado.');
    }
  };

  // Confirmar eliminación
  const confirmarEliminar = (referido: ReferidoAlumno) => {
    Alert.alert(
      '¿Eliminar Referido?',
      `Se eliminará el registro de "${referido.nombre_alumno}". Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            if (referido.id) {
              await eliminarReferido(referido.id);
              cargarLista();
            }
          },
        },
      ]
    );
  };

  // Exportar a CSV / Excel
  const handleExportarCSV = async () => {
    if (referidos.length === 0) {
      return Alert.alert('Sin Datos', 'No hay referidos para exportar.');
    }

    const csvData = exportarReferidosCSV(referidos);

    if (Platform.OS === 'web') {
      try {
        const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute(
          'download',
          `referidos_campeones_lima_${new Date().toISOString().slice(0, 10)}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (e) {
        Alert.alert('Error', 'No se pudo descargar el archivo en la web.');
      }
    } else {
      try {
        await Share.share({
          message: csvData,
          title: 'Referidos_Campeones_Lima.csv',
        });
      } catch (e) {
        Alert.alert('Error', 'No se pudo compartir el archivo.');
      }
    }
  };

  // Métricas calculadas
  const metricas = useMemo(() => calcularMetricasReferidos(referidos), [referidos]);
  const tieneOffline = referidos.some((r) => r.isOffline);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Header */}
        <View style={[styles.topBar, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
          <View style={[styles.topBarInner, isDesktop && styles.topBarInnerDesktop]}>
            <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
              <ArrowLeft size={22} color={theme.text} />
            </TouchableOpacity>

            <View style={[styles.topBarCenter, { minWidth: 0 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.topBarTitle, { color: theme.text, flexShrink: 1 }]} numberOfLines={1}>Referidos & Prospectos</Text>
                <View style={[styles.headerTag, { flexShrink: 0 }]}>
                  <Text style={styles.headerTagText}>NUEVO</Text>
                </View>
              </View>
              <Text style={[styles.topBarSub, { color: theme.textMuted }]} numberOfLines={1}>
                {colaboradorNombre} • Sede: {sedeSeleccionadaNombre || sedeActivaNombre || 'General'}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {tieneOffline && (
                <TouchableOpacity
                  style={[styles.syncHeaderBtn, { backgroundColor: '#fef3c7', borderColor: '#f59e0b' }]}
                  onPress={handleSincronizarOffline}
                  disabled={syncingOffline}
                  activeOpacity={0.7}
                >
                  {syncingOffline ? (
                    <ActivityIndicator size="small" color="#d97706" />
                  ) : (
                    <>
                      <RefreshCw size={14} color="#d97706" />
                      <Text style={styles.syncHeaderBtnText}>Subir</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.refreshIconBtn}
                onPress={() => setModalAjustesVisible(true)}
                activeOpacity={0.7}
              >
                <Settings size={18} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Selector de Pestañas */}
        <View style={[styles.tabsRow, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
          <View style={[styles.tabsRowInner, isDesktop && styles.tabsRowInnerDesktop]}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'FORMULARIO' && { borderBottomColor: theme.primary }]}
              onPress={() => setActiveTab('FORMULARIO')}
            >
              <UserPlus size={16} color={activeTab === 'FORMULARIO' ? theme.primary : theme.textMuted} />
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'FORMULARIO' ? theme.primary : theme.textMuted },
                ]}
              >
                Anotar Referido
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'DIRECTORIO' && { borderBottomColor: theme.primary }]}
              onPress={() => {
                setActiveTab('DIRECTORIO');
                cargarLista();
              }}
            >
              <Users size={16} color={activeTab === 'DIRECTORIO' ? theme.primary : theme.textMuted} />
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'DIRECTORIO' ? theme.primary : theme.textMuted },
                ]}
              >
                Directorio ({referidos.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ========================================================================= */}
        {/* PESTAÑA 1: FORMULARIO DE CAPTACIÓN                                        */}
        {/* ========================================================================= */}
        {activeTab === 'FORMULARIO' && (
          <ScrollView
            contentContainerStyle={[styles.scrollContent, isDesktop && styles.scrollContentDesktop]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Banner Motivacional Deportivo */}
            <View style={[styles.heroBanner, { backgroundColor: isDark ? '#1e293b' : '#eff6ff', borderColor: '#bfdbfe' }]}>
              <View style={styles.heroIconBox}>
                <Sparkles size={24} color="#2563eb" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.heroTitle, { color: theme.text }]}>
                  Formulario de Captura de Alumnos
                </Text>
                <Text style={[styles.heroSubtitle, { color: theme.textMuted }]}>
                  Apunta a los padres de familia interesados en la sede para que el equipo comercial o tú puedan contactarlos para su clase de prueba.
                </Text>
              </View>
            </View>

            {/* Tarjeta Principal del Formulario */}
            <View style={[styles.formCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              
              {/* Campo 1: Nombre del Alumno */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>1. Nombre Completo del Alumno *</Text>
                  <Text style={styles.fieldRequired}>Obligatorio</Text>
                </View>
                <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <User size={18} color={theme.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: theme.text }]}
                    placeholder="Ej: Thiago Mateo Quispe Flores"
                    placeholderTextColor={theme.textMuted}
                    value={nombreAlumno}
                    onChangeText={setNombreAlumno}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              {/* Campo 2: Edad del Alumno */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>2. Edad del Alumno *</Text>
                  <Text style={styles.fieldRequired}>Obligatorio</Text>
                </View>
                
                {/* Selector rápido de edades comunes */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
                  {EDADES_RAPIDAS.map((edad) => {
                    const isSelected = edadAlumno === edad;
                    return (
                      <TouchableOpacity
                        key={edad}
                        style={[
                          styles.ageChip,
                          {
                            backgroundColor: isSelected ? theme.primary : theme.surface,
                            borderColor: isSelected ? theme.primary : theme.border,
                          },
                        ]}
                        onPress={() => setEdadAlumno(edad)}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.ageChipText,
                            { color: isSelected ? '#ffffff' : theme.text },
                          ]}
                        >
                          {edad} {edad === '16+' ? 'años' : 'años'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: theme.border, marginTop: 8 }]}>
                  <Clock size={18} color={theme.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: theme.text }]}
                    placeholder="O escribe la edad (Ej: 7 años)"
                    placeholderTextColor={theme.textMuted}
                    value={edadAlumno}
                    onChangeText={setEdadAlumno}
                    keyboardType="default"
                  />
                </View>
              </View>

              {/* Campo 3: Nombre del Apoderado */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>3. Apoderado / Tutor *</Text>
                  <Text style={styles.fieldHelper}>Mamá, Papá o Tutor</Text>
                </View>
                <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Users size={18} color={theme.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: theme.text }]}
                    placeholder="Ej: Rosa Flores (Mamá)"
                    placeholderTextColor={theme.textMuted}
                    value={nombreApoderado}
                    onChangeText={setNombreApoderado}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              {/* Campo 4: Teléfono de Referencia */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>4. Celular / Teléfono *</Text>
                  <Text style={styles.fieldRequired}>Para WhatsApp</Text>
                </View>
                <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Phone size={18} color={theme.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.textInput, { color: theme.text, fontSize: 16, fontFamily: fonts.semiBold }]}
                    placeholder="Ej: 987654321"
                    placeholderTextColor={theme.textMuted}
                    value={telefonoReferencia}
                    onChangeText={setTelefonoReferencia}
                    keyboardType="phone-pad"
                    maxLength={15}
                  />
                  {telefonoReferencia.replace(/\D/g, '').length >= 9 && (
                    <View style={styles.verifiedBadge}>
                      <Check size={14} color="#15803d" />
                    </View>
                  )}
                </View>
              </View>

              {/* Campo 5: Deporte o Taller Interesado */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>5. Deporte o Taller Interesado *</Text>
                  <Text style={styles.fieldRequired}>Selecciona uno</Text>
                </View>
                
                <View style={styles.sportsGrid}>
                  {DEPORTES_DISPONIBLES.map((dep) => {
                    const isSelected = deporteInteresado === dep.id;
                    return (
                      <TouchableOpacity
                        key={dep.id}
                        style={[
                          styles.sportCard,
                          {
                            backgroundColor: isSelected ? dep.bg : theme.surface,
                            borderColor: isSelected ? dep.color : theme.border,
                            borderWidth: isSelected ? 2 : 1,
                          },
                        ]}
                        onPress={() => setDeporteInteresado(dep.id)}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.sportCardText,
                            { color: isSelected ? dep.color : theme.text },
                            isSelected && { fontFamily: fonts.bold },
                          ]}
                        >
                          {dep.label}
                        </Text>
                        {isSelected && (
                          <View style={[styles.sportCheck, { backgroundColor: dep.color }]}>
                            <Check size={12} color="#ffffff" />
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {deporteInteresado === 'Otro Taller' && (
                  <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: theme.border, marginTop: 10 }]}>
                    <ClipboardList size={18} color={theme.textMuted} style={styles.inputIcon} />
                    <TextInput
                      style={[styles.textInput, { color: theme.text }]}
                      placeholder="Especifica el taller (Ej: Natación, Ajedrez, Baile)"
                      placeholderTextColor={theme.textMuted}
                      value={otroDeporteTexto}
                      onChangeText={setOtroDeporteTexto}
                    />
                  </View>
                )}
              </View>

              {/* Campo 6: Sede de Contacto */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>Sede de Captación</Text>
                  <Text style={styles.fieldHelper}>Auto-detectada</Text>
                </View>

                {listaSedes.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
                    {listaSedes.map((s) => {
                      const isSelected =
                        (sedeSeleccionadaId && sedeSeleccionadaId === s.id) ||
                        (!sedeSeleccionadaId && sedeActivaId === s.id);
                      return (
                        <TouchableOpacity
                          key={s.id}
                          style={[
                            styles.sedeChip,
                            {
                              backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                              borderColor: isSelected ? theme.primary : theme.border,
                            },
                          ]}
                          onPress={() => {
                            setSedeSeleccionadaId(s.id);
                            setSedeSeleccionadaNombre(s.nombre);
                          }}
                          activeOpacity={0.7}
                        >
                          <Building2
                            size={14}
                            color={isSelected ? theme.primary : theme.textMuted}
                            style={{ marginRight: 6 }}
                          />
                          <Text
                            style={[
                              styles.sedeChipText,
                              { color: isSelected ? theme.primary : theme.text },
                              isSelected && { fontFamily: fonts.bold },
                            ]}
                          >
                            {s.nombre}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : (
                  <View style={[styles.readonlyBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <Building2 size={16} color={theme.textMuted} style={{ marginRight: 8 }} />
                    <Text style={[styles.readonlyText, { color: theme.text }]}>
                      {sedeActivaNombre || 'Sede General'}
                    </Text>
                  </View>
                )}
              </View>

              {/* Campo 7: Notas u Observaciones (Opcional) */}
              <View style={styles.fieldGroup}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { color: theme.text }]}>Observaciones / Notas (Opcional)</Text>
                </View>
                <TextInput
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                  placeholder="Ej: Desea clase de prueba este sábado a las 10:00 am. Hermano de alumno actual."
                  placeholderTextColor={theme.textMuted}
                  value={notas}
                  onChangeText={setNotas}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                />
              </View>

              {/* Botón de Guardar Referido */}
              <TouchableOpacity
                style={[styles.btnGuardar, guardando && { opacity: 0.7 }]}
                onPress={handleGuardar}
                disabled={guardando}
                activeOpacity={0.85}
              >
                {guardando ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <UserPlus size={20} color="#ffffff" style={{ marginRight: 8 }} />
                    <Text style={styles.btnGuardarText}>Guardar Referido</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}

        {/* ========================================================================= */}
        {/* PESTAÑA 2: DIRECTORIO DE REFERIDOS                                        */}
        {/* ========================================================================= */}
        {activeTab === 'DIRECTORIO' && (
          <View style={[styles.directorioContainer, isDesktop && styles.directorioContainerDesktop]}>
            
            {/* Barra de Filtros y Búsqueda */}
            <View style={[styles.directorioHeaderCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              
              {/* Buscador */}
              <View style={[styles.searchBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Search size={18} color={theme.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={[styles.searchInput, { color: theme.text }]}
                  placeholder="Buscar por alumno, apoderado o teléfono..."
                  placeholderTextColor={theme.textMuted}
                  value={busqueda}
                  onChangeText={setBusqueda}
                />
                {busqueda.length > 0 && (
                  <TouchableOpacity onPress={() => setBusqueda('')}>
                    <X size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Filtro por Estado */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
                {[
                  { id: 'TODOS', label: `Todos (${metricas.total})` },
                  { id: 'PENDIENTE', label: `Pendientes (${metricas.pendientes})` },
                  { id: 'CONTACTADO', label: `Contactados (${metricas.contactados})` },
                  { id: 'MATRICULADO', label: `Matriculados (${metricas.matriculados})` },
                ].map((item) => {
                  const isSelected = filtroEstado === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: isSelected ? theme.primary : theme.surface,
                          borderColor: isSelected ? theme.primary : theme.border,
                        },
                      ]}
                      onPress={() => setFiltroEstado(item.id)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          { color: isSelected ? '#ffffff' : theme.text },
                          isSelected && { fontFamily: fonts.bold },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Filtro por Deporte */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.filterScroll, { marginBottom: 12 }]}>
                {[
                  { id: 'TODOS', label: 'Todos los deportes' },
                  ...DEPORTES_DISPONIBLES.map((d) => ({ id: d.id, label: d.label })),
                ].map((item) => {
                  const isSelected = filtroDeporte === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: isSelected ? '#7c3aed' : theme.surface,
                          borderColor: isSelected ? '#7c3aed' : theme.border,
                        },
                      ]}
                      onPress={() => setFiltroDeporte(item.id)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          { color: isSelected ? '#ffffff' : theme.text },
                          isSelected && { fontFamily: fonts.bold },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Botón Exportar CSV */}
              <View style={styles.actionsBar}>
                <TouchableOpacity
                  style={[styles.btnExportar, { backgroundColor: isDark ? '#064e3b' : '#ecfdf5', borderColor: '#10b981' }]}
                  onPress={handleExportarCSV}
                  activeOpacity={0.7}
                >
                  <Download size={15} color="#059669" style={{ marginRight: 6 }} />
                  <Text style={styles.btnExportarText}>Descargar Excel (CSV)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.refreshListBtn}
                  onPress={cargarLista}
                  disabled={loadingLista}
                >
                  {loadingLista ? (
                    <ActivityIndicator size="small" color={theme.primary} />
                  ) : (
                    <RefreshCw size={16} color={theme.textMuted} />
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Listado de Tarjetas */}
            {loadingLista && referidos.length === 0 ? (
              <View style={styles.centerLoading}>
                <ActivityIndicator size="large" color={theme.primary} />
                <Text style={[styles.loadingText, { color: theme.textMuted }]}>
                  Cargando referidos...
                </Text>
              </View>
            ) : referidos.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Users size={40} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>No se encontraron referidos</Text>
                <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>
                  {busqueda
                    ? 'No hay resultados que coincidan con la búsqueda.'
                    : 'Aún no se han anotado referidos. ¡Sé el primero en anotar uno en la pestaña de formulario!'}
                </Text>
                <TouchableOpacity
                  style={[styles.btnIrFormulario, { backgroundColor: theme.primary }]}
                  onPress={() => setActiveTab('FORMULARIO')}
                >
                  <UserPlus size={16} color="#ffffff" style={{ marginRight: 6 }} />
                  <Text style={styles.btnIrFormularioText}>Anotar Nuevo Referido</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ScrollView
                contentContainerStyle={styles.listaScroll}
                showsVerticalScrollIndicator={false}
              >
                {referidos.map((ref, index) => {
                  const estadoColor =
                    ref.estado === 'MATRICULADO'
                      ? '#16a34a'
                      : ref.estado === 'CONTACTADO'
                      ? '#2563eb'
                      : ref.estado === 'NO_INTERESADO'
                      ? '#dc2626'
                      : '#d97706';

                  const estadoBg =
                    ref.estado === 'MATRICULADO'
                      ? '#dcfce7'
                      : ref.estado === 'CONTACTADO'
                      ? '#dbeafe'
                      : ref.estado === 'NO_INTERESADO'
                      ? '#fee2e2'
                      : '#fef3c7';

                  return (
                    <View
                      key={ref.id ? String(ref.id) : `ref_${index}`}
                      style={[styles.referidoCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                    >
                      {/* Cabecera de la Tarjeta */}
                      <View style={styles.cardHeader}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <Text style={[styles.cardAlumnoNombre, { color: theme.text }]}>
                              {ref.nombre_alumno}
                            </Text>
                            <View style={[styles.badgeEdad, { backgroundColor: theme.primaryLight }]}>
                              <Text style={[styles.badgeEdadText, { color: theme.primary }]}>
                                {ref.edad_alumno} años
                              </Text>
                            </View>
                            {ref.isOffline && (
                              <View style={styles.badgeOffline}>
                                <Text style={styles.badgeOfflineText}>Cola Local</Text>
                              </View>
                            )}
                          </View>

                          <Text style={[styles.cardMeta, { color: theme.textMuted }]}>
                            {ref.sede_nombre || 'Sede General'} • Anotado por: {ref.auxiliar_nombre}
                            {ref.created_at ? ` • ${new Date(ref.created_at).toLocaleDateString('es-PE')}` : ''}
                          </Text>
                        </View>

                        {/* Botón de Estado */}
                        <TouchableOpacity
                          style={[styles.badgeEstado, { backgroundColor: estadoBg }]}
                          onPress={() => {
                            setReferidoParaCambiar(ref);
                            setModalEstadoVisible(true);
                          }}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.badgeEstadoText, { color: estadoColor }]}>
                            {ref.estado || 'PENDIENTE'} ▾
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {/* Cuerpo de la Tarjeta */}
                      <View style={[styles.cardBody, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                        <View style={styles.infoRow}>
                          <Text style={[styles.infoLabel, { color: theme.textMuted }]}>Taller / Deporte:</Text>
                          <Text style={[styles.infoVal, { color: theme.text, fontFamily: fonts.bold }]}>
                            {ref.deporte_interesado}
                          </Text>
                        </View>

                        <View style={styles.infoRow}>
                          <Text style={[styles.infoLabel, { color: theme.textMuted }]}>Apoderado:</Text>
                          <Text style={[styles.infoVal, { color: theme.text }]}>
                            {ref.nombre_apoderado}
                          </Text>
                        </View>

                        <View style={styles.infoRow}>
                          <Text style={[styles.infoLabel, { color: theme.textMuted }]}>Teléfono:</Text>
                          <Text style={[styles.infoVal, { color: theme.primary, fontFamily: fonts.semiBold }]}>
                            {ref.telefono_referencia}
                          </Text>
                        </View>

                        {ref.notas && (
                          <View style={styles.notasBox}>
                            <Text style={[styles.notasLabel, { color: theme.textMuted }]}>Notas:</Text>
                            <Text style={[styles.notasText, { color: theme.text }]}>{ref.notas}</Text>
                          </View>
                        )}
                      </View>

                      {/* Botones de Acción de Contacto */}
                      <View style={styles.cardActionsRow}>
                        <TouchableOpacity
                          style={[styles.btnActionWhatsApp, { backgroundColor: '#22c55e' }]}
                          onPress={() => abrirWhatsApp(ref)}
                          activeOpacity={0.8}
                        >
                          <MessageCircle size={16} color="#ffffff" style={{ marginRight: 6 }} />
                          <Text style={styles.btnActionText}>Enviar WhatsApp</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.btnActionCall, { backgroundColor: '#2563eb' }]}
                          onPress={() => llamarApoderado(ref.telefono_referencia)}
                          activeOpacity={0.8}
                        >
                          <PhoneCall size={16} color="#ffffff" style={{ marginRight: 6 }} />
                          <Text style={styles.btnActionText}>Llamar</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.btnActionDelete, { backgroundColor: theme.surface, borderColor: theme.border }]}
                          onPress={() => confirmarEliminar(ref)}
                          activeOpacity={0.7}
                        >
                          <Trash2 size={16} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* Modal de Éxito al Registrar */}
        <Modal
          visible={modalExitoVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setModalExitoVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
              <View style={styles.modalIconBox}>
                <CheckCircle2 size={44} color="#16a34a" />
              </View>
              <Text style={[styles.modalTitle, { color: theme.text }]}>¡Referido Registrado!</Text>
              <Text style={[styles.modalSubtitle, { color: theme.textMuted }]}>
                Los datos del alumno <Text style={{ fontFamily: fonts.bold, color: theme.text }}>{ultimoReferidoGuardado?.nombre_alumno}</Text> quedaron guardados correctamente.
              </Text>

              {ultimoReferidoGuardado && (
                <View style={[styles.modalSummaryBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Text style={[styles.modalSummaryItem, { color: theme.text }]}>
                    🏅 <Text style={{ fontFamily: fonts.semiBold }}>Deporte:</Text> {ultimoReferidoGuardado.deporte_interesado}
                  </Text>
                  <Text style={[styles.modalSummaryItem, { color: theme.text }]}>
                    👤 <Text style={{ fontFamily: fonts.semiBold }}>Apoderado:</Text> {ultimoReferidoGuardado.nombre_apoderado}
                  </Text>
                  <Text style={[styles.modalSummaryItem, { color: theme.text }]}>
                    📱 <Text style={{ fontFamily: fonts.semiBold }}>Teléfono:</Text> {ultimoReferidoGuardado.telefono_referencia}
                  </Text>
                </View>
              )}

              {/* Botón WhatsApp Inmediato */}
              <TouchableOpacity
                style={[styles.modalBtnWhatsApp, { backgroundColor: '#22c55e' }]}
                onPress={() => {
                  if (ultimoReferidoGuardado) abrirWhatsApp(ultimoReferidoGuardado);
                  resetFormulario();
                }}
                activeOpacity={0.85}
              >
                <MessageCircle size={18} color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={styles.modalBtnWhatsAppText}>Enviar WhatsApp de Bienvenida</Text>
              </TouchableOpacity>

              {/* Botón Anotar Otro */}
              <TouchableOpacity
                style={[styles.modalBtnContinuar, { backgroundColor: theme.primaryLight, borderColor: theme.border }]}
                onPress={resetFormulario}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnContinuarText, { color: theme.primary }]}>
                  + Anotar Otro Referido
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Modal para Cambiar Estado */}
        <Modal
          visible={modalEstadoVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setModalEstadoVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Cambiar Estado Comercial</Text>
              <Text style={[styles.modalSubtitle, { color: theme.textMuted }]}>
                Selecciona la situación actual de {referidoParaCambiar?.nombre_alumno}:
              </Text>

              <View style={{ gap: 8, marginVertical: 14 }}>
                {[
                  { id: 'PENDIENTE' as EstadoReferido, label: '⏳ Pendiente de contacto', color: '#d97706', bg: '#fef3c7' },
                  { id: 'CONTACTADO' as EstadoReferido, label: '📞 Ya contactado / En seguimiento', color: '#2563eb', bg: '#dbeafe' },
                  { id: 'MATRICULADO' as EstadoReferido, label: '🎉 Alumno Matriculado con éxito', color: '#16a34a', bg: '#dcfce7' },
                  { id: 'NO_INTERESADO' as EstadoReferido, label: '❌ No interesado / Declinó', color: '#dc2626', bg: '#fee2e2' },
                ].map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.modalEstadoOption,
                      {
                        backgroundColor: item.bg,
                        borderColor: item.color,
                        borderWidth: referidoParaCambiar?.estado === item.id ? 2 : 1,
                      },
                    ]}
                    onPress={() => handleCambiarEstado(item.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.modalEstadoOptionText, { color: item.color }]}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity
                style={[styles.modalBtnCerrar, { backgroundColor: theme.surface }]}
                onPress={() => setModalEstadoVisible(false)}
              >
                <Text style={[styles.modalBtnCerrarText, { color: theme.textMuted }]}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Modal de Ajustes Globales */}
        <ModalAjustes
          visible={modalAjustesVisible}
          onClose={() => setModalAjustesVisible(false)}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  topBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBarInnerDesktop: {
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  backBtn: {
    padding: 6,
    marginRight: 8,
  },
  topBarCenter: {
    flex: 1,
  },
  topBarTitle: {
    fontSize: 18,
    fontFamily: fonts.bold,
  },
  headerTag: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  headerTagText: {
    color: '#ffffff',
    fontSize: 10,
    fontFamily: fonts.bold,
  },
  topBarSub: {
    fontSize: 12,
    fontFamily: fonts.regular,
    marginTop: 1,
  },
  syncHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  syncHeaderBtnText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: '#d97706',
  },
  refreshIconBtn: {
    padding: 8,
    borderRadius: 8,
  },
  tabsRow: {
    borderBottomWidth: 1,
  },
  tabsRowInner: {
    flexDirection: 'row',
  },
  tabsRowInnerDesktop: {
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabBtnText: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  scrollContentDesktop: {
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  heroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#dbeafe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
  },
  heroSubtitle: {
    fontSize: 12,
    fontFamily: fonts.regular,
    lineHeight: 17,
    marginTop: 2,
  },
  formCard: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
  },
  fieldGroup: {
    marginBottom: 18,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  fieldRequired: {
    fontSize: 11,
    fontFamily: fonts.bold,
    color: '#2563eb',
  },
  fieldHelper: {
    fontSize: 11,
    fontFamily: fonts.regular,
    color: '#64748b',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 48,
  },
  inputIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: fonts.regular,
    height: '100%',
  },
  verifiedBadge: {
    backgroundColor: '#dcfce7',
    padding: 4,
    borderRadius: 12,
  },
  chipsScroll: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  ageChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 8,
  },
  ageChipText: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  sportsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    flexBasis: '48%',
    flexGrow: 1,
  },
  sportCardText: {
    fontSize: 13,
    fontFamily: fonts.medium,
  },
  sportCheck: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sedeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 8,
  },
  sedeChipText: {
    fontSize: 12,
    fontFamily: fonts.medium,
  },
  readonlyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  readonlyText: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  textArea: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 13,
    fontFamily: fonts.regular,
    minHeight: 70,
  },
  btnGuardar: {
    backgroundColor: '#2563eb',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 8,
    shadowColor: '#2563eb',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  btnGuardarText: {
    color: '#ffffff',
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  directorioContainer: {
    flex: 1,
    padding: 16,
  },
  directorioContainerDesktop: {
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  directorioHeaderCard: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: fonts.regular,
    height: '100%',
  },
  filterScroll: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: fonts.medium,
  },
  actionsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  btnExportar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  btnExportarText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: '#059669',
  },
  refreshListBtn: {
    padding: 6,
  },
  centerLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 13,
    fontFamily: fonts.regular,
    marginTop: 8,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: fonts.regular,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  btnIrFormulario: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 16,
  },
  btnIrFormularioText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  listaScroll: {
    paddingBottom: 30,
    gap: 12,
  },
  referidoCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardAlumnoNombre: {
    fontSize: 15,
    fontFamily: fonts.bold,
  },
  badgeEdad: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeEdadText: {
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  badgeOffline: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeOfflineText: {
    color: '#b45309',
    fontSize: 10,
    fontFamily: fonts.bold,
  },
  cardMeta: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginTop: 3,
  },
  badgeEstado: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeEstadoText: {
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  cardBody: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
    gap: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
    width: 105,
  },
  infoVal: {
    fontSize: 12,
    fontFamily: fonts.regular,
    flex: 1,
  },
  notasBox: {
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e2e8f0',
  },
  notasLabel: {
    fontSize: 11,
    fontFamily: fonts.medium,
  },
  notasText: {
    fontSize: 12,
    fontFamily: fonts.regular,
    fontStyle: 'italic',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  btnActionWhatsApp: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
  },
  btnActionCall: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
  },
  btnActionDelete: {
    padding: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  btnActionText: {
    color: '#ffffff',
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    padding: 24,
    borderRadius: 20,
    alignItems: 'center',
  },
  modalIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#dcfce7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 13,
    fontFamily: fonts.regular,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  modalSummaryBox: {
    width: '100%',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 14,
    gap: 4,
  },
  modalSummaryItem: {
    fontSize: 13,
    fontFamily: fonts.regular,
  },
  modalBtnWhatsApp: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    marginBottom: 10,
  },
  modalBtnWhatsAppText: {
    color: '#ffffff',
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  modalBtnContinuar: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  modalBtnContinuarText: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  modalEstadoOption: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  modalEstadoOptionText: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  modalBtnCerrar: {
    marginTop: 6,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  modalBtnCerrarText: {
    fontSize: 13,
    fontFamily: fonts.medium,
  },
});
