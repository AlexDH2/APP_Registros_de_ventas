import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react-native';
import { FormatoReporte } from '../../lib/entradasService';

interface ModalDescargarReporteProps {
  visible: boolean;
  onClose: () => void;
  onSeleccionarFormato: (formato: FormatoReporte) => void;
  cargando?: boolean;
  totalEntradas?: number;
}

export const ModalDescargarReporte: React.FC<ModalDescargarReporteProps> = ({
  visible,
  onClose,
  onSeleccionarFormato,
  cargando = false,
  totalEntradas,
}) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={cargando ? undefined : onClose}>
        <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
          {/* Cabecera */}
          <View style={styles.header}>
            <View style={styles.headerTitleContainer}>
              <View style={styles.headerIconWrapper}>
                <Download size={22} color="#059669" />
              </View>
              <View>
                <Text style={styles.headerTitle}>Descargar Reporte</Text>
                <Text style={styles.headerSubtitle}>
                  {totalEntradas !== undefined
                    ? `${totalEntradas} entradas vendidas en total`
                    : 'Selecciona el formato para ver las fotos'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              disabled={cargando}
              style={styles.closeBtn}
              activeOpacity={0.7}
            >
              <X size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <Text style={styles.instruccionText}>
            ¿Dónde abrirás el reporte? Elige la opción según la aplicación que usarás para que las fotos carguen directamente:
          </Text>

          {cargando ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#059669" />
              <Text style={styles.loadingText}>Generando reporte con fotos convertidas...</Text>
            </View>
          ) : (
            <View style={styles.optionsContainer}>
              {/* Opción 1: Google Sheets */}
              <TouchableOpacity
                style={styles.optionCardSheets}
                onPress={() => onSeleccionarFormato('sheets')}
                activeOpacity={0.85}
              >
                <View style={styles.optionTopRow}>
                  <View style={styles.optionIconSheets}>
                    <FileSpreadsheet size={24} color="#0F9D58" />
                  </View>
                  <View style={styles.optionBadgeSheets}>
                    <Text style={styles.optionBadgeTextSheets}>⭐ Recomendado</Text>
                  </View>
                </View>
                <Text style={styles.optionTitle}>Google Sheets</Text>
                <Text style={styles.optionDesc}>
                  Fórmula estándar <Text style={styles.boldText}>=IMAGE</Text>. Abre y muestra las fotos de los vouchers al instante al subir el archivo a Google Drive.
                </Text>
                <View style={styles.optionActionRow}>
                  <Text style={styles.optionActionTextSheets}>Descargar para Google Sheets →</Text>
                </View>
              </TouchableOpacity>

              {/* Opción 2: Microsoft Excel */}
              <TouchableOpacity
                style={styles.optionCardExcel}
                onPress={() => onSeleccionarFormato('excel')}
                activeOpacity={0.85}
              >
                <View style={styles.optionTopRow}>
                  <View style={styles.optionIconExcel}>
                    <FileText size={24} color="#107C41" />
                  </View>
                  <View style={styles.optionBadgeExcel}>
                    <Text style={styles.optionBadgeTextExcel}>Office .xlsx</Text>
                  </View>
                </View>
                <Text style={styles.optionTitle}>Microsoft Excel (.xlsx)</Text>
                <Text style={styles.optionDesc}>
                  Fórmula en español <Text style={styles.boldText}>=IMAGEN</Text> con identificador nativo de Microsoft Office para Excel 365 en PC / Mac.
                </Text>
                <View style={styles.optionActionRow}>
                  <Text style={styles.optionActionTextExcel}>Descargar para Microsoft Excel →</Text>
                </View>
              </TouchableOpacity>
            </View>
          )}

          {/* Botón Cancelar */}
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={onClose}
            disabled={cargando}
            activeOpacity={0.7}
          >
            <Text style={styles.cancelBtnText}>Cancelar</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 25,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  headerIconWrapper: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
  },
  instruccionText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
    marginBottom: 16,
  },
  optionsContainer: {
    gap: 12,
    marginBottom: 16,
  },
  optionCardSheets: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    borderRadius: 14,
    padding: 16,
  },
  optionCardExcel: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 16,
  },
  optionTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  optionIconSheets: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionBadgeSheets: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  optionBadgeTextSheets: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  optionIconExcel: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionBadgeExcel: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  optionBadgeTextExcel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  optionDesc: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
    marginBottom: 10,
  },
  boldText: {
    fontWeight: '700',
    color: '#0F172A',
  },
  optionActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionActionTextSheets: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16A34A',
  },
  optionActionTextExcel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  loadingContainer: {
    paddingVertical: 36,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#475569',
    fontWeight: '500',
  },
  cancelBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
});
