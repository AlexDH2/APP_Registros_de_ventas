import { Alert, AlertButton, AlertOptions, Platform } from 'react-native';

export interface AppAlertPayload {
  id: number;
  title: string;
  message?: string;
  buttons?: AlertButton[];
  options?: AlertOptions;
}

type AlertListener = (payload: AppAlertPayload) => void;

let listener: AlertListener | null = null;
let alertCounter = 1;

export function registerAlertListener(fn: AlertListener | null) {
  listener = fn;
}

/**
 * Multiplataforma Alert.alert compatible con Web (donde react-native-web ignora Alert.alert)
 * y con dispositivos iOS/Android nativos.
 */
export function appAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions
) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons, options);
    return;
  }

  if (listener) {
    listener({
      id: alertCounter++,
      title,
      message,
      buttons,
      options,
    });
    return;
  }

  // Fallback de seguridad en navegador si el host modal aún no se ha montado
  if (typeof window !== 'undefined') {
    const fullText = message ? `${title}\n\n${message}` : title;
    const validButtons = buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
    if (validButtons.length >= 2) {
      const cancelBtn = validButtons.find((b) => b.style === 'cancel') || validButtons[0];
      const confirmBtn =
        validButtons.find((b) => b.style !== 'cancel') || validButtons[validButtons.length - 1];
      const ok = window.confirm(fullText);
      if (ok) {
        confirmBtn?.onPress?.();
      } else {
        cancelBtn?.onPress?.();
      }
    } else {
      window.alert(fullText);
      validButtons[0]?.onPress?.();
    }
  }
}
