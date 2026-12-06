// db.js
import pkg from 'pg';
import dotenv from 'dotenv';

dotenv.config();
const { Pool } = pkg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

export async function ensureRecoverySchema() {
  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.codigos_recuperacion (
        correo TEXT PRIMARY KEY,
        id_usuario INTEGER,
        codigo TEXT NOT NULL,
        verificado BOOLEAN DEFAULT FALSE,
        expira BIGINT NOT NULL
      );
    `);
    await pool.query(`
      CREATE OR REPLACE FUNCTION public.verificar_correo_recuperacion(p_correo TEXT)
      RETURNS JSONB
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, extensions
      AS $$
      DECLARE
        v_usuario RECORD;
      BEGIN
        SELECT id_usuario, nombre, correo, estado
        INTO v_usuario
        FROM public.usuarios
        WHERE LOWER(correo) = LOWER(TRIM(p_correo))
        LIMIT 1;

        IF NOT FOUND THEN
          RETURN jsonb_build_object(
            'ok', false,
            'status', 404,
            'mensaje', 'Este correo no está registrado. Debes registrarte primero.'
          );
        END IF;

        IF LOWER(COALESCE(v_usuario.estado, '')) <> 'activo' THEN
          RETURN jsonb_build_object(
            'ok', false,
            'status', 403,
            'mensaje', 'La cuenta asociada a este correo no está activa.'
          );
        END IF;

        RETURN jsonb_build_object(
          'ok', true,
          'id_usuario', v_usuario.id_usuario,
          'nombre', v_usuario.nombre,
          'correo', v_usuario.correo
        );
      END;
      $$;
    `);
    await pool.query(`
      CREATE OR REPLACE FUNCTION public.actualizar_password_recuperacion(p_correo TEXT, p_nueva_password TEXT)
      RETURNS JSONB
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, extensions
      AS $$
      DECLARE
        v_id INTEGER;
        v_hash TEXT;
      BEGIN
        v_hash := crypt(p_nueva_password, gen_salt('bf', 10));

        UPDATE public.usuarios
        SET contrasena_hash = v_hash
        WHERE LOWER(correo) = LOWER(TRIM(p_correo))
        RETURNING id_usuario INTO v_id;

        IF v_id IS NULL THEN
          RETURN jsonb_build_object(
            'ok', false,
            'mensaje', 'No se encontró la cuenta asociada a este correo.'
          );
        END IF;

        DELETE FROM public.codigos_recuperacion
        WHERE LOWER(correo) = LOWER(TRIM(p_correo));

        RETURN jsonb_build_object(
          'ok', true,
          'id_usuario', v_id,
          'mensaje', '¡Contraseña actualizada correctamente! Ya puedes iniciar sesión.'
        );
      END;
      $$;
    `);
    await pool.query(`
      CREATE OR REPLACE FUNCTION public.cambiar_password_usuario_rpc(
        p_correo TEXT,
        p_password_actual TEXT,
        p_nueva_password TEXT
      )
      RETURNS JSONB
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, extensions
      AS $$
      DECLARE
        v_usuario RECORD;
        v_nuevo_hash TEXT;
      BEGIN
        SELECT id_usuario, contrasena_hash, estado
        INTO v_usuario
        FROM public.usuarios
        WHERE LOWER(correo) = LOWER(TRIM(p_correo))
        LIMIT 1;

        IF NOT FOUND OR LOWER(COALESCE(v_usuario.estado, '')) <> 'activo' THEN
          RETURN jsonb_build_object('ok', false, 'mensaje', 'No se encontró una cuenta activa.');
        END IF;

        IF v_usuario.contrasena_hash IS NULL OR crypt(p_password_actual, v_usuario.contrasena_hash) <> v_usuario.contrasena_hash THEN
          RETURN jsonb_build_object('ok', false, 'mensaje', 'La contraseña actual es incorrecta.');
        END IF;

        IF crypt(p_nueva_password, v_usuario.contrasena_hash) = v_usuario.contrasena_hash THEN
          RETURN jsonb_build_object('ok', false, 'mensaje', 'La nueva contraseña debe ser diferente de la actual.');
        END IF;

        v_nuevo_hash := crypt(p_nueva_password, gen_salt('bf', 10));

        UPDATE public.usuarios
        SET contrasena_hash = v_nuevo_hash
        WHERE id_usuario = v_usuario.id_usuario;

        RETURN jsonb_build_object('ok', true, 'mensaje', '¡Tu contraseña se actualizó correctamente!');
      END;
      $$;
    `);
    await pool.query(`
      CREATE OR REPLACE FUNCTION public.registrar_usuario_rpc(
        p_nombre TEXT,
        p_correo TEXT,
        p_telefono TEXT,
        p_password TEXT
      )
      RETURNS JSONB
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, extensions
      AS $$
      DECLARE
        v_existente INTEGER;
        v_hash TEXT;
        v_usuario RECORD;
      BEGIN
        SELECT 1 INTO v_existente
        FROM public.usuarios
        WHERE LOWER(correo) = LOWER(TRIM(p_correo))
        LIMIT 1;

        IF v_existente IS NOT NULL THEN
          RETURN jsonb_build_object(
            'ok', false,
            'campo', 'correo',
            'mensaje', 'Este correo ya está registrado. Inicia sesión.'
          );
        END IF;

        v_hash := crypt(p_password, gen_salt('bf', 10));

        INSERT INTO public.usuarios (
          nombre, correo, contrasena_hash, telefono, tipo_comunidad, estado, fecha_registro
        )
        VALUES (
          TRIM(p_nombre),
          LOWER(TRIM(p_correo)),
          v_hash,
          TRIM(p_telefono),
          'Estudiante',
          'Activo',
          CURRENT_TIMESTAMP
        )
        RETURNING id_usuario, nombre, correo INTO v_usuario;

        RETURN jsonb_build_object(
          'ok', true,
          'mensaje', 'Usuario registrado con éxito.',
          'usuario', jsonb_build_object(
            'id_usuario', v_usuario.id_usuario,
            'nombre', v_usuario.nombre,
            'correo', v_usuario.correo,
            'esVendedor', false,
            'esRepartidor', false,
            'esModerador', false
          )
        );
      END;
      $$;
    `);
    await pool.query(`
      GRANT EXECUTE ON FUNCTION public.verificar_correo_recuperacion(TEXT) TO anon, authenticated, service_role;
      CREATE TABLE IF NOT EXISTS public.datos_transferencia_vendedor (
        id_vendedor INTEGER PRIMARY KEY REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE,
        banco VARCHAR(80) NOT NULL,
        titular VARCHAR(120) NOT NULL,
        clabe VARCHAR(32) NOT NULL,
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE public.pedidos
        ADD COLUMN IF NOT EXISTS costo_envio NUMERIC(10, 2) NOT NULL DEFAULT 0;
      ALTER TABLE public.pedidos
        ADD COLUMN IF NOT EXISTS aviso_envio_rechazado BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE public.pedido_repartos
        ADD COLUMN IF NOT EXISTS confirmacion_comprador VARCHAR(20) NOT NULL DEFAULT 'Aceptado';

      GRANT EXECUTE ON FUNCTION public.actualizar_password_recuperacion(TEXT, TEXT) TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.cambiar_password_usuario_rpc(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.registrar_usuario_rpc(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
      NOTIFY pgrst, 'reload schema';
    `);
  } catch (err) {
    console.error('Aviso al inicializar esquema de recuperación:', err.message);
  }
}

ensureRecoverySchema();

export async function initDB() {
  try {
    // Creación de Tablas
    await pool.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(255) NOT NULL,
        correo VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        carrera VARCHAR(255),
        telefono VARCHAR(50),
        es_emprendedor INTEGER DEFAULT 0,
        metodo_pago_pref VARCHAR(100) DEFAULT 'Efectivo',
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS productos (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(255) NOT NULL,
        tienda VARCHAR(255) NOT NULL,
        ubicacion VARCHAR(255) NOT NULL,
        precio NUMERIC(10, 2) NOT NULL,
        categoria VARCHAR(100) NOT NULL,
        vendedor_id INTEGER REFERENCES usuarios(id),
        allow_cancellation BOOLEAN DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS pedidos (
        id SERIAL PRIMARY KEY,
        comprador_id INTEGER NOT NULL REFERENCES usuarios(id),
        estado VARCHAR(50) DEFAULT 'En Camino',
        total NUMERIC(10, 2) NOT NULL,
        fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS detalles_pedido (
        id SERIAL PRIMARY KEY,
        pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
        producto_id INTEGER NOT NULL REFERENCES productos(id),
        cantidad INTEGER NOT NULL,
        precio_unitario NUMERIC(10, 2) NOT NULL
      );
    `);

    // Insertar catálogo inicial si está vacío
    const resCount = await pool.query('SELECT COUNT(*) FROM productos');
    if (parseInt(resCount.rows[0].count) === 0) {
      await pool.query(`
        INSERT INTO productos (nombre, tienda, ubicacion, precio, categoria, allow_cancellation) VALUES
        ('Torta de Jamón', 'Vende: Juan Pérez', 'Edificio L', 35, 'Comida', TRUE),
        ('Croissant Preparado', 'Vende: Ana Gómez', 'Kiosco Central', 45, 'Comida', TRUE),
        ('Rebanada de Pizza', 'Vende: Luis', 'Canchas', 25, 'Comida', FALSE),
        ('Fresas con Crema', 'Vende: María', 'Entrada Principal', 45, 'Postres', TRUE),
        ('Tartaletas de Frutas', 'Vende: Sofía', 'Edificio D', 30, 'Postres', TRUE),
        ('Memoria USB 32GB', 'Vende: Carlos', 'Biblioteca', 120, 'Tecnología', FALSE),
        ('Paquete 5 Folders', 'Vende: Diana', 'Biblioteca', 15, 'Papelería', TRUE),
        ('Coca-Cola 600ml', 'Vende: Juan Pérez', 'Edificio L', 20, 'Bebidas', TRUE),
        ('Arizona de Sandía', 'Vende: Luis', 'Canchas', 25, 'Bebidas', TRUE),
        ('Electrolit Fresa', 'Vende: Ana Gómez', 'Kiosco Central', 32, 'Bebidas', TRUE),
        ('Doritos Nacho', 'Vende: Pedro', 'Pasillo Central', 18, 'Sabritas', TRUE),
        ('Picafresas (10pz)', 'Vende: María', 'Entrada Principal', 15, 'Dulces', TRUE);
      `);
    }

    console.log('Conectado exitosamente a Supabase (PostgreSQL)');
  } catch (error) {
    console.error('Error al conectar o inicializar la BD:', error.message);
  }
}