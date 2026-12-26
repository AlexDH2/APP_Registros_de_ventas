import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  AlertButton,
} from 'react-native';
import { registerAlertListener, AppAlertPayload } from '../lib/alert';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme';

export default function AppAlertHost() {
  const { theme, isDark } = useAppTheme();
  const [queue, setQueue] = useState<AppAlertPayload[]>([]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    registerAlertListener((payload) => {
      setQueue((prev) => [...prev, payload]);
    });

    return () => registerAlertListener(null);
  }, []);

  if (Platform.OS !== 'web' || queue.length === 0) {
    return null;
  }

  const current = queue[0];
  const buttons: AlertButton[] =
    current.buttons && current.buttons.length > 0
      ? current.buttons
      : [{ text: 'Aceptar', style: 'default' }];

  const handlePress = (btn: AlertButton) => {
    setQueue((prev) => prev.slice(1));
    if (btn.onPress) {
      // Ejecutar tras cerrar visualmente el diálogo
      setTimeout(() => {
        btn.onPress?.();
      }, 10);
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        const cancelBtn = buttons.find((b) => b.style === 'cancel') || buttons[0];
        if (current.options?.cancelable !== false) {
          handlePress(cancelBtn);
        }
      }}
    >
      <View style={styles.overlay}>
        <View
          accessibilityRole="alert"
          style={[
            styles.dialog,
            {
              backgroundColor: isDark ? '#1e293b' : '#ffffff',
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.title, { color: theme.text }]}>{current.title}</Text>
          {!!current.message && (
            <Text style={[styles.message, { color: theme.textMuted }]}>{current.message}</Text>
          )}

          <View
            style={[
              styles.actionsRow,
              buttons.length > 2 && { flexDirection: 'column', gap: 8 },
            ]}
          >
            {buttons.map((btn, idx) => {
              const isCancel = btn.style === 'cancel';
              const isDestructive = btn.style === 'destructive';
              const isPrimary = !isCancel && !isDestructive && idx === buttons.length - 1;

              return (
                <TouchableOpacity
                  key={`${btn.text || 'btn'}_${idx}`}
                  accessibilityRole="button"
                  style={[
                    styles.button,
                    buttons.length <= 2 && { flex: 1 },
                    isCancel && {
                      backgroundColor: isDark ? '#334155' : '#f1f5f9',
                      borderWidth: 1,
                      borderColor: theme.border,
                    },
                    isDestructive && {
                      backgroundColor: '#ef4444',
                    },
                    isPrimary && {
                      backgroundColor: theme.primary,
                    },
                    !isCancel && !isDestructive && !isPrimary && {
                      backgroundColor: isDark ? '#0f172a' : '#eff6ff',
                      borderWidth: 1,
                      borderColor: theme.primary,
                    },
                  ]}
                  onPress={() => handlePress(btn)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      {
                        color: isCancel
                          ? theme.text
                          : isDestructive || isPrimary
                          ? '#ffffff'
                          : theme.primary,
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {btn.text || 'Aceptar'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 10,
  },
  title: {
    fontSize: 18,
    fontFamily: fonts.bold,
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    fontFamily: fonts.regular,
    lineHeight: 20,
    marginBottom: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
});
