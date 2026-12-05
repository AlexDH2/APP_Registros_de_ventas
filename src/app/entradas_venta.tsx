import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  TextInput,
  Image,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Ticket,
  Users,
  Wallet,
  ArrowLeft,
  RefreshCw,
  X,
  Settings,
  QrCode,
  Copy,
  Check,
  FileSpreadsheet,
} from 'lucide-react-native';
import { fonts } from '../theme';
import { useAppTheme } from '../context/ThemeContext';
import ModalAjustes from '../components/ModalAjustes';
import {
  Evento,
  VentaEntrada,
  MetricasVentas,
  DatosEmisionEntrada,
  ResultadoEmision,
} from '../types/entradas';
import {
  fetchEventoActivo,
  fetchMetricasYVentas,
  emitirVentaEntradas,
  exportarVentasEventoAExcel,
  FormatoReporte,
} from '../lib/entradasService';
import { supabase } from '../lib/supabase';
import EventoHeaderCard from '../components/entradas/EventoHeaderCard';
import BoleteriaForm from '../components/entradas/BoleteriaForm';
import MisVentasTab from '../components/entradas/MisVentasTab';
import CuadreCajaTab from '../components/entradas/CuadreCajaTab';
import VentaExitosaModal from '../components/entradas/VentaExitosaModal';
import ModalVerComprobante from '../components/entradas/admin/ModalVerComprobante';
import { ModalDescargarReporte } from '../components/entradas/ModalDescargarReporte';

export default function EntradasVentaScreen() {
  const { theme } = useAppTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const [modalAjustesVisible, setModalAjustesVisible] = useState<boolean>(false);

  // Sesión y Colaborador
  const [colaboradorId, setColaboradorId] = useState<number | null>(null);
  const [colaboradorNombre, setColaboradorNombre] = useState<string>('Colaborador');
  const [usuarioRol, setUsuarioRol] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'VENTA' | 'HISTORIAL' | 'CUADRE'>('VENTA');

  // Datos en Vivo desde la Base de Datos
  const [evento, setEvento] = useState<Evento | null>(null);
  const [misVentas, setMisVentas] = useState<VentaEntrada[]>([]);
  const [todasVentas, setTodasVentas] = useState<VentaEntrada[]>([]);
  const [exportandoExcel, setExportandoExcel] = useState<boolean>(false);
  const [modalReporteVisible, setModalReporteVisible] = useState<boolean>(false);
  const [metricas, setMetricas] = useState<MetricasVentas>({
    misEntradas: 0,
    miTotal: 0,
    globalEntradas: 0,
    globalTotal: 0,
    aforoMaximo: null,
    entradasDisponibles: null,
  });

  // Estados de Carga y Concurrencia
  const [loading, setLoading] = useState<boolean>(true);
  const [procesando, setProcesando] = useState<boolean>(false);
  const isSavingRef = useRef<boolean>(false);

  // Modales
  const [resultadoModal, setResultadoModal] = useState<ResultadoEmision | null>(null);
  const [comprobanteUrlModal, setComprobanteUrlModal] = useState<string | null>(null);
  const [modalEditarNombreVisible, setModalEditarNombreVisible] = useState<boolean>(false);
  const [nuevoNombreInput, setNuevoNombreInput] = useState<string>('');
  const [modalQrPadres, setModalQrPadres] = useState<boolean>(false);
  const [urlCopiada, setUrlCopiada] = useState<boolean>(false);

  useFocusEffect(
    useCallback(() => {
      cargarDatos();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const cargarDatos = async () => {
    try {
      setLoading(true);

      const savedUserId = await AsyncStorage.getItem('usuario_id');
      const savedUserNombre = await AsyncStorage.getItem('usuario_nombre');
      const savedUserRol = await AsyncStorage.getItem('usuario_rol');
      if (savedUserId) setColaboradorId(parseInt(savedUserId, 10));
      if (savedUserNombre) setColaboradorNombre(savedUserNombre);

      let rolFinal = savedUserRol ? savedUserRol.toUpperCase().trim() : '';

      // Si no existe rol en almacenamiento local, consultar usuarios en Supabase para auto-sincronizar
      if (!rolFinal && (savedUserId || savedUserNombre)) {
        try {
          let q = supabase.from('usuarios').select('rol');
          if (savedUserId) {
            q = q.eq('id', parseInt(savedUserId, 10));
          } else if (savedUserNombre) {
            q = q.ilike('nombre_completo', savedUserNombre);
          }
          const { data: uData } = await q.maybeSingle();
          if (uData?.rol) {
            rolFinal = uData.rol.toUpperCase().trim();
            await AsyncStorage.setItem('usuario_rol', rolFinal);
          }
        } catch (e) {
          console.warn('No se pudo verificar rol en Supabase:', e);
        }
      }

      setUsuarioRol(rolFinal);
      if (rolFinal === 'AUXILIAR' && activeTab === 'CUADRE') {
        setActiveTab('VENTA');
      }

      const nombreActual = savedUserNombre || 'Colaborador';

      // 1. Obtener Evento Activo DIRECTAMENTE de la Base de Datos (Sin precios fijos en código)
      const ev = await fetchEventoActivo();
      setEvento(ev);

      if (ev) {
        // 2. Obtener Métricas y Ventas
        const { metricas: m, misVentas: mv, todasVentas: tv } = await fetchMetricasYVentas(
          ev.id,
          nombreActual,
          ev.aforo_maximo
        );
        setMetricas(m);
        setMisVentas(mv);
        setTodasVentas(tv || []);
      }
    } catch (e: any) {
      console.error('Error al cargar datos de entradas:', e);
      Alert.alert(
        'Aviso de Conexión',
        'No se pudo conectar con el módulo de entradas. Asegúrate de haber ejecutado el script SQL en Supabase.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEmitirVenta = async (datos: DatosEmisionEntrada) => {
    if (isSavingRef.current || procesando) return;
    try {
      isSavingRef.current = true;
      setProcesando(true);

      const resultado = await emitirVentaEntradas(datos);
      setResultadoModal(resultado);

      // Recargar métricas y ventas actualizadas desde la base de datos
      if (evento) {
        const { metricas: m, misVentas: mv, todasVentas: tv } = await fetchMetricasYVentas(
          evento.id,
          colaboradorNombre,
          evento.aforo_maximo
        );
        setMetricas(m);
        setMisVentas(mv);
        setTodasVentas(tv || []);
      }
    } catch (err: any) {
      Alert.alert('Error al emitir boletos', err.message || 'No se pudo registrar la venta.');
    } finally {
      setProcesando(false);
      isSavingRef.current = false;
    }
  };

  const handleCambiarNombreColaborador = () => {
    setNuevoNombreInput(colaboradorNombre === 'Colaborador' ? '' : colaboradorNombre);
    setModalEditarNombreVisible(true);
  };

  const handleGuardarNuevoNombre = async () => {
    if (nuevoNombreInput && nuevoNombreInput.trim()) {
      const limpio = nuevoNombreInput.trim();
      setColaboradorNombre(limpio);
      await AsyncStorage.setItem('usuario_nombre', limpio);
      if (evento) {
        const { metricas: m, misVentas: mv, todasVentas: tv } = await fetchMetricasYVentas(
          evento.id,
          limpio,
          evento.aforo_maximo
        );
        setMetricas(m);
        setMisVentas(mv);
        setTodasVentas(tv || []);
      }
    }
    setModalEditarNombreVisible(false);
  };

  const handleAbrirModalReporte = () => {
    if (!evento) {
      Alert.alert('Aviso', 'No hay un evento activo seleccionado.');
      return;
    }
    const listaParaExportar = todasVentas.length > 0 ? todasVentas : misVentas;
    if (listaParaExportar.length === 0) {
      Alert.alert('Sin Ventas', 'Aún no hay ventas registradas para este evento.');
      return;
    }
    setModalReporteVisible(true);
  };

  const handleDescargarFormato = async (formato: FormatoReporte) => {
    if (!evento) return;
    const listaParaExportar = todasVentas.length > 0 ? todasVentas : misVentas;
    setExportandoExcel(true);
    try {
      await exportarVentasEventoAExcel(evento, listaParaExportar, formato);
      setModalReporteVisible(false);
    } catch (err: any) {
      console.error('Error al exportar reporte:', err);
      Alert.alert('Error', err?.message || 'No se pudo generar el archivo.');
    } finally {
      setExportandoExcel(false);
    }
  };

  const puedeVerCuadre = Boolean(
    usuarioRol &&
    usuarioRol !== 'AUXILIAR' &&
    (usuarioRol === 'CREADOR' || usuarioRol === 'ADMIN' || usuarioRol === 'LOGISTICA')
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header Superior */}
        <View style={[styles.topBar, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
          <View style={[styles.topBarInner, isDesktop && styles.topBarInnerDesktop]}>
            <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
              <ArrowLeft size={22} color={theme.text} />
            </TouchableOpacity>

            <TouchableOpacity style={[styles.topBarCenter, { minWidth: 0 }]} onPress={handleCambiarNombreColaborador}>
              <Text style={[styles.topBarTitle, { color: theme.text, flexShrink: 1 }]} numberOfLines={1}>Venta de Entradas</Text>
              <Text style={[styles.topBarSub, { color: theme.textMuted }]} numberOfLines={1}>
                Colaborador: {colaboradorNombre} ✎
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <TouchableOpacity
                style={[
                  styles.excelHeaderBtn,
                  (exportandoExcel || loading) && { opacity: 0.7 },
                ]}
                onPress={handleAbrirModalReporte}
                disabled={exportandoExcel || loading}
                activeOpacity={0.8}
              >
                {exportandoExcel ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <FileSpreadsheet size={15} color="#ffffff" />
                    <Text style={styles.excelHeaderBtnText}>{isDesktop ? 'Descargar Reporte' : 'Reporte'}</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.qrHeaderBtn,
                  { backgroundColor: theme.primaryLight, borderColor: theme.border },
                ]}
                onPress={() => setModalQrPadres(true)}
                activeOpacity={0.7}
              >
                <QrCode size={15} color={theme.primary} />
                <Text style={[styles.qrHeaderBtnText, { color: theme.primary }]}>QR Fila</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.refreshIconBtn} onPress={cargarDatos} disabled={loading}>
                {loading ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <RefreshCw size={18} color={theme.textMuted} />
                )}
              </TouchableOpacity>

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

        {/* Tarjeta de Información del Evento (Extraída de BD) */}
        <View style={[styles.desktopMaxWidthWrapper, isDesktop && styles.desktopMaxWidthWrapperActive]}>
          <EventoHeaderCard
            evento={evento}
            metricas={metricas}
            theme={theme}
            onRefresh={cargarDatos}
            loading={loading}
            isDesktop={isDesktop}
          />
        </View>

        {/* Selector de Pestañas (Tabs) */}
        <View style={[styles.tabsRow, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
          <View style={[styles.tabsRowInner, isDesktop && styles.tabsRowInnerDesktop]}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'VENTA' && { borderBottomColor: theme.primary }]}
              onPress={() => setActiveTab('VENTA')}
            >
              <Ticket size={16} color={activeTab === 'VENTA' ? theme.primary : theme.textMuted} />
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'VENTA' ? theme.primary : theme.textMuted },
                ]}
              >
                Boletería
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'HISTORIAL' && { borderBottomColor: theme.primary }]}
              onPress={() => setActiveTab('HISTORIAL')}
            >
              <Users size={16} color={activeTab === 'HISTORIAL' ? theme.primary : theme.textMuted} />
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'HISTORIAL' ? theme.primary : theme.textMuted },
                ]}
              >
                Mis Ventas ({misVentas.length})
              </Text>
            </TouchableOpacity>

            {puedeVerCuadre && (
              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'CUADRE' && { borderBottomColor: theme.primary }]}
                onPress={() => setActiveTab('CUADRE')}
              >
                <Wallet size={16} color={activeTab === 'CUADRE' ? theme.primary : theme.textMuted} />
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: activeTab === 'CUADRE' ? theme.primary : theme.textMuted },
                  ]}
                >
                  Mi Cuadre
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Contenido de la Pestaña Activa */}
        {activeTab === 'VENTA' && (
          <ScrollView
            contentContainerStyle={[styles.scrollContent, isDesktop && styles.scrollContentDesktop]}
            keyboardShouldPersistTaps="handled"
          >
            {evento ? (
              <BoleteriaForm
                evento={evento}
                colaboradorId={colaboradorId}
                colaboradorNombre={colaboradorNombre}
                theme={theme}
                procesando={procesando}
                onEmitir={handleEmitirVenta}
                isDesktop={isDesktop}
              />
            ) : (
              <View style={styles.noEventoBox}>
                <Text style={[styles.noEventoText, { color: theme.textMuted }]}>
                  Espera a que el Administrador active un evento en la base de datos para comenzar a
                  vender entradas.
                </Text>
              </View>
            )}
          </ScrollView>
        )}

        {activeTab === 'HISTORIAL' && (
          <View style={[styles.desktopMaxWidthWrapper, isDesktop && styles.desktopMaxWidthWrapperActive, { flex: 1 }]}>
            <MisVentasTab
              ventas={misVentas}
              loading={loading}
              onRefresh={cargarDatos}
              onVerComprobante={setComprobanteUrlModal}
              onExportarExcel={handleAbrirModalReporte}
              theme={theme}
              isDesktop={isDesktop}
            />
          </View>
        )}

        {activeTab === 'CUADRE' && puedeVerCuadre && evento && (
          <View style={[styles.desktopMaxWidthWrapper, isDesktop && styles.desktopMaxWidthWrapperActive, { flex: 1 }]}>
            <CuadreCajaTab
              evento={evento}
              colaboradorNombre={colaboradorNombre}
              misVentas={misVentas}
              theme={theme}
              isDesktop={isDesktop}
            />
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Modal para Elegir Formato de Reporte (Excel o Google Sheets) */}
      <ModalDescargarReporte
        visible={modalReporteVisible}
        onClose={() => setModalReporteVisible(false)}
        onSeleccionarFormato={handleDescargarFormato}
        cargando={exportandoExcel}
        totalEntradas={(todasVentas.length > 0 ? todasVentas : misVentas).filter((v) => v.estado !== 'ANULADA').reduce((acc, v) => acc + (Number(v.cantidad) || 1), 0)}
      />

      {/* Modal de Éxito al Emitir Ticket */}
      <VentaExitosaModal
        visible={!!resultadoModal}
        venta={resultadoModal}
        evento={evento}
        theme={theme}
        onClose={() => setResultadoModal(null)}
      />

      {/* Modal de Ver Foto de Comprobante */}
      <ModalVerComprobante
        visible={!!comprobanteUrlModal}
        imageUrl={comprobanteUrlModal}
        onClose={() => setComprobanteUrlModal(null)}
      />

      {/* Modal Identificación de Colaborador (100% Android & iOS) */}
      <Modal
        visible={modalEditarNombreVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalEditarNombreVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.modalTopRow}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Identificación de Colaborador
              </Text>
              <TouchableOpacity
                onPress={() => setModalEditarNombreVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={18} color={theme.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.modalSub, { color: theme.textMuted }]}>
              Indica tu nombre o puesto para registrar tus ventas y cuadre (ej: Rosario - Puerta Norte):
            </Text>

            <TextInput
              style={[
                styles.nombreInput,
                {
                  backgroundColor: theme.background,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
              value={nuevoNombreInput}
              onChangeText={setNuevoNombreInput}
              placeholder="Nombre o puesto..."
              placeholderTextColor={theme.textMuted}
              autoFocus
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtnCancel, { borderColor: theme.border }]}
                onPress={() => setModalEditarNombreVisible(false)}
              >
                <Text style={[styles.modalBtnCancelText, { color: theme.text }]}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalBtnConfirm, { backgroundColor: theme.primary }]}
                onPress={handleGuardarNuevoNombre}
              >
                <Text style={styles.modalBtnConfirmText}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      {/* Modal Ajustes & Selector de Tema */}
      <ModalAjustes
        visible={modalAjustesVisible}
        onClose={() => setModalAjustesVisible(false)}
      />

      {/* Modal QR para Padres en Fila */}
      <Modal
        visible={modalQrPadres}
        transparent
        animationType="fade"
        onRequestClose={() => setModalQrPadres(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: theme.card, borderColor: theme.border, maxWidth: 380 }]}>
            <View style={styles.modalTopRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <QrCode size={20} color={theme.primary} />
                <Text style={[styles.modalTitle, { color: theme.text }]}>
                  QR para Padres en Fila
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setModalQrPadres(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={theme.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.modalSub, { color: theme.textMuted, marginTop: 4, marginBottom: 12 }]}>
              Los padres escanean este QR con su cámara para registrar sus datos y generar su código de atención:
            </Text>

            {/* Código QR grande para escanear */}
            <View style={{ alignItems: 'center', backgroundColor: '#ffffff', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 12 }}>
              <Image
                source={{
                  uri: `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=8&data=${encodeURIComponent(
                    'https://web-entradas.vercel.app'
                  )}`,
                }}
                style={{ width: 220, height: 220, borderRadius: 8 }}
                resizeMode="contain"
              />
              <Text style={{ fontSize: 11, fontFamily: fonts.regular, color: '#64748b', marginTop: 8 }}>
                https://web-entradas.vercel.app
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[
                  styles.modalBtnCancel,
                  { borderColor: theme.border, flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
                ]}
                onPress={() => {
                  const url = 'https://web-entradas.vercel.app';
                  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
                    navigator.clipboard.writeText(url);
                    setUrlCopiada(true);
                    setTimeout(() => setUrlCopiada(false), 2000);
                  } else {
                    Alert.alert('Enlace Web', url);
                  }
                }}
              >
                {urlCopiada ? <Check size={14} color="#16a34a" /> : <Copy size={14} color={theme.text} />}
                <Text style={[styles.modalBtnCancelText, { color: urlCopiada ? '#16a34a' : theme.text }]}>
                  {urlCopiada ? '¡Copiado!' : 'Copiar Link'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalBtnConfirm, { backgroundColor: theme.primary, flex: 1 }]}
                onPress={() => setModalQrPadres(false)}
              >
                <Text style={styles.modalBtnConfirmText}>Cerrar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    width: '100%',
  },
  topBarInnerDesktop: {
    maxWidth: 1200,
    alignSelf: 'center',
  },
  desktopMaxWidthWrapper: {
    width: '100%',
  },
  desktopMaxWidthWrapperActive: {
    maxWidth: 1200,
    alignSelf: 'center',
  },
  tabsRowInner: {
    flexDirection: 'row',
    width: '100%',
  },
  tabsRowInnerDesktop: {
    maxWidth: 1200,
    alignSelf: 'center',
  },
  backBtn: {
    padding: 6,
    marginRight: 6,
  },
  topBarCenter: {
    flex: 1,
  },
  topBarTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  topBarSub: {
    fontSize: 11,
    fontFamily: fonts.regular,
  },
  refreshIconBtn: {
    padding: 8,
  },
  excelHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#16a34a',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  excelHeaderBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  qrHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  qrHeaderBtnText: {
    fontSize: 11,
    fontFamily: fonts.semiBold,
  },
  tabsRow: {
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 6,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnText: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },
  scrollContent: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  scrollContentDesktop: {
    maxWidth: 1200,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingBottom: 48,
  },
  noEventoBox: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noEventoText: {
    fontSize: 13,
    fontFamily: fonts.regular,
    textAlign: 'center',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalBox: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    gap: 12,
  },
  modalTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
  },
  nombreInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: fonts.medium,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalBtnCancel: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnCancelText: {
    fontSize: 13,
    fontFamily: fonts.medium,
  },
  modalBtnConfirm: {
    flex: 1.4,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnConfirmText: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: '#ffffff',
  },
});
