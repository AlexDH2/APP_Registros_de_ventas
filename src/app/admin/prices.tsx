import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { Save, Droplets, Zap, ArrowLeft } from 'lucide-react-native';
import { router } from 'expo-router';
import { appAlert } from '../../lib/alert';
import { useRequireRole } from '../../lib/auth';
import { useAppTheme } from '../../context/ThemeContext';
import { fonts } from '../../theme';

export default function EditPricesScreen() {
  const { authorized } = useRequireRole(['CREADOR', 'ADMIN'], 'Esta pantalla es exclusiva para el Creador.');
  const { theme, isDark } = useAppTheme();
  const [precioAgua, setPrecioAgua] = useState('');
  const [precioGatorade, setPrecioGatorade] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (authorized) {
      loadPrices();
    }
  }, [authorized]);

  const loadPrices = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('configuracion_precios').select('*').eq('id', 1).maybeSingle();
    if (!error && data) {
      setPrecioAgua(data.precio_agua.toString());
      setPrecioGatorade(data.precio_gatorade.toString());
    } else if (error) {
      appAlert('Error', 'No se pudieron cargar los precios');
    }
    setLoading(false);
  };

  const savePrices = async () => {
    const aguaNum = parseFloat(precioAgua);
    const gatoradeNum = parseFloat(precioGatorade);
    if (!precioAgua || !precioGatorade || isNaN(aguaNum) || isNaN(gatoradeNum) || aguaNum <= 0 || gatoradeNum <= 0) {
      return appAlert('Aviso', 'Ingresa precios válidos mayores a cero para ambos productos');
    }
    
    setSaving(true);
    try {
      const { error } = await supabase
        .from('configuracion_precios')
        .update({
          precio_agua: aguaNum,
          precio_gatorade: gatoradeNum
        })
        .eq('id', 1);

      if (error) throw error;
      appAlert('Éxito', 'Precios actualizados para todas las sedes.');
    } catch (e: any) {
      appAlert('Error', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (authorized === null || loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color="#f59e0b" />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <TouchableOpacity
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin/dashboard'))}
              style={{ padding: 8, borderRadius: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }}
            >
              <ArrowLeft color={theme.text} size={20} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: theme.text, flexShrink: 1 }]}>Configurar Precios</Text>
          </View>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>Estos precios aplicarán a todas las nuevas ventas.</Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 }]}>
          <View style={styles.inputRow}>
            <View style={[styles.iconBoxAgua, { backgroundColor: isDark ? '#082f49' : '#e0f2fe' }]}>
              <Droplets color="#0ea5e9" size={24} />
            </View>
            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.textMuted }]}>Precio Agua Mineral (S/)</Text>
              <TextInput
                style={[styles.input, { color: theme.text, borderBottomColor: theme.border }]}
                value={precioAgua}
                onChangeText={setPrecioAgua}
                keyboardType="decimal-pad"
              />
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.inputRow}>
            <View style={[styles.iconBoxGatorade, { backgroundColor: isDark ? '#451a03' : '#fef3c7' }]}>
              <Zap color="#d97706" size={24} />
            </View>
            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.textMuted }]}>Precio Gatorade (S/)</Text>
              <TextInput
                style={[styles.input, { color: theme.text, borderBottomColor: theme.border }]}
                value={precioGatorade}
                onChangeText={setPrecioGatorade}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
        </View>

        <TouchableOpacity 
          style={[styles.saveBtn, saving && styles.saveBtnDisabled]} 
          onPress={savePrices}
          disabled={saving}
        >
          {saving ? <ActivityIndicator color="white" /> : <Save color="white" size={24} />}
          <Text style={styles.saveBtnText}>Guardar Cambios</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 20, maxWidth: 680, width: '100%', alignSelf: 'center' },
  header: { marginBottom: 24 },
  title: { fontSize: 26, fontFamily: fonts.extraBold },
  subtitle: { fontSize: 14, fontFamily: fonts.regular, marginTop: 4 },
  card: { borderRadius: 20, padding: 20, shadowColor: '#64748b', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 4, marginBottom: 26 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  iconBoxAgua: { width: 50, height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
  iconBoxGatorade: { width: 50, height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
  inputContainer: { flex: 1 },
  label: { fontSize: 13, fontFamily: fonts.bold, marginBottom: 5 },
  input: { fontSize: 22, fontFamily: fonts.extraBold, borderBottomWidth: 1, paddingVertical: 5 },
  divider: { height: 1, marginVertical: 20 },
  saveBtn: { backgroundColor: '#f59e0b', flexDirection: 'row', padding: 18, borderRadius: 16, justifyContent: 'center', alignItems: 'center', gap: 10, shadowColor: '#f59e0b', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 4 },
  saveBtnDisabled: { opacity: 0.7 },
  saveBtnText: { color: 'white', fontSize: 17, fontFamily: fonts.bold }
});
