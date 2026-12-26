import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { supabase, decrementarStockSedeSafe } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { decode } from 'base64-arraybuffer';
import { Camera, CheckCircle2, Droplets, Zap, Building2, Smartphone, CircleDollarSign, Image as ImageIcon, Trash2 } from 'lucide-react-native';
import { saveOfflineSale } from '../lib/offlineSync';
import { appAlert } from '../lib/alert';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme';

export default function SaleScreen() {
  const { theme, isDark } = useAppTheme();
  const [metodoPago, setMetodoPago] = useState<'Yape' | 'Plin' | 'Transferencia' | 'Efectivo' | null>(null);
  const [banco, setBanco] = useState<'BCP' | 'BBVA' | 'Scotiabank' | 'Interbank' | null>(null);
  
  const [pagoCliente, setPagoCliente] = useState('');
  
  const [aguaVendida, setAguaVendida] = useState(0);
  const [gatoradeVendida, setGatoradeVendida] = useState(0);
  const [image, setImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [saving, setSaving] = useState(false);
  const isSavingRef = useRef(false);

  // Precios dinámicos e Inventario
  const [PRECIO_AGUA, setPrecioAgua] = useState(2);
  const [PRECIO_GATORADE, setPrecioGatorade] = useState(3);
  const [stockAgua, setStockAgua] = useState(0);
  const [stockGatorade, setStockGatorade] = useState(0);
  
  const totalCobrar = (aguaVendida * PRECIO_AGUA) + (gatoradeVendida * PRECIO_GATORADE);

  const pagoNum = parseFloat(pagoCliente) || 0;
  const vueltoCalculado = pagoNum > totalCobrar ? pagoNum - totalCobrar : 0;

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const { data } = await supabase
        .from('configuracion_precios')
        .select('precio_agua, precio_gatorade')
        .limit(1)
        .maybeSingle();
      if (data) {
        setPrecioAgua(data.precio_agua);
        setPrecioGatorade(data.precio_gatorade);
      }

      // Cargar inventario actual de la sede
      const savedSedeId = await AsyncStorage.getItem('sede_id');
      if (savedSedeId) {
        const { data: inv } = await supabase
          .from('inventario_bebidas')
          .select('agua_cantidad, gatorade_cantidad')
          .eq('sede_id', parseInt(savedSedeId))
          .maybeSingle();
        if (inv) {
          setStockAgua(inv.agua_cantidad);
          setStockGatorade(inv.gatorade_cantidad);
        }
      }
    } catch (e) {
      console.log('Error loading config/inventory', e);
    }
  };

  const tomarFotoCamara = async () => {
    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
    if (permissionResult.granted === false) {
      appAlert('Permiso Requerido', 'Necesitas permitir el acceso a la cámara para fotografiar el comprobante.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.6,
      base64: true,
    });
 
    if (!result.canceled && result.assets && result.assets[0]) {
      setImage(result.assets[0]);
    }
  };

  const elegirDeGaleria = async () => {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permissionResult.granted === false) {
      appAlert('Permiso Requerido', 'Necesitas permitir el acceso a la galería para adjuntar el comprobante.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.6,
      base64: true,
    });

    if (!result.canceled && result.assets && result.assets[0]) {
      setImage(result.assets[0]);
    }
  };

  const guardarVenta = async () => {
    if (isSavingRef.current || saving) return;
    if (totalCobrar === 0) return appAlert('Aviso', 'Añade al menos una bebida');
    if (!metodoPago) return appAlert('Aviso', 'Selecciona un método de pago');
    if (metodoPago === 'Transferencia' && !banco) return appAlert('Aviso', 'Selecciona el banco destino');
    if (metodoPago === 'Efectivo' && pagoNum > 0 && pagoNum < totalCobrar) {
      return appAlert(
        'Monto insuficiente',
        `El cliente entregó S/ ${pagoNum.toFixed(2)}, pero el total a cobrar es S/ ${totalCobrar.toFixed(2)}.`
      );
    }
    if (metodoPago !== 'Efectivo' && !image) return appAlert('Aviso', 'Falta el comprobante fotográfico');

    // Validación preventiva de stock
    if (aguaVendida > 0 && stockAgua <= 0) {
      return appAlert('⚠️ Sin Stock', 'No queda Agua Mineral disponible en esta sede.');
    }
    if (gatoradeVendida > 0 && stockGatorade <= 0) {
      return appAlert('⚠️ Sin Stock', 'No queda Gatorade disponible en esta sede.');
    }
    if (stockAgua > 0 && aguaVendida > stockAgua) {
      return appAlert('⚠️ Stock Insuficiente', `Intentas vender ${aguaVendida} botellas de Agua, pero solo quedan ${stockAgua} en stock.`);
    }
    if (stockGatorade > 0 && gatoradeVendida > stockGatorade) {
      return appAlert('⚠️ Stock Insuficiente', `Intentas vender ${gatoradeVendida} botellas de Gatorade, pero solo quedan ${stockGatorade} en stock.`);
    }

    const itemsParts: string[] = [];
    if (aguaVendida > 0) itemsParts.push(`${aguaVendida}x Agua Mineral`);
    if (gatoradeVendida > 0) itemsParts.push(`${gatoradeVendida}x Gatorade`);
    const itemsDesc = itemsParts.join(' + ');
    const effectivePago = metodoPago === 'Efectivo' && pagoNum > 0 ? pagoNum : totalCobrar;
    const effectiveVuelto = metodoPago === 'Efectivo' ? vueltoCalculado : 0;
    const descPago = `${itemsDesc} | Pagó: S/ ${effectivePago.toFixed(2)} | Vuelto: S/ ${effectiveVuelto.toFixed(2)}`;

    isSavingRef.current = true;
    setSaving(true);
    try {
      const savedSedeId = await AsyncStorage.getItem('sede_id');
      const nombreVendedor = await AsyncStorage.getItem('usuario_nombre');
      const cajaIdStr = await AsyncStorage.getItem('caja_id');
      
      const sedeId = parseInt(savedSedeId || '0');
      const cajaId = cajaIdStr ? parseInt(cajaIdStr) : null;
      
      if (!sedeId) throw new Error('No se encontró la sede');

      // 1. Intentar subir imagen si aplica (Web + Native compatible)
      let publicUrl = null;
      if (metodoPago !== 'Efectivo' && image) {
        const fileName = `captura_${Date.now()}.jpg`;
        const filePath = `${sedeId}/${fileName}`;
        let uploadBody: ArrayBuffer | Blob;
        if (image.base64) {
          uploadBody = decode(image.base64);
        } else {
          const response = await fetch(image.uri);
          uploadBody = await response.blob();
        }
        
        const { error: uploadError } = await supabase.storage
          .from('comprobantes')
          .upload(filePath, uploadBody, { contentType: image.mimeType || 'image/jpeg' });
          
        if (uploadError) throw uploadError; // Esto saltará al catch si no hay internet

        const { data: urlData } = supabase.storage.from('comprobantes').getPublicUrl(filePath);
        publicUrl = urlData.publicUrl;
      }

      // 2. Insertar venta
      const { error: insertError } = await supabase.from('ventas').insert([{
        sede_id: sedeId,
        caja_id: cajaId,
        fecha: new Date().toISOString(),
        metodo_pago: metodoPago,
        banco: metodoPago === 'Transferencia' ? banco : null,
        agua_vendida: aguaVendida,
        gatorade_vendida: gatoradeVendida,
        url_captura: publicUrl,
        monto: totalCobrar,
        descripcion: descPago,
        vendedor: nombreVendedor || 'Vendedor Desconocido',
        estado: 'COMPLETADA'
      }]);
      if (insertError) throw insertError;

      // 3. Actualizar Inventario de forma atómica con fallback seguro
      await decrementarStockSedeSafe(sedeId, aguaVendida, gatoradeVendida);

      appAlert('Éxito', 'Venta registrada correctamente', [
        { text: 'OK', onPress: () => router.replace('/home') }
      ]);
      
    } catch (error: any) {
      console.log('Error guardando venta normal:', error.message);
      
      // MODO OFFLINE: Si hubo un error (posiblemente de red), guardamos localmente
      try {
        const savedSedeId = await AsyncStorage.getItem('sede_id');
        const nombreVendedor = await AsyncStorage.getItem('usuario_nombre');
        const cajaIdStr = await AsyncStorage.getItem('caja_id');
        
        await saveOfflineSale({
          sede_id: parseInt(savedSedeId || '0'),
          caja_id: cajaIdStr ? parseInt(cajaIdStr) : null,
          fecha: new Date().toISOString(),
          metodo_pago: metodoPago,
          banco: metodoPago === 'Transferencia' ? banco : null,
          agua_vendida: aguaVendida,
          gatorade_vendida: gatoradeVendida,
          monto: totalCobrar,
          descripcion: descPago,
          vendedor: nombreVendedor || 'Vendedor Desconocido',
          estado: 'COMPLETADA',
          imageUri: metodoPago !== 'Efectivo' ? (image?.uri || null) : null
        });
        
        appAlert(
          'Venta Guardada (Offline)', 
          'Parece que hay problemas de conexión. La venta se ha guardado localmente y se sincronizará automáticamente cuando vuelva el Internet.',
          [{ text: 'OK', onPress: () => router.replace('/home') }]
        );

      } catch {
        appAlert('Error', 'No se pudo guardar la venta ni siquiera en modo offline.');
      }

    } finally {
      isSavingRef.current = false;
      setSaving(false);
    }
  };

  const canSubmit = totalCobrar > 0 && !!metodoPago && (metodoPago !== 'Transferencia' || !!banco) && (metodoPago === 'Efectivo' || !!image);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        
        <Text style={[styles.sectionTitle, { color: theme.text }]}>¿Qué estás vendiendo?</Text>
        
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 }]}>
          <View style={styles.beverageRow}>
            <View style={styles.beverageInfo}>
              <View style={[styles.iconBox, { backgroundColor: isDark ? '#0c4a6e' : '#e0f2fe' }]}><Droplets color="#0ea5e9" size={24} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.beverageText, { color: theme.text }]} numberOfLines={1}>Agua Mineral</Text>
                <Text style={styles.priceText}>S/ {PRECIO_AGUA.toFixed(2)} c/u</Text>
                <Text style={styles.stockText}>(Quedan: {stockAgua})</Text>
              </View>
            </View>
            <View style={styles.counter}>
              <TouchableOpacity
                style={[styles.counterBtn, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}
                onPress={() => setAguaVendida(Math.max(0, aguaVendida - 1))}
              >
                <Text style={[styles.counterText, { color: theme.textMuted }]}>-</Text>
              </TouchableOpacity>
              <Text style={[styles.counterValue, { color: theme.text }]}>{aguaVendida}</Text>
              <TouchableOpacity 
                style={[styles.counterBtn, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }, aguaVendida >= stockAgua && { opacity: 0.5 }]} 
                onPress={() => aguaVendida < stockAgua && setAguaVendida(aguaVendida + 1)}
              >
                <Text style={[styles.counterText, { color: theme.textMuted }]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
          
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          
          <View style={styles.beverageRow}>
            <View style={styles.beverageInfo}>
              <View style={[styles.iconBox, { backgroundColor: isDark ? '#451a03' : '#fef3c7' }]}><Zap color="#d97706" size={24} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.beverageText, { color: theme.text }]} numberOfLines={1}>Gatorade</Text>
                <Text style={styles.priceText}>S/ {PRECIO_GATORADE.toFixed(2)} c/u</Text>
                <Text style={styles.stockText}>(Quedan: {stockGatorade})</Text>
              </View>
            </View>
            <View style={styles.counter}>
              <TouchableOpacity
                style={[styles.counterBtn, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}
                onPress={() => setGatoradeVendida(Math.max(0, gatoradeVendida - 1))}
              >
                <Text style={[styles.counterText, { color: theme.textMuted }]}>-</Text>
              </TouchableOpacity>
              <Text style={[styles.counterValue, { color: theme.text }]}>{gatoradeVendida}</Text>
              <TouchableOpacity 
                style={[styles.counterBtn, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }, gatoradeVendida >= stockGatorade && { opacity: 0.5 }]} 
                onPress={() => gatoradeVendida < stockGatorade && setGatoradeVendida(gatoradeVendida + 1)}
              >
                <Text style={[styles.counterText, { color: theme.textMuted }]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Detalles del Pago</Text>
        <View style={[styles.inputCard, { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 }]}>
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: theme.text }]}>Total a Cobrar:</Text>
            <Text style={styles.totalValue}>S/ {totalCobrar.toFixed(2)}</Text>
          </View>

          {metodoPago === 'Efectivo' && (
            <>
              <View style={[styles.divider, { backgroundColor: theme.border }]} />

              <View style={styles.inputGroup}>
                <CircleDollarSign color={theme.textMuted} size={20} />
                <TextInput
                  style={[styles.input, { color: theme.text }]}
                  placeholder="Monto entregado (Opcional)"
                  placeholderTextColor={theme.textMuted}
                  value={pagoCliente}
                  onChangeText={setPagoCliente}
                  keyboardType="decimal-pad"
                />
              </View>
              
              <View style={[styles.divider, { backgroundColor: theme.border }]} />
              <View style={styles.vueltoRow}>
                <Text style={[styles.vueltoLabel, { color: theme.textMuted }]}>Vuelto a entregar:</Text>
                <Text style={styles.vueltoValue}>S/ {vueltoCalculado.toFixed(2)}</Text>
              </View>
            </>
          )}
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Método de Pago</Text>
        <View style={styles.row}>
          {(['Yape', 'Plin', 'Transferencia', 'Efectivo'] as const).map((metodo) => (
            <TouchableOpacity
              key={metodo}
              style={[
                styles.chip,
                { backgroundColor: theme.card, borderColor: theme.border },
                metodoPago === metodo && styles.chipActive,
              ]}
              onPress={() => {
                setMetodoPago(metodo);
                if (metodo !== 'Efectivo') setPagoCliente('');
                if (metodo !== 'Transferencia') setBanco(null);
              }}
            >
              <Smartphone color={metodoPago === metodo ? 'white' : theme.textMuted} size={18} />
              <Text style={[styles.chipText, { color: theme.textMuted }, metodoPago === metodo && styles.chipTextActive]}>{metodo}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {metodoPago === 'Transferencia' && (
          <View style={[styles.subSection, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}>
            <Text style={[styles.subSectionTitle, { color: theme.text }]}>Banco Destino</Text>
            <View style={styles.row}>
              {(['BCP', 'BBVA', 'Scotiabank', 'Interbank'] as const).map((b) => (
                <TouchableOpacity
                  key={b}
                  style={[
                    styles.chip,
                    { backgroundColor: theme.card, borderColor: theme.border },
                    banco === b && styles.chipActive,
                  ]}
                  onPress={() => setBanco(b)}
                >
                  <Building2 color={banco === b ? 'white' : theme.textMuted} size={16} />
                  <Text style={[styles.chipText, { color: theme.textMuted }, banco === b && styles.chipTextActive]}>{b}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {metodoPago !== null && metodoPago !== 'Efectivo' && (
          <View style={{ marginTop: 10, marginBottom: 15 }}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Comprobante de Pago (Obligatorio)</Text>
            
            {image ? (
              <View style={[styles.imagePreviewWrapper, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Image source={{ uri: image.uri }} style={styles.imagePreview} />
                <View style={styles.imageActionsRow}>
                  <TouchableOpacity
                    style={[styles.btnActionSmall, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}
                    onPress={tomarFotoCamara}
                  >
                    <Camera color="#2563eb" size={16} />
                    <Text style={[styles.btnActionSmallText, { color: theme.text }]}>Tomar Foto</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnActionSmall, { backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }]}
                    onPress={elegirDeGaleria}
                  >
                    <ImageIcon color="#059669" size={16} />
                    <Text style={[styles.btnActionSmallText, { color: theme.text }]}>Abrir Galería</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnActionSmall, styles.btnDelete, { backgroundColor: isDark ? '#450a0a' : '#fee2e2' }]}
                    onPress={() => setImage(null)}
                  >
                    <Trash2 color="#ef4444" size={16} />
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={[styles.imageOptionsBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[styles.imageOptionsHint, { color: theme.textMuted }]}>Selecciona cómo deseas adjuntar el comprobante:</Text>
                <View style={styles.imageButtonsRow}>
                  <TouchableOpacity style={styles.btnOptionCamera} onPress={tomarFotoCamara} activeOpacity={0.85}>
                    <Camera color="#ffffff" size={20} />
                    <Text style={styles.btnOptionCameraText}>Tomar Foto</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnOptionGallery, { backgroundColor: theme.card, borderColor: theme.border }]}
                    onPress={elegirDeGaleria}
                    activeOpacity={0.85}
                  >
                    <ImageIcon color={theme.text} size={20} />
                    <Text style={[styles.btnOptionGalleryText, { color: theme.text }]}>Abrir Galería</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        )}

        <TouchableOpacity 
          style={[styles.submitButton, (saving || !canSubmit) && styles.submitButtonDisabled, { marginTop: 20 }]} 
          onPress={guardarVenta}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="white" />
          ) : (
            <>
              <CheckCircle2 color="white" size={24} />
              <Text style={styles.submitButtonText}>Completar Registro</Text>
            </>
          )}
        </TouchableOpacity>
        
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  scroll: { padding: 20, paddingBottom: 40 },
  sectionTitle: { fontSize: 18, fontFamily: fonts.extraBold, color: '#0f172a', marginTop: 10, marginBottom: 15 },
  inputCard: { backgroundColor: '#ffffff', borderRadius: 20, paddingHorizontal: 20, paddingVertical: 10, shadowColor: '#64748b', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10, elevation: 2, marginBottom: 15 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  totalLabel: { fontSize: 18, fontFamily: fonts.bold, color: '#334155' },
  totalValue: { fontSize: 22, fontFamily: fonts.extraBold, color: '#10b981' },
  inputGroup: { flexDirection: 'row', alignItems: 'center', height: 50 },
  input: { flex: 1, marginLeft: 15, fontSize: 16, fontFamily: fonts.regular, color: '#334155' },
  vueltoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  vueltoLabel: { fontSize: 16, fontFamily: fonts.semiBold, color: '#64748b' },
  vueltoValue: { fontSize: 18, fontFamily: fonts.extraBold, color: '#ef4444' },
  subSection: { marginTop: 20, backgroundColor: '#f1f5f9', padding: 15, borderRadius: 16 },
  subSectionTitle: { fontSize: 15, fontFamily: fonts.bold, color: '#475569', marginBottom: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', gap: 8 },
  chipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipText: { color: '#64748b', fontFamily: fonts.semiBold, fontSize: 15 },
  chipTextActive: { color: 'white' },
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 16, shadowColor: '#64748b', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10, elevation: 2 },
  beverageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  beverageInfo: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  iconBox: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  beverageText: { fontSize: 16, fontFamily: fonts.bold, color: '#334155' },
  priceText: { fontSize: 14, fontFamily: fonts.medium, color: '#10b981', marginTop: 2 },
  stockText: { fontSize: 12, fontFamily: fonts.bold, color: '#ef4444', marginTop: 2 },
  divider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 10 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  counterBtn: { backgroundColor: '#f1f5f9', width: 36, height: 36, justifyContent: 'center', alignItems: 'center', borderRadius: 10 },
  counterText: { fontSize: 18, fontFamily: fonts.semiBold, color: '#475569' },
  counterValue: { fontSize: 18, fontFamily: fonts.bold, color: '#0f172a', width: 20, textAlign: 'center' },
  imageOptionsBox: { backgroundColor: '#ffffff', borderRadius: 20, padding: 18, borderWidth: 1.5, borderColor: '#cbd5e1', borderStyle: 'dashed', marginBottom: 20, alignItems: 'center' },
  imageOptionsHint: { fontSize: 14, fontFamily: fonts.semiBold, color: '#64748b', marginBottom: 14, textAlign: 'center' },
  imageButtonsRow: { flexDirection: 'row', gap: 12, width: '100%' },
  btnOptionCamera: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#2563eb', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 14, gap: 8, elevation: 2, shadowColor: '#2563eb', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4 },
  btnOptionCameraText: { color: '#ffffff', fontSize: 15, fontFamily: fonts.bold },
  btnOptionGallery: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#0f172a', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 14, gap: 8, elevation: 1 },
  btnOptionGalleryText: { color: '#0f172a', fontSize: 15, fontFamily: fonts.bold },
  imagePreviewWrapper: { backgroundColor: '#ffffff', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 20, padding: 10 },
  imagePreview: { width: '100%', height: 220, borderRadius: 14, resizeMode: 'cover' },
  imageActionsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  btnActionSmall: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f5f9', paddingVertical: 10, borderRadius: 10, gap: 6 },
  btnActionSmallText: { fontSize: 13, fontFamily: fonts.bold, color: '#334155' },
  btnDelete: { flex: 0.35, backgroundColor: '#fee2e2' },
  submitButton: { backgroundColor: '#10b981', flexDirection: 'row', padding: 18, borderRadius: 16, justifyContent: 'center', alignItems: 'center', gap: 10, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 4 },
  submitButtonDisabled: { backgroundColor: '#94a3b8', shadowOpacity: 0 },
  submitButtonText: { color: 'white', fontSize: 18, fontFamily: fonts.bold },
});
