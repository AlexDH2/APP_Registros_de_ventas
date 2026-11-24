export type EstadoReferido = 'PENDIENTE' | 'CONTACTADO' | 'MATRICULADO' | 'NO_INTERESADO';

export interface ReferidoAlumno {
  id?: number | string;
  nombre_alumno: string;
  edad_alumno: string;
  nombre_apoderado: string;
  telefono_referencia: string;
  deporte_interesado: string;
  sede_id?: number | null;
  sede_nombre?: string;
  auxiliar_id?: number | null;
  auxiliar_nombre: string;
  estado?: EstadoReferido;
  notas?: string | null;
  created_at?: string;
  isOffline?: boolean;
}

export interface MetricasReferidos {
  total: number;
  pendientes: number;
  contactados: number;
  matriculados: number;
  noInteresados: number;
}
