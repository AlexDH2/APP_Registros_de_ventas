import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { ReferidoAlumno, EstadoReferido, MetricasReferidos } from '../types/referidos';

const OFFLINE_KEY = '@referidos_offline_queue';
let referidosTableSupported: boolean | null = null;

function isMissingReferidosTableError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

/**
 * Obtener referidos guardados localmente en cola offline
 */
export async function getReferidosOffline(): Promise<ReferidoAlumno[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (e) {
    console.warn('Error al leer referidos offline:', e);
    return [];
  }
}

/**
 * Guardar un referido offline
 */
async function saveReferidoOffline(item: ReferidoAlumno): Promise<ReferidoAlumno> {
  try {
    const current = await getReferidosOffline();
    const withFlag: ReferidoAlumno = {
      ...item,
      id: item.id || `local_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      created_at: item.created_at || new Date().toISOString(),
      isOffline: true,
    };
    const updated = [withFlag, ...current];
    await AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify(updated));
    return withFlag;
  } catch (e) {
    console.error('Error al guardar referido offline:', e);
    return item;
  }
}

/**
 * Registra un nuevo alumno referido (a Supabase o con fallback local)
 */
export async function registrarReferido(
  referido: Omit<ReferidoAlumno, 'id' | 'created_at'>
): Promise<{ success: boolean; data: ReferidoAlumno; isOffline: boolean; message?: string }> {
  const payload = {
    nombre_alumno: referido.nombre_alumno.trim(),
    edad_alumno: String(referido.edad_alumno).trim(),
    nombre_apoderado: referido.nombre_apoderado.trim(),
    telefono_referencia: referido.telefono_referencia.trim(),
    deporte_interesado: referido.deporte_interesado.trim(),
    sede_id: referido.sede_id || null,
    sede_nombre: referido.sede_nombre || null,
    auxiliar_id: referido.auxiliar_id || null,
    auxiliar_nombre: referido.auxiliar_nombre.trim() || 'Auxiliar',
    estado: referido.estado || 'PENDIENTE',
    notas: referido.notas ? referido.notas.trim() : null,
  };

  if (referidosTableSupported === false) {
    const savedOffline = await saveReferidoOffline(payload as ReferidoAlumno);
    return { success: true, data: savedOffline, isOffline: true };
  }

  try {
    const { data, error } = await supabase
      .from('referidos_alumnos')
      .insert([payload])
      .select()
      .single();

    if (error) {
      if (isMissingReferidosTableError(error)) {
        referidosTableSupported = false;
      }
      console.warn('Supabase no disponible para referidos, guardando localmente:', error.message);
      const savedOffline = await saveReferidoOffline(payload as ReferidoAlumno);
      return { success: true, data: savedOffline, isOffline: true };
    }

    referidosTableSupported = true;
    return { success: true, data: data as ReferidoAlumno, isOffline: false };
  } catch (err: any) {
    console.warn('Excepción de red al registrar referido, guardando en cola offline:', err);
    const savedOffline = await saveReferidoOffline(payload as ReferidoAlumno);
    return { success: true, data: savedOffline, isOffline: true };
  }
}

/**
 * Obtener listado de referidos con filtros opcionales
 */
export async function listarReferidos(options?: {
  sede_id?: number | null;
  busqueda?: string;
  estado?: string;
  deporte?: string;
}): Promise<ReferidoAlumno[]> {
  let remotos: ReferidoAlumno[] = [];
  const offline = await getReferidosOffline();

  if (referidosTableSupported !== false) {
    try {
      let q = supabase
        .from('referidos_alumnos')
        .select('*')
        .order('created_at', { ascending: false });

      if (options?.sede_id) {
        q = q.eq('sede_id', options.sede_id);
      }
      if (options?.estado && options.estado !== 'TODOS') {
        q = q.eq('estado', options.estado);
      }
      if (options?.deporte && options.deporte !== 'TODOS') {
        q = q.ilike('deporte_interesado', `%${options.deporte}%`);
      }

      const { data, error } = await q;
      if (error) {
        if (isMissingReferidosTableError(error)) {
          referidosTableSupported = false;
        }
      } else if (data) {
        referidosTableSupported = true;
        remotos = data as ReferidoAlumno[];
      }
    } catch (e) {
      console.warn('No se pudo conectar con Supabase para listar referidos:', e);
    }
  }

  // Combinar registros remotos con los guardados offline
  let combinados: ReferidoAlumno[] = [...offline, ...remotos];

  // Filtro de búsqueda textual en memoria (nombre alumno, apoderado o teléfono)
  if (options?.busqueda && options.busqueda.trim()) {
    const term = options.busqueda.toLowerCase().trim();
    combinados = combinados.filter((r) =>
      r.nombre_alumno.toLowerCase().includes(term) ||
      r.nombre_apoderado.toLowerCase().includes(term) ||
      r.telefono_referencia.includes(term) ||
      (r.sede_nombre && r.sede_nombre.toLowerCase().includes(term))
    );
  }

  // Filtrado de estado si no se aplicó en remoto
  if (options?.estado && options.estado !== 'TODOS') {
    combinados = combinados.filter((r) => r.estado === options.estado);
  }

  // Filtrado de deporte si no se aplicó en remoto
  if (options?.deporte && options.deporte !== 'TODOS') {
    combinados = combinados.filter((r) =>
      r.deporte_interesado.toLowerCase().includes(options.deporte!.toLowerCase())
    );
  }

  return combinados;
}

/**
 * Actualizar el estado comercial del referido (Pendiente, Contactado, Matriculado, etc.)
 */
export async function actualizarEstadoReferido(
  id: number | string,
  nuevoEstado: EstadoReferido,
  notasAdicionales?: string
): Promise<boolean> {
  const isLocal = typeof id === 'string' && id.startsWith('local_');

  if (isLocal) {
    try {
      const offline = await getReferidosOffline();
      const updated = offline.map((item) => {
        if (item.id === id) {
          return {
            ...item,
            estado: nuevoEstado,
            notas: notasAdicionales ? `${item.notas || ''}\n${notasAdicionales}`.trim() : item.notas,
          };
        }
        return item;
      });
      await AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify(updated));
      return true;
    } catch {
      return false;
    }
  }

  try {
    const updatePayload: any = {
      estado: nuevoEstado,
      updated_at: new Date().toISOString(),
    };
    if (notasAdicionales) {
      updatePayload.notas = notasAdicionales;
    }

    const { error } = await supabase
      .from('referidos_alumnos')
      .update(updatePayload)
      .eq('id', id);

    return !error;
  } catch {
    return false;
  }
}

/**
 * Eliminar un referido
 */
export async function eliminarReferido(id: number | string): Promise<boolean> {
  const isLocal = typeof id === 'string' && id.startsWith('local_');

  if (isLocal) {
    try {
      const offline = await getReferidosOffline();
      const filtered = offline.filter((item) => item.id !== id);
      await AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify(filtered));
      return true;
    } catch {
      return false;
    }
  }

  try {
    const { error } = await supabase
      .from('referidos_alumnos')
      .delete()
      .eq('id', id);

    return !error;
  } catch {
    return false;
  }
}

/**
 * Sincroniza la cola local de referidos con Supabase cuando hay conexión
 */
export async function sincronizarReferidosOffline(): Promise<{ sincronizados: number; pendientes: number }> {
  const queue = await getReferidosOffline();
  if (queue.length === 0) return { sincronizados: 0, pendientes: 0 };

  // Reintentar conexión con Supabase al sincronizar manualmente
  referidosTableSupported = null;
  const pendientesDeNuevo: ReferidoAlumno[] = [];
  let sincronizados = 0;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const { isOffline, ...cleanData } = item;
      // Remover el id temporal para que Supabase asigne el BigSerial
      const { id, ...dataToInsert } = cleanData;

      const { error } = await supabase
        .from('referidos_alumnos')
        .insert([dataToInsert]);

      if (error) {
        if (isMissingReferidosTableError(error)) {
          referidosTableSupported = false;
          pendientesDeNuevo.push(...queue.slice(i));
          break;
        }
        pendientesDeNuevo.push(item);
      } else {
        referidosTableSupported = true;
        sincronizados++;
      }
    } catch {
      pendientesDeNuevo.push(item);
    }
  }

  await AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify(pendientesDeNuevo));
  return { sincronizados, pendientes: pendientesDeNuevo.length };
}

/**
 * Calcula métricas resumen de los referidos
 */
export function calcularMetricasReferidos(lista: ReferidoAlumno[]): MetricasReferidos {
  return {
    total: lista.length,
    pendientes: lista.filter((r) => !r.estado || r.estado === 'PENDIENTE').length,
    contactados: lista.filter((r) => r.estado === 'CONTACTADO').length,
    matriculados: lista.filter((r) => r.estado === 'MATRICULADO').length,
    noInteresados: lista.filter((r) => r.estado === 'NO_INTERESADO').length,
  };
}

/**
 * Formatea los datos a CSV para exportación a Excel
 */
export function exportarReferidosCSV(referidos: ReferidoAlumno[]): string {
  const headers = [
    'ID',
    'Fecha Registro',
    'Alumno',
    'Edad',
    'Apoderado',
    'Teléfono Referencia',
    'Deporte / Taller',
    'Sede',
    'Auxiliar que Registró',
    'Estado',
    'Notas',
  ];

  const rows = referidos.map((r) => [
    r.id || '',
    r.created_at ? new Date(r.created_at).toLocaleString('es-PE') : '',
    `"${(r.nombre_alumno || '').replace(/"/g, '""')}"`,
    `"${r.edad_alumno || ''}"`,
    `"${(r.nombre_apoderado || '').replace(/"/g, '""')}"`,
    `"${r.telefono_referencia || ''}"`,
    `"${(r.deporte_interesado || '').replace(/"/g, '""')}"`,
    `"${(r.sede_nombre || '').replace(/"/g, '""')}"`,
    `"${(r.auxiliar_nombre || '').replace(/"/g, '""')}"`,
    r.estado || 'PENDIENTE',
    `"${(r.notas || '').replace(/"/g, '""')}"`,
  ]);

  return [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
}
