-- ==============================================================================
-- FIX DE AUDITORÍA INTEGRAL DE BASE DE DATOS (IDEMPOTENTE)
-- Ejecutar en Supabase SQL Editor (Proyecto: fqhspcbxtggckuurdbtc)
-- Resuelve los 4xx / esquemas desincronizados detectados en la auditoría.
-- ==============================================================================

-- 1. Crear tabla referidos_alumnos si no existe (resuelve HTTP 404)
CREATE TABLE IF NOT EXISTS public.referidos_alumnos (
    id BIGSERIAL PRIMARY KEY,
    nombre_alumno TEXT NOT NULL,
    edad_alumno TEXT NOT NULL,
    nombre_apoderado TEXT NOT NULL,
    telefono_referencia TEXT NOT NULL,
    deporte_interesado TEXT NOT NULL,
    sede_id INT REFERENCES public.sedes(id) ON DELETE SET NULL,
    sede_nombre TEXT,
    auxiliar_id INT REFERENCES public.usuarios(id) ON DELETE SET NULL,
    auxiliar_nombre TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'PENDIENTE',
    notas TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referidos_sede_id ON public.referidos_alumnos(sede_id);
CREATE INDEX IF NOT EXISTS idx_referidos_estado ON public.referidos_alumnos(estado);
CREATE INDEX IF NOT EXISTS idx_referidos_created_at ON public.referidos_alumnos(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referidos_telefono ON public.referidos_alumnos(telefono_referencia);

ALTER TABLE public.referidos_alumnos ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.referidos_alumnos TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.referidos_alumnos_id_seq TO anon, authenticated;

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


-- 2. Agregar columnas de modalidad en usuarios y usuario_sedes (resuelve HTTP 400)
ALTER TABLE public.usuarios
    ADD COLUMN IF NOT EXISTS modalidad_asignacion TEXT NOT NULL DEFAULT 'INMEDIATO';

ALTER TABLE public.usuario_sedes
    ADD COLUMN IF NOT EXISTS modalidad TEXT NOT NULL DEFAULT 'INMEDIATO';


-- 3. Asegurar RPCs decrementar_stock_sede e incrementar_stock_sede sin fallar por updated_at
ALTER TABLE public.inventario_bebidas
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

DROP FUNCTION IF EXISTS public.decrementar_stock_sede(INT, INT, INT);
DROP FUNCTION IF EXISTS public.decrementar_stock_sede(BIGINT, INT, INT);

CREATE OR REPLACE FUNCTION public.decrementar_stock_sede(
    p_sede_id INT,
    p_agua INT,
    p_gatorade INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.inventario_bebidas
    SET
        agua_cantidad = GREATEST(0, COALESCE(agua_cantidad, 0) - GREATEST(0, COALESCE(p_agua, 0))),
        gatorade_cantidad = GREATEST(0, COALESCE(gatorade_cantidad, 0) - GREATEST(0, COALESCE(p_gatorade, 0)))
    WHERE sede_id = p_sede_id;
END;
$$;

DROP FUNCTION IF EXISTS public.incrementar_stock_sede(INT, INT, INT);
DROP FUNCTION IF EXISTS public.incrementar_stock_sede(BIGINT, INT, INT);

CREATE OR REPLACE FUNCTION public.incrementar_stock_sede(
    p_sede_id INT,
    p_agua INT,
    p_gatorade INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.inventario_bebidas
    SET
        agua_cantidad = COALESCE(agua_cantidad, 0) + GREATEST(0, COALESCE(p_agua, 0)),
        gatorade_cantidad = COALESCE(gatorade_cantidad, 0) + GREATEST(0, COALESCE(p_gatorade, 0))
    WHERE sede_id = p_sede_id;

    IF NOT FOUND THEN
        INSERT INTO public.inventario_bebidas (sede_id, agua_cantidad, gatorade_cantidad)
        VALUES (
            p_sede_id,
            GREATEST(0, COALESCE(p_agua, 0)),
            GREATEST(0, COALESCE(p_gatorade, 0))
        );
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.decrementar_stock_sede(INT, INT, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.incrementar_stock_sede(INT, INT, INT) TO anon, authenticated;


-- 4. Políticas DELETE para pre_registros_entradas y Storage (bucket comprobantes)
ALTER TABLE public.pre_registros_entradas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir eliminacion publica de pre_registros" ON public.pre_registros_entradas;
CREATE POLICY "Permitir eliminacion publica de pre_registros"
    ON public.pre_registros_entradas FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Permitir eliminacion anonima en comprobantes" ON storage.objects;
CREATE POLICY "Permitir eliminacion anonima en comprobantes"
    ON storage.objects FOR DELETE TO anon, authenticated
    USING (bucket_id = 'comprobantes');


-- 5. Normalizar rol del usuario @logistica (de AUXILIAR a LOGISTICA)
UPDATE public.usuarios
SET rol = 'LOGISTICA'
WHERE LOWER(TRIM(username)) = 'logistica'
  AND UPPER(TRIM(rol)) <> 'LOGISTICA';


-- 6. Fusionar y limpiar sede duplicada 'Simon Bolivar' (id=7) hacia 'Simón Bolívar' (id=3)
DO $$
DECLARE
    v_keep_id INT;
    v_dup_id INT;
    v_dup_agua INT := 0;
    v_dup_gat INT := 0;
BEGIN
    SELECT id INTO v_keep_id
    FROM public.sedes
    WHERE id = 3 AND LOWER(nombre) LIKE '%sim%bol%'
    LIMIT 1;

    SELECT id INTO v_dup_id
    FROM public.sedes
    WHERE id = 7 AND LOWER(nombre) LIKE '%sim%bol%'
    LIMIT 1;

    IF v_keep_id IS NOT NULL AND v_dup_id IS NOT NULL THEN
        -- Reasignar usuario_sedes evitando duplicados
        DELETE FROM public.usuario_sedes us_dup
        WHERE us_dup.sede_id = v_dup_id
          AND EXISTS (
              SELECT 1 FROM public.usuario_sedes us_keep
              WHERE us_keep.usuario_id = us_dup.usuario_id AND us_keep.sede_id = v_keep_id
          );
        UPDATE public.usuario_sedes SET sede_id = v_keep_id WHERE sede_id = v_dup_id;

        -- Sumar stock de inventario_bebidas si existiera en la sede duplicada
        SELECT COALESCE(agua_cantidad, 0), COALESCE(gatorade_cantidad, 0)
        INTO v_dup_agua, v_dup_gat
        FROM public.inventario_bebidas
        WHERE sede_id = v_dup_id
        LIMIT 1;

        IF FOUND THEN
            UPDATE public.inventario_bebidas
            SET agua_cantidad = agua_cantidad + v_dup_agua,
                gatorade_cantidad = gatorade_cantidad + v_dup_gat
            WHERE sede_id = v_keep_id;
            DELETE FROM public.inventario_bebidas WHERE sede_id = v_dup_id;
        END IF;

        -- Reasignar registros operativos vinculados de forma segura si existen las tablas
        IF to_regclass('public.ventas') IS NOT NULL THEN
            UPDATE public.ventas SET sede_id = v_keep_id WHERE sede_id = v_dup_id;
        END IF;
        IF to_regclass('public.cajas') IS NOT NULL THEN
            UPDATE public.cajas SET sede_id = v_keep_id WHERE sede_id = v_dup_id;
        END IF;
        IF to_regclass('public.pedidos_sede') IS NOT NULL THEN
            UPDATE public.pedidos_sede SET sede_id = v_keep_id WHERE sede_id = v_dup_id;
        END IF;
        IF to_regclass('public.mermas') IS NOT NULL THEN
            UPDATE public.mermas SET sede_id = v_keep_id WHERE sede_id = v_dup_id;
        END IF;
        IF to_regclass('public.entregas') IS NOT NULL THEN
            UPDATE public.entregas SET sede_destino_id = v_keep_id WHERE sede_destino_id = v_dup_id;
        END IF;
        IF to_regclass('public.traspasos') IS NOT NULL THEN
            UPDATE public.traspasos SET sede_origen_id = v_keep_id WHERE sede_origen_id = v_dup_id;
            UPDATE public.traspasos SET sede_destino_id = v_keep_id WHERE sede_destino_id = v_dup_id;
        END IF;
        IF to_regclass('public.referidos_alumnos') IS NOT NULL THEN
            UPDATE public.referidos_alumnos SET sede_id = v_keep_id WHERE sede_id = v_dup_id;
        END IF;

        DELETE FROM public.sedes WHERE id = v_dup_id;
    END IF;
END $$;
