import { AppState } from 'react-native';
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Tells Supabase Auth to continuously refresh the session automatically
// if the app is in the foreground. When this is added, you will continue
// to receive `onAuthStateChange` events with the `TOKEN_REFRESHED` or
// `SIGNED_OUT` event if the user's session is terminated. This should
// only be registered once.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});

let modalidadSchemaSupported: boolean | null = null;

export function isModalidadSchemaSupported(): boolean {
  return modalidadSchemaSupported !== false;
}

export function markModalidadSchemaSupported(supported: boolean): void {
  modalidadSchemaSupported = supported;
}

export function isMissingModalidadColumnError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    msg.includes('modalidad') ||
    msg.includes('column')
  );
}

let stockRpcSupported: boolean | null = null;

/**
 * Decrementa inventario de bebidas usando RPC atómico cuando está disponible
 * y aplica fallback directo seguro (con cacheo de sesión ante error 400 de RPC).
 */
export async function decrementarStockSedeSafe(
  sedeId: number,
  agua: number,
  gatorade: number
): Promise<void> {
  if (stockRpcSupported !== false) {
    const { error: rpcError } = await supabase.rpc('decrementar_stock_sede', {
      p_sede_id: sedeId,
      p_agua: agua,
      p_gatorade: gatorade,
    });
    if (!rpcError) {
      stockRpcSupported = true;
      return;
    }
    const msg = String(rpcError.message || '').toLowerCase();
    if (
      rpcError.code === '42703' ||
      rpcError.code === 'PGRST202' ||
      msg.includes('updated_at') ||
      msg.includes('does not exist')
    ) {
      stockRpcSupported = false;
    }
  }

  const { data: inventario } = await supabase
    .from('inventario_bebidas')
    .select('id, agua_cantidad, gatorade_cantidad')
    .eq('sede_id', sedeId)
    .maybeSingle();

  if (inventario) {
    await supabase
      .from('inventario_bebidas')
      .update({
        agua_cantidad: Math.max(0, (inventario.agua_cantidad || 0) - agua),
        gatorade_cantidad: Math.max(0, (inventario.gatorade_cantidad || 0) - gatorade),
      })
      .eq('id', inventario.id);
  }
}
