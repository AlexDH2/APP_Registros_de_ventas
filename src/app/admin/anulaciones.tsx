import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { CheckCircle, XCircle, AlertTriangle } from 'lucide-react-native';
import { appAlert } from '../../lib/alert';
import { useRequireRole } from '../../lib/auth';
import { useAppTheme } from '../../context/ThemeContext';
import { fonts } from '../../theme';

export default function AdminAnulacionesScreen() {
  const { authorized } = useRequireRole(['CREADOR', 'ADMIN'], 'Esta pantalla es exclusiva para el Administrador.');
  const { theme, isDark } = useAppTheme();
  const [solicitudes, setSolicitudes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<number | null>(null);

  useEffect(() => {
    if (authorized) {
      loadData();
    }
  }, [authorized]);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('anulaciones')
        .select(`
          id, motivo, estado, fecha_solicitud,
          usuarios (nombre_completo),
          ventas (id, monto, descripcion, agua_vendida, gatorade_vendida, sede_id, estado)
        `)
        .order('fecha_solicitud', { ascending: false });

      if (error) throw error;
      setSolicitudes(data || []);
    } catch {
      appAlert('Error', 'No se pudieron cargar las solicitudes');
    } finally {
      setLoading(false);
    }
  };

  const procesarSolicitud = async (solicitud: any, accion: 'APROBADA' | 'RECHAZADA') => {
    setProcessing(solicitud.id);
    try {
      if (accion === 'APROBADA') {
        // 1. Marcar venta como ANULADA y asegurar motivo
        try {
          await supabase.from('ventas').update({ 
            estado: 'ANULADA',
            motivo_anulacion: solicitud.motivo
          }).eq('id', solicitud.ventas.id);
        } catch {
          await supabase.from('ventas').update({ estado: 'ANULADA' }).eq('id', solicitud.ventas.id);
        }
        
        // 2. Devolver inventario a la sede (garantiza que la anulación no disminuya material)
        const cantAgua = Number(solicitud.ventas.agua_vendida) || 0;
        const cantGat = Number(solicitud.ventas.gatorade_vendida) || 0;

        if (cantAgua > 0 || cantGat > 0) {
          const { data: inv } = await supabase
            .from('inventario_bebidas')
            .select('*')
            .eq('sede_id', solicitud.ventas.sede_id)
            .maybeSingle();

          if (inv) {
            await supabase.from('inventario_bebidas').update({
              agua_cantidad: inv.agua_cantidad + cantAgua,
              gatorade_cantidad: inv.gatorade_cantidad + cantGat
            }).eq('id', inv.id);
          }
        }
      } else {
        // Si el Administrador la rechaza, la venta vuelve a estado COMPLETADA
        await supabase.from('ventas').update({ estado: 'COMPLETADA' }).eq('id', solicitud.ventas.id);
      }

      // 3. Actualizar estado de la solicitud
      const { error: updErr } = await supabase.from('anulaciones').update({ estado: accion }).eq('id', solicitud.id);
      if (updErr) throw updErr;

      // Actualizar estado local inmediatamente para evitar sensación de botón congelado
      setSolicitudes((prev) =>
        prev.map((s) => (s.id === solicitud.id ? { ...s, estado: accion } : s))
      );

      const mensaje = accion === 'APROBADA'
        ? `✅ Solicitud APROBADA.\n\nLa venta pasó a estado ANULADA (no suma a ganancias) y se reintegraron las bebidas al inventario de la sede.`
        : `Solicitud RECHAZADA.\n\nLa venta se mantiene activa en estado COMPLETADA.`;

      appAlert('Auditoría de Ventas', mensaje);
      await loadData();
    } catch {
      appAlert('Error', 'Ocurrió un problema procesando la solicitud');
    } finally {
      setProcessing(null);
    }
  };

  if (authorized === null) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const renderItem = ({ item }: { item: any }) => (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 }]}>
      <View style={styles.cardHeader}>
        <Text style={[styles.vendedorText, { color: theme.text }]}>{item.usuarios?.nombre_completo || 'Vendedor'}</Text>
        <View style={[styles.badge, item.estado === 'PENDIENTE' ? styles.badgePendiente : (item.estado === 'APROBADA' ? styles.badgeAprobada : styles.badgeRechazada)]}>
          <Text style={styles.badgeText}>{item.estado}</Text>
        </View>
      </View>
      
      <Text style={[styles.motivoLabel, { color: theme.textMuted }]}>Motivo del vendedor:</Text>
      <Text style={[styles.motivoText, { color: theme.text }]}>"{item.motivo}"</Text>

      <View style={[styles.ventaBox, { backgroundColor: isDark ? '#0f172a' : '#f8fafc', borderColor: theme.border }]}>
        <Text style={[styles.ventaTitle, { color: theme.textMuted }]}>Venta a anular:</Text>
        <Text style={[styles.ventaDesc, { color: theme.text }]}>{item.ventas?.descripcion}</Text>
        <Text style={styles.ventaTotal}>S/ {Number(item.ventas?.monto || 0).toFixed(2)}</Text>
      </View>

      {item.estado === 'PENDIENTE' && (
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.btn, styles.btnReject, processing === item.id && { opacity: 0.7 }]} onPress={() => procesarSolicitud(item, 'RECHAZADA')} disabled={processing === item.id}>
            {processing === item.id ? <ActivityIndicator color="#ef4444" /> : <XCircle color="#ef4444" size={20} />}
            <Text style={styles.btnRejectText}>Rechazar</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.btnApprove, processing === item.id && { opacity: 0.7 }]} onPress={() => procesarSolicitud(item, 'APROBADA')} disabled={processing === item.id}>
            {processing === item.id ? <ActivityIndicator color="white" /> : <CheckCircle color="white" size={20} />}
            <Text style={styles.btnApproveText}>Aprobar y Devolver</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Auditoría de Ventas</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>Solicitudes de anulación</Text>
      </View>

      {loading ? <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 50 }} /> : (
        <FlatList
          data={solicitudes}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={styles.list}
          renderItem={renderItem}
          ListEmptyComponent={
            <View style={styles.empty}>
              <AlertTriangle color={theme.textMuted} size={50} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>No hay solicitudes de anulación.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 20, maxWidth: 800, width: '100%', alignSelf: 'center' },
  title: { fontSize: 26, fontFamily: fonts.extraBold },
  subtitle: { fontSize: 15, fontFamily: fonts.regular },
  list: { padding: 20, maxWidth: 800, width: '100%', alignSelf: 'center' },
  card: { padding: 20, borderRadius: 16, marginBottom: 15, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 5, elevation: 2 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  vendedorText: { fontSize: 16, fontFamily: fonts.bold },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgePendiente: { backgroundColor: '#fef3c7' },
  badgeAprobada: { backgroundColor: '#dcfce7' },
  badgeRechazada: { backgroundColor: '#fee2e2' },
  badgeText: { fontSize: 12, fontFamily: fonts.bold, color: '#475569' },
  motivoLabel: { fontSize: 12, fontFamily: fonts.bold, textTransform: 'uppercase' },
  motivoText: { fontSize: 15, fontFamily: fonts.regular, fontStyle: 'italic', marginBottom: 15, marginTop: 5 },
  ventaBox: { padding: 15, borderRadius: 12, borderWidth: 1, marginBottom: 15 },
  ventaTitle: { fontSize: 12, fontFamily: fonts.bold, marginBottom: 5 },
  ventaDesc: { fontSize: 14, fontFamily: fonts.regular, marginBottom: 5 },
  ventaTotal: { fontSize: 18, fontFamily: fonts.bold, color: '#ef4444' },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', padding: 12, borderRadius: 12, gap: 5 },
  btnReject: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca' },
  btnRejectText: { color: '#ef4444', fontFamily: fonts.bold },
  btnApprove: { backgroundColor: '#10b981' },
  btnApproveText: { color: 'white', fontFamily: fonts.bold },
  empty: { alignItems: 'center', marginTop: 50 },
  emptyText: { marginTop: 10, fontSize: 16, fontFamily: fonts.regular }
});
