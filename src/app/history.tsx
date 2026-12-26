import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity, Linking, Modal, TextInput, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Clock, Smartphone, User, FileText, Image as ImageIcon, XCircle, RefreshCw, CheckCircle, AlertCircle } from 'lucide-react-native';
import { appAlert } from '../lib/alert';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme';

type Venta = {
  id: number;
  fecha: string;
  monto: number;
  descripcion: string;
  vendedor: string;
  metodo_pago: string;
  url_captura: string;
  estado: string; // 'COMPLETADA' | 'SOLICITADA_ANULACION' | 'ANULADA'
  motivo_anulacion?: string;
  agua_vendida?: number;
  gatorade_vendida?: number;
  sede_id?: number;
  anulaciones?: { motivo: string; estado: string }[] | { motivo: string; estado: string };
};

export default function HistoryScreen() {
  const { theme, isDark } = useAppTheme();
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [loading, setLoading] = useState(true);
  const [precios, setPrecios] = useState({ agua: 2, gatorade: 3 });
  const [swappingId, setSwappingId] = useState<number | null>(null);

  // Filtros
  const [metodoFiltro, setMetodoFiltro] = useState<string>('Todos');
  const [soloHoy, setSoloHoy] = useState<boolean>(false);
  
  // Modal de anulación
  const [ventaAnular, setVentaAnular] = useState<Venta | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [solicitando, setSolicitando] = useState(false);

  const fetchHistory = async () => {
    setLoading(true);
    try {
      const savedSedeId = await AsyncStorage.getItem('sede_id');
      const sedeId = parseInt(savedSedeId || '0');

      // Precios configurados
      const { data: config } = await supabase
        .from('configuracion_precios')
        .select('precio_agua, precio_gatorade')
        .limit(1)
        .maybeSingle();
      if (config) setPrecios({ agua: config.precio_agua, gatorade: config.precio_gatorade });

      // Cargar ventas de la sede incluyendo posibles anulaciones vinculadas
      let dataVentas: any[] = [];
      const { data, error } = await supabase
        .from('ventas')
        .select('*, anulaciones(motivo, estado)')
        .eq('sede_id', sedeId)
        .order('fecha', { ascending: false })
        .limit(100);

      if (error) {
        // Fallback si la relación de clave foránea requiere select básico
        const { data: fallbackData, error: fbError } = await supabase
          .from('ventas')
          .select('*')
          .eq('sede_id', sedeId)
          .order('fecha', { ascending: false })
          .limit(100);
        if (fbError) throw fbError;
        dataVentas = fallbackData || [];
      } else {
        dataVentas = data || [];
      }

      setVentas(dataVentas);
    } catch {
      appAlert('Error', 'No se pudo cargar el historial');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const openImage = (url: string) => {
    if(url) Linking.openURL(url).catch(() => appAlert('Error', 'No se pudo abrir la imagen'));
  };

  const solicitarCambioProducto = (venta: Venta, direccion: 'agua_a_gatorade' | 'gatorade_a_agua') => {
    const diff = (precios.gatorade || 3) - (precios.agua || 2);
    if (direccion === 'agua_a_gatorade') {
      appAlert(
        '¿Cambiar Agua por Gatorade?',
        `El alumno devuelve el Agua y se lleva un Gatorade.\n\n• Cobrar al alumno: +S/ ${diff.toFixed(2)} en efectivo\n• Inventario sede: +1 Agua / -1 Gatorade`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: `Confirmar (+S/ ${diff.toFixed(2)})`,
            onPress: () => ejecutarCambioProducto(venta, 'agua_a_gatorade'),
          },
        ]
      );
    } else {
      appAlert(
        '¿Cambiar Gatorade por Agua?',
        `El alumno devuelve el Gatorade y se lleva un Agua.\n\n• Devolver al alumno: S/ ${diff.toFixed(2)}\n• Inventario sede: -1 Agua / +1 Gatorade`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: `Confirmar (Devolver S/ ${diff.toFixed(2)})`,
            onPress: () => ejecutarCambioProducto(venta, 'gatorade_a_agua'),
          },
        ]
      );
    }
  };

  const ejecutarCambioProducto = async (venta: Venta, direccion: 'agua_a_gatorade' | 'gatorade_a_agua') => {
    setSwappingId(venta.id);
    try {
      const savedSedeId = await AsyncStorage.getItem('sede_id');
      const sedeId = venta.sede_id || parseInt(savedSedeId || '0');

      const { data: inv, error: invErr } = await supabase
        .from('inventario_bebidas')
        .select('*')
        .eq('sede_id', sedeId)
        .maybeSingle();

      if (invErr || !inv) {
        return appAlert('Error', 'No se pudo obtener el inventario de la sede.');
      }

      const diff = (precios.gatorade || 3) - (precios.agua || 2);

      if (direccion === 'agua_a_gatorade') {
        if (inv.gatorade_cantidad <= 0) {
          return appAlert('Stock Agotado', 'No queda Gatorade en stock en esta sede para realizar el cambio.');
        }

        const nuevoAgua = Math.max(0, (venta.agua_vendida || 0) - 1);
        const nuevoGatorade = (venta.gatorade_vendida || 0) + 1;
        const nuevoMonto = Number(venta.monto) + diff;
        const nuevaDesc = `${venta.descripcion || 'Venta'} | 🔄 Cambio: Agua ➔ Gatorade (+S/ ${diff.toFixed(2)})`;

        const { error: vErr } = await supabase
          .from('ventas')
          .update({
            agua_vendida: nuevoAgua,
            gatorade_vendida: nuevoGatorade,
            monto: nuevoMonto,
            descripcion: nuevaDesc,
          })
          .eq('id', venta.id);

        if (vErr) throw vErr;

        await supabase
          .from('inventario_bebidas')
          .update({
            agua_cantidad: inv.agua_cantidad + 1,
            gatorade_cantidad: Math.max(0, inv.gatorade_cantidad - 1),
          })
          .eq('id', inv.id);

        appAlert(
          '¡Cambio Realizado!',
          `✅ Se ajustó el inventario (+1 Agua, -1 Gatorade).\n\n💵 COBRASTE S/ ${diff.toFixed(2)} ADICIONAL AL ALUMNO.`
        );
      } else {
        if (inv.agua_cantidad <= 0) {
          return appAlert('Stock Agotado', 'No queda Agua en stock en esta sede para realizar el cambio.');
        }

        const nuevoAgua = (venta.agua_vendida || 0) + 1;
        const nuevoGatorade = Math.max(0, (venta.gatorade_vendida || 0) - 1);
        const nuevoMonto = Math.max(0, Number(venta.monto) - diff);
        const nuevaDesc = `${venta.descripcion || 'Venta'} | 🔄 Cambio: Gatorade ➔ Agua (-S/ ${diff.toFixed(2)})`;

        const { error: vErr } = await supabase
          .from('ventas')
          .update({
            agua_vendida: nuevoAgua,
            gatorade_vendida: nuevoGatorade,
            monto: nuevoMonto,
            descripcion: nuevaDesc,
          })
          .eq('id', venta.id);

        if (vErr) throw vErr;

        await supabase
          .from('inventario_bebidas')
          .update({
            agua_cantidad: Math.max(0, inv.agua_cantidad - 1),
            gatorade_cantidad: inv.gatorade_cantidad + 1,
          })
          .eq('id', inv.id);

        appAlert(
          '¡Cambio Realizado!',
          `✅ Se ajustó el inventario (-1 Agua, +1 Gatorade).\n\n💵 DEVUELVE S/ ${diff.toFixed(2)} AL ALUMNO.`
        );
      }

      fetchHistory();
    } catch (err: any) {
      appAlert('Error', err.message || 'No se pudo realizar el cambio');
    } finally {
      setSwappingId(null);
    }
  };

  const solicitarAnulacion = async () => {
    const cleanMotivo = motivoAnulacion.trim();
    if (!cleanMotivo) return appAlert('Aviso', 'Escribe el motivo de la anulación');
    setSolicitando(true);
    try {
      const usuarioIdStr = await AsyncStorage.getItem('usuario_id');
      const usuarioId = parseInt(usuarioIdStr || '0');

      // 1. Insertar solicitud en anulaciones
      const { error: anulError } = await supabase.from('anulaciones').insert([{
        venta_id: ventaAnular?.id,
        usuario_solicitante_id: usuarioId,
        motivo: cleanMotivo,
        estado: 'PENDIENTE'
      }]);

      if (anulError && anulError.code === '23505') {
        throw new Error('Esta venta ya tiene una solicitud de anulación pendiente.');
      } else if (anulError) {
        throw anulError;
      }

      // 2. Actualizar estado de la venta a SOLICITADA_ANULACION y guardar el motivo
      try {
        await supabase
          .from('ventas')
          .update({
            estado: 'SOLICITADA_ANULACION',
            motivo_anulacion: cleanMotivo
          })
          .eq('id', ventaAnular?.id);
      } catch {
        await supabase
          .from('ventas')
          .update({ estado: 'SOLICITADA_ANULACION' })
          .eq('id', ventaAnular?.id);
      }

      appAlert(
        'Solicitud Enviada', 
        '✅ Se registró la solicitud de anulación (Estado: Solicitud de Anulación Creada).\n\nEl Administrador la revisará para confirmar la anulación.'
      );
      setVentaAnular(null);
      setMotivoAnulacion('');
      fetchHistory();
    } catch (e: any) {
      appAlert('Error', e.message || 'No se pudo enviar la solicitud de anulación');
    } finally {
      setSolicitando(false);
    }
  };

  const getMotivo = (item: Venta): string => {
    if (item.motivo_anulacion) return item.motivo_anulacion;
    if (Array.isArray(item.anulaciones) && item.anulaciones.length > 0) {
      return item.anulaciones[0]?.motivo || '';
    }
    if (item.anulaciones && typeof item.anulaciones === 'object') {
      return (item.anulaciones as any).motivo || '';
    }
    return '';
  };

  const hoyStr = new Date().toDateString();
  const ventasFiltradas = ventas.filter((v) => {
    const matchMetodo = metodoFiltro === 'Todos' || v.metodo_pago === metodoFiltro;
    const matchHoy = !soloHoy || new Date(v.fecha).toDateString() === hoyStr;
    return matchMetodo && matchHoy;
  });

  const renderItem = ({ item }: { item: Venta }) => {
    const isAnulada = item.estado === 'ANULADA';
    const isSolicitada = item.estado === 'SOLICITADA_ANULACION';
    const isCompletada = !isAnulada && !isSolicitada;
    const motivoTexto = getMotivo(item);
    const diff = Math.abs((precios.gatorade || 3) - (precios.agua || 2));
    const diffLabel = Number.isInteger(diff) ? diff.toString() : diff.toFixed(2);

    return (
      <View style={[
        styles.card,
        { backgroundColor: theme.card, borderColor: theme.border },
        isAnulada && [styles.cardAnulada, { backgroundColor: isDark ? '#1e1b24' : '#f8fafc', borderColor: isDark ? '#991b1b' : '#fca5a5' }],
        isSolicitada && [styles.cardSolicitada, { backgroundColor: isDark ? '#272013' : '#fffdf5', borderColor: isDark ? '#b45309' : '#fde68a' }],
      ]}>
        
        {/* Cabecera de la tarjeta: Estado y Monto */}
        <View style={styles.cardHeader}>
          <View style={styles.headerLeftCol}>
            <View style={[styles.timeBadge, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}>
              <Clock color={theme.textMuted} size={13} />
              <Text style={[styles.timeText, { color: theme.textMuted }]}>
                {new Date(item.fecha).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
              </Text>
            </View>

            {/* Badges de los 3 Estados */}
            {isAnulada && (
              <View style={[styles.badgeAnulada, isDark && { backgroundColor: '#450a0a' }]}>
                <XCircle color={isDark ? '#fca5a5' : '#b91c1c'} size={12} />
                <Text style={[styles.badgeAnuladaText, isDark && { color: '#fecaca' }]}>VENTA ANULADA</Text>
              </View>
            )}

            {isSolicitada && (
              <View style={[styles.badgeSolicitada, isDark && { backgroundColor: '#451a03' }]}>
                <Clock color={isDark ? '#fcd34d' : '#b45309'} size={12} />
                <Text style={[styles.badgeSolicitadaText, isDark && { color: '#fde68a' }]}>SOLICITUD DE ANULACIÓN CREADA</Text>
              </View>
            )}

            {isCompletada && (
              <View style={[styles.badgeCompletada, isDark && { backgroundColor: '#064e3b' }]}>
                <CheckCircle color={isDark ? '#6ee7b7' : '#15803d'} size={12} />
                <Text style={[styles.badgeCompletadaText, isDark && { color: '#a7f3d0' }]}>VENTA REALIZADA</Text>
              </View>
            )}
          </View>

          {/* Visualización del Monto */}
          <View style={styles.headerRightCol}>
            <Text style={[
              styles.monto,
              isAnulada && styles.montoAnulada,
              isSolicitada && styles.montoSolicitada
            ]}>
              S/ {Number(item.monto || 0).toFixed(2)}
            </Text>
            {isAnulada && (
              <Text style={styles.montoSubAnulada}>S/ 0.00 neto</Text>
            )}
          </View>
        </View>

        {/* Motivo escrito para Solicitadas y Anuladas */}
        {isAnulada && (
          <View style={[
            styles.motivoBoxAnulada,
            isDark && { backgroundColor: '#450a0a55', borderColor: '#7f1d1d' },
          ]}>
            <View style={styles.motivoHeaderRow}>
              <XCircle color="#ef4444" size={15} />
              <Text style={[styles.motivoTitleAnulada, isDark && { color: '#fca5a5' }]}>Motivo de la anulación:</Text>
            </View>
            <Text style={[styles.motivoTextAnulada, isDark && { color: '#fecaca' }]}>"{motivoTexto || 'Sin motivo registrado'}"</Text>
            <Text style={[styles.motivoNeutralidadNote, isDark && { color: '#fca5a5' }]}>
              ℹ️ Venta anulada: no incrementa ganancias ni disminuye material.
            </Text>
          </View>
        )}

        {isSolicitada && (
          <View style={[
            styles.motivoBoxSolicitada,
            isDark && { backgroundColor: '#451a0355', borderColor: '#78350f' },
          ]}>
            <View style={styles.motivoHeaderRow}>
              <AlertCircle color="#d97706" size={15} />
              <Text style={[styles.motivoTitleSolicitada, isDark && { color: '#fcd34d' }]}>Motivo de solicitud:</Text>
            </View>
            <Text style={[styles.motivoTextSolicitada, isDark && { color: '#fde68a' }]}>"{motivoTexto || 'Esperando revisión'}"</Text>
            <Text style={[styles.motivoSolicitadaNote, isDark && { color: '#fcd34d' }]}>
              ⏳ En revisión por administración para confirmar anulación.
            </Text>
          </View>
        )}

        {/* Descripción de productos */}
        <Text style={[styles.descripcion, { color: theme.text }, isAnulada && { color: theme.textMuted }]}>
          {item.descripcion}
        </Text>

        {/* Metadatos (Vendedor y Método de Pago) */}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <User color={theme.textMuted} size={15} />
            <Text style={[styles.metaText, { color: theme.textMuted }]}>{item.vendedor}</Text>
          </View>
          <View style={styles.metaItem}>
            <Smartphone color={theme.textMuted} size={15} />
            <Text style={[styles.metaText, { color: theme.textMuted }]}>{item.metodo_pago}</Text>
          </View>
        </View>

        {/* Fila de Acciones */}
        <View style={styles.actionsRow}>
          {item.url_captura && (
            <TouchableOpacity
              style={[styles.imageButton, isDark && { backgroundColor: '#1e3a8a33' }]}
              onPress={() => openImage(item.url_captura)}
            >
              <ImageIcon color={isDark ? '#60a5fa' : '#2563eb'} size={15} />
              <Text style={[styles.imageButtonText, isDark && { color: '#93c5fd' }]}>Comprobante</Text>
            </TouchableOpacity>
          )}

          {/* Botones de cambio rápido (Solo si la venta está REALIZADA) */}
          {isCompletada && (item.agua_vendida || 0) > 0 && (
            <TouchableOpacity 
              style={[
                styles.swapButtonGatorade,
                isDark && { backgroundColor: '#451a0355', borderColor: '#92400e' },
                swappingId === item.id && { opacity: 0.5 },
              ]}
              onPress={() => solicitarCambioProducto(item, 'agua_a_gatorade')}
              disabled={swappingId === item.id}
              activeOpacity={0.7}
            >
              <RefreshCw color="#d97706" size={13} />
              <Text style={[styles.swapButtonTextGatorade, isDark && { color: '#fbbf24' }]}>
                A Gatorade (+S/ {diffLabel})
              </Text>
            </TouchableOpacity>
          )}

          {isCompletada && (item.gatorade_vendida || 0) > 0 && (
            <TouchableOpacity 
              style={[
                styles.swapButtonAgua,
                isDark && { backgroundColor: '#0c4a6e55', borderColor: '#0369a1' },
                swappingId === item.id && { opacity: 0.5 },
              ]}
              onPress={() => solicitarCambioProducto(item, 'gatorade_a_agua')}
              disabled={swappingId === item.id}
              activeOpacity={0.7}
            >
              <RefreshCw color="#0284c7" size={13} />
              <Text style={[styles.swapButtonTextAgua, isDark && { color: '#38bdf8' }]}>
                A Agua (-S/ {diffLabel})
              </Text>
            </TouchableOpacity>
          )}

          {/* Botón para solicitar anulación (Solo disponible si está REALIZADA) */}
          {isCompletada && (
            <TouchableOpacity 
              style={[styles.anularButton, isDark && { backgroundColor: '#450a0a55', borderColor: '#7f1d1d' }]} 
              onPress={() => setVentaAnular(item)}
              activeOpacity={0.7}
            >
              <XCircle color="#ef4444" size={16} />
              <Text style={styles.anularButtonText}>Anular</Text>
            </TouchableOpacity>
          )}

          {/* Estado Informativo si ya está solicitada */}
          {isSolicitada && (
            <View style={[styles.statusWaitBadge, isDark && { backgroundColor: '#451a03' }]}>
              <Clock color={isDark ? '#fcd34d' : '#b45309'} size={14} />
              <Text style={[styles.statusWaitText, isDark && { color: '#fde68a' }]}>Pendiente Admin</Text>
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Historial de Ventas</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          {ventasFiltradas.length} registros {soloHoy ? 'de hoy' : 'recientes'}
        </Text>
      </View>

      <View style={styles.filtersContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersScroll}>
          <TouchableOpacity
            style={[
              styles.filterBadge,
              { backgroundColor: theme.card, borderColor: theme.border },
              soloHoy && styles.filterBadgeActive,
            ]}
            onPress={() => setSoloHoy((prev) => !prev)}
          >
            <Text style={[styles.filterText, { color: theme.textMuted }, soloHoy && styles.filterTextActive]}>
              {soloHoy ? 'Hoy ✓' : 'Solo Hoy'}
            </Text>
          </TouchableOpacity>
          {['Todos', 'Efectivo', 'Yape', 'Plin', 'Transferencia'].map(metodo => (
            <TouchableOpacity 
              key={metodo} 
              style={[
                styles.filterBadge,
                { backgroundColor: theme.card, borderColor: theme.border },
                metodoFiltro === metodo && styles.filterBadgeActive,
              ]}
              onPress={() => setMetodoFiltro(metodo)}
            >
              <Text style={[styles.filterText, { color: theme.textMuted }, metodoFiltro === metodo && styles.filterTextActive]}>{metodo}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={ventasFiltradas}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.list}
          renderItem={renderItem}
          ListEmptyComponent={
            <View style={styles.centerEmpty}>
              <FileText color={theme.textMuted} size={60} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>No hay ventas registradas</Text>
            </View>
          }
        />
      )}

      {/* Modal Solicitud de Anulación */}
      <Modal visible={!!ventaAnular} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Solicitar Anulación de Venta</Text>
            <Text style={[styles.modalSubtitle, { color: theme.textMuted }]}>
              Se enviará la solicitud con el motivo detallado al Administrador para su aprobación.
            </Text>
            
            <TextInput
              style={[styles.motivoInput, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
              placeholder="Escribe el motivo del error (ej. Cobro duplicado, Alumno no tenía saldo)..."
              placeholderTextColor={theme.textMuted}
              value={motivoAnulacion}
              onChangeText={setMotivoAnulacion}
              multiline
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.btnCancel, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}
                onPress={() => { setVentaAnular(null); setMotivoAnulacion(''); }}
              >
                <Text style={[styles.btnCancelText, { color: theme.textMuted }]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnSubmit} onPress={solicitarAnulacion} disabled={solicitando}>
                {solicitando ? <ActivityIndicator color="white" /> : <Text style={styles.btnSubmitText}>Crear Solicitud</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: { padding: 20, paddingBottom: 10 },
  title: { fontSize: 28, fontFamily: fonts.extraBold, color: '#0f172a' },
  subtitle: { fontSize: 15, fontFamily: fonts.regular, color: '#64748b', marginTop: 5 },
  
  filtersContainer: { paddingHorizontal: 20, marginBottom: 10 },
  filtersScroll: { flexDirection: 'row' },
  filterBadge: { backgroundColor: 'white', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 20, marginRight: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  filterBadgeActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  filterText: { color: '#64748b', fontFamily: fonts.semiBold },
  filterTextActive: { color: 'white' },

  list: { padding: 20 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  centerEmpty: { alignItems: 'center', marginTop: 60 },
  emptyText: { color: '#94a3b8', fontSize: 16, fontFamily: fonts.medium, marginTop: 15 },
  
  card: { backgroundColor: 'white', padding: 18, borderRadius: 16, marginBottom: 15, shadowColor: '#64748b', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10, elevation: 2, borderWidth: 1, borderColor: '#e2e8f0' },
  cardAnulada: { backgroundColor: '#f8fafc', borderColor: '#fca5a5', opacity: 0.95 },
  cardSolicitada: { backgroundColor: '#fffdf5', borderColor: '#fde68a' },

  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  headerLeftCol: { gap: 6 },
  headerRightCol: { alignItems: 'flex-end' },
  
  timeBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f1f5f9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, gap: 5, alignSelf: 'flex-start' },
  timeText: { color: '#64748b', fontSize: 12, fontFamily: fonts.semiBold },
  
  badgeCompletada: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#dcfce7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, alignSelf: 'flex-start' },
  badgeCompletadaText: { color: '#15803d', fontSize: 11, fontFamily: fonts.bold },
  
  badgeSolicitada: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fef3c7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, alignSelf: 'flex-start' },
  badgeSolicitadaText: { color: '#b45309', fontSize: 11, fontFamily: fonts.bold },

  badgeAnulada: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fee2e2', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, alignSelf: 'flex-start' },
  badgeAnuladaText: { color: '#b91c1c', fontSize: 11, fontFamily: fonts.bold },

  monto: { fontSize: 20, fontFamily: fonts.extraBold, color: '#10b981' },
  montoSolicitada: { fontSize: 20, fontFamily: fonts.extraBold, color: '#d97706' },
  montoSubAnulada: { fontSize: 11, color: '#ef4444', fontFamily: fonts.semiBold, marginTop: 2 },
  montoAnulada: { fontSize: 18, fontFamily: fonts.extraBold, color: '#94a3b8', textDecorationLine: 'line-through' },

  // Cajas de Motivo
  motivoBoxAnulada: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 12, padding: 12, marginBottom: 12 },
  motivoBoxSolicitada: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fef3c7', borderRadius: 12, padding: 12, marginBottom: 12 },
  motivoHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  motivoTitleAnulada: { fontSize: 12, fontFamily: fonts.bold, color: '#b91c1c' },
  motivoTitleSolicitada: { fontSize: 12, fontFamily: fonts.bold, color: '#b45309' },
  motivoTextAnulada: { fontSize: 14, color: '#475569', fontStyle: 'italic', marginBottom: 4 },
  motivoTextSolicitada: { fontSize: 14, color: '#475569', fontStyle: 'italic', marginBottom: 4 },
  motivoNeutralidadNote: { fontSize: 11, color: '#991b1b', fontFamily: fonts.semiBold },
  motivoSolicitadaNote: { fontSize: 11, color: '#92400e', fontFamily: fonts.medium },

  descripcion: { fontSize: 15, color: '#334155', fontFamily: fonts.medium, marginBottom: 12 },
  descripcionAnulada: { color: '#64748b' },
  metaRow: { flexDirection: 'row', gap: 15, marginBottom: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { color: '#64748b', fontSize: 13, fontFamily: fonts.regular },
  
  actionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  imageButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#eff6ff', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, gap: 6 },
  imageButtonText: { color: '#2563eb', fontFamily: fonts.bold, fontSize: 12 },
  anularButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, gap: 5 },
  anularButtonText: { color: '#ef4444', fontFamily: fonts.bold, fontSize: 12 },
  statusWaitBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fef3c7', paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, gap: 5 },
  statusWaitText: { color: '#b45309', fontFamily: fonts.bold, fontSize: 12 },

  swapButtonGatorade: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fef3c7',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 5,
  },
  swapButtonTextGatorade: {
    color: '#b45309',
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  swapButtonAgua: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f9ff',
    borderWidth: 1,
    borderColor: '#e0f2fe',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 5,
  },
  swapButtonTextAgua: {
    color: '#0369a1',
    fontFamily: fonts.bold,
    fontSize: 11,
  },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#ffffff', padding: 25, borderRadius: 24, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.2, shadowRadius: 20, elevation: 5 },
  modalTitle: { fontSize: 20, fontFamily: fonts.bold, color: '#0f172a', marginBottom: 5 },
  modalSubtitle: { fontSize: 14, fontFamily: fonts.regular, color: '#64748b', marginBottom: 18 },
  motivoInput: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 15, height: 100, textAlignVertical: 'top', fontSize: 15, fontFamily: fonts.regular, marginBottom: 20 },
  modalButtons: { flexDirection: 'row', gap: 10 },
  btnCancel: { flex: 1, padding: 14, backgroundColor: '#f1f5f9', borderRadius: 12, alignItems: 'center' },
  btnCancelText: { color: '#64748b', fontFamily: fonts.bold },
  btnSubmit: { flex: 1, padding: 14, backgroundColor: '#ef4444', borderRadius: 12, alignItems: 'center' },
  btnSubmitText: { color: 'white', fontFamily: fonts.bold }
});
