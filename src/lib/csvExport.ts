import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { appAlert } from './alert';

/**
 * Descarga o comparte un archivo CSV de forma compatible tanto en Web (Blob + <a download>)
 * como en dispositivos móviles nativos (expo-file-system + expo-sharing).
 */
export async function downloadCsvFile(
  filename: string,
  csvContent: string,
  dialogTitle = 'Exportar Reporte CSV'
): Promise<boolean> {
  const withBom = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`;

  if (Platform.OS === 'web') {
    try {
      const blob = new Blob([withBom], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch {
      appAlert('Error', 'No se pudo descargar el archivo en la web.');
      return false;
    }
  }

  try {
    const fileUri = `${FileSystem.documentDirectory}${filename}`;
    await FileSystem.writeAsStringAsync(fileUri, withBom, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, {
        mimeType: 'text/csv',
        dialogTitle,
        UTI: 'public.comma-separated-values-text',
      });
    } else {
      appAlert('Archivo guardado', `Se guardó el archivo en: ${fileUri}`);
    }
    return true;
  } catch {
    appAlert('Error', 'No se pudo generar el reporte CSV.');
    return false;
  }
}
