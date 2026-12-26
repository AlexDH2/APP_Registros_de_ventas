-- ==============================================================================
-- SCRIPT SQL: MÓDULO DE CAPTACIÓN DE REFERIDOS Y PROSPECTOS
-- Club - Academia Deportiva Campeones Lima
-- Compatible con PostgreSQL 14+ y Supabase
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.referidos_alumnos (
    id BIGSERIAL PRIMARY KEY,
    nombre_alumno TEXT NOT NULL,
    edad_alumno TEXT NOT NULL,            -- Ej: "7" o "7 años"
    nombre_apoderado TEXT NOT NULL,       -- Mamá, papá o tutor
    telefono_referencia TEXT NOT NULL,    -- Teléfono / WhatsApp de contacto
    deporte_interesado TEXT NOT NULL,     -- 'Fútbol' | 'Vóley' | 'Básquet' | 'Psicomotricidad' | 'Otro'
    sede_id INT REFERENCES public.sedes(id) ON DELETE SET NULL,
    sede_nombre TEXT,
    auxiliar_id INT REFERENCES public.usuarios(id) ON DELETE SET NULL,
    auxiliar_nombre TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'PENDIENTE', -- 'PENDIENTE' | 'CONTACTADO' | 'MATRICULADO' | 'NO_INTERESADO'
    notas TEXT,                           -- Observaciones adicionales
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices para búsquedas y filtros de alto rendimiento
CREATE INDEX IF NOT EXISTS idx_referidos_sede_id ON public.referidos_alumnos(sede_id);
CREATE INDEX IF NOT EXISTS idx_referidos_estado ON public.referidos_alumnos(estado);
CREATE INDEX IF NOT EXISTS idx_referidos_created_at ON public.referidos_alumnos(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referidos_telefono ON public.referidos_alumnos(telefono_referencia);

-- Seguridad RLS (Row Level Security) y permisos explícitos de Data API
ALTER TABLE public.referidos_alumnos ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.referidos_alumnos TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.referidos_alumnos_id_seq TO anon, authenticated;

-- Políticas de acceso
DROP POLICY IF EXISTS "Permitir lectura de referidos" ON public.referidos_alumnos;
CREATE POLICY "Permitir lectura de referidos" 
    ON public.referidos_alumnos FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Permitir insercion de referidos" ON public.referidos_alumnos;
CREATE POLICY "Permitir insercion de referidos" 
    ON public.referidos_alumnos FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir actualizacion de referidos" ON public.referidos_alumnos;
CREATE POLICY "Permitir actualizacion de referidos" 
    ON public.referidos_alumnos FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir eliminacion de referidos" ON public.referidos_alumnos;
CREATE POLICY "Permitir eliminacion de referidos" 
    ON public.referidos_alumnos FOR DELETE TO anon, authenticated USING (true);
