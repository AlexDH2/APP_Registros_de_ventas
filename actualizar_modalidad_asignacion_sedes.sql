-- ==============================================================================
-- SCRIPT SQL: ASIGNACIÓN DE SEDES PARA AUXILIARES DEPORTIVOS
-- Modalidades: INMEDIATO (Ciclo Regular) y VERANO (Temporada Vacacional)
-- Club - Academia Deportiva Campeones Lima
-- ==============================================================================

-- 1. Agregar columna modalidad en usuario_sedes si no existe
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND table_name = 'usuario_sedes' 
          AND column_name = 'modalidad'
    ) THEN
        ALTER TABLE public.usuario_sedes 
        ADD COLUMN modalidad TEXT NOT NULL DEFAULT 'INMEDIATO';
    END IF;
END $$;

-- Asegurar constraint check para modalidad ('INMEDIATO' | 'VERANO')
ALTER TABLE public.usuario_sedes DROP CONSTRAINT IF EXISTS usuario_sedes_modalidad_check;
ALTER TABLE public.usuario_sedes ADD CONSTRAINT usuario_sedes_modalidad_check 
    CHECK (modalidad IN ('INMEDIATO', 'VERANO'));

-- 2. Agregar fecha_inicio y notas en usuario_sedes para mayor control
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND table_name = 'usuario_sedes' 
          AND column_name = 'fecha_inicio'
    ) THEN
        ALTER TABLE public.usuario_sedes 
        ADD COLUMN fecha_inicio DATE DEFAULT CURRENT_DATE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND table_name = 'usuario_sedes' 
          AND column_name = 'notas_asignacion'
    ) THEN
        ALTER TABLE public.usuario_sedes 
        ADD COLUMN notas_asignacion TEXT;
    END IF;
END $$;

-- 3. Agregar modalidad_asignacion en usuarios para rápida visualización
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND table_name = 'usuarios' 
          AND column_name = 'modalidad_asignacion'
    ) THEN
        ALTER TABLE public.usuarios 
        ADD COLUMN modalidad_asignacion TEXT NOT NULL DEFAULT 'INMEDIATO';
    END IF;
END $$;

ALTER TABLE public.usuarios DROP CONSTRAINT IF EXISTS usuarios_modalidad_asignacion_check;
ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_modalidad_asignacion_check 
    CHECK (modalidad_asignacion IN ('INMEDIATO', 'VERANO'));

-- 4. Permisos de RLS para lectura y escritura
ALTER TABLE public.usuario_sedes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "permitir_todo_usuario_sedes" ON public.usuario_sedes;
CREATE POLICY "permitir_todo_usuario_sedes" ON public.usuario_sedes 
    FOR ALL TO anon, authenticated 
    USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.usuario_sedes TO anon, authenticated, service_role;
