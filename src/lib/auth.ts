import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { getOfflineSales } from './offlineSync';
import { appAlert } from './alert';

export const SESSION_KEYS = [
  'usuario_id',
  'usuario_nombre',
  'usuario_rol',
  'sede_id',
  'sede_nombre',
  'sede_modalidad',
  'caja_id',
];

/**
 * Muestra una alerta de confirmación antes de cerrar sesión (multiplataforma Web + Móvil).
 * Si hay ventas locales pendientes de sincronización (modo offline),
 * advierte al usuario para prevenir pérdida de información antes de salir.
 */
export const confirmAndLogout = async (customMessage?: string) => {
  let pendingSalesCount = 0;
  try {
    const pendingSales = await getOfflineSales();
    pendingSalesCount = pendingSales ? pendingSales.length : 0;
  } catch {
    pendingSalesCount = 0;
  }

  const alertMessage =
    pendingSalesCount > 0
      ? `⚠️ ATENCIÓN: Tienes ${pendingSalesCount} venta(s) guardadas sin conexión pendientes de sincronizar.\n\n¿Estás seguro de que deseas salir?`
      : customMessage || '¿Estás seguro de que deseas salir de tu cuenta?';

  appAlert('Cerrar Sesión', alertMessage, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Cerrar Sesión',
      style: 'destructive',
      onPress: async () => {
        try {
          await AsyncStorage.multiRemove(SESSION_KEYS);
        } catch {
          await AsyncStorage.clear();
        }
        router.replace('/');
      },
    },
  ]);
};

/**
 * Hook de protección de ruta por sesión y rol permitido.
 * Evita que cuentas sin privilegios abran rutas administrativas por URL directa en Web.
 */
export function useRequireRole(
  allowedRoles: string[],
  deniedMessage = 'No tienes permisos para acceder a esta sección.'
): { authorized: boolean | null; role: string } {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [role, setRole] = useState<string>('');

  const allowedKey = allowedRoles.join(',');

  useFocusEffect(
    useCallback(() => {
      let active = true;

      (async () => {
        try {
          const savedId = await AsyncStorage.getItem('usuario_id');
          const savedRol = ((await AsyncStorage.getItem('usuario_rol')) || '').toUpperCase().trim();

          if (!savedId || !savedRol) {
            if (!active) return;
            setAuthorized(false);
            router.replace('/');
            return;
          }

          const normalizedAllowed = allowedKey.split(',').map((r) => r.toUpperCase().trim());
          if (!normalizedAllowed.includes(savedRol)) {
            if (!active) return;
            setAuthorized(false);
            appAlert('Acceso Denegado', deniedMessage, [
              { text: 'Entendido', onPress: () => router.replace('/') },
            ]);
            router.replace('/');
            return;
          }

          if (!active) return;
          setRole(savedRol);
          setAuthorized(true);
        } catch {
          if (!active) return;
          setAuthorized(false);
          router.replace('/');
        }
      })();

      return () => {
        active = false;
      };
    }, [allowedKey, deniedMessage])
  );

  return { authorized, role };
}
