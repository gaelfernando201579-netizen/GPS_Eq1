import { pool } from '../config/db.js';

export async function obtenerPerfil(req, res) {
  try {
    const usuario = await pool.query(
      'SELECT id, nombre, correo, carrera, telefono, es_emprendedor FROM usuarios WHERE id = $1',
      [req.usuario.id]
    );
    res.json(usuario.rows[0]);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener perfil', error: error.message });
  }
}

export async function actualizarPerfil(req, res) {
  const { nombre, carrera, telefono, es_emprendedor } = req.body;
  try {
    await pool.query(
      `UPDATE usuarios SET 
        nombre = COALESCE($1, nombre),
        carrera = COALESCE($2, carrera),
        telefono = COALESCE($3, telefono),
        es_emprendedor = COALESCE($4, es_emprendedor)
      WHERE id = $5`,
      [
        nombre || null, 
        carrera || null, 
        telefono || null, 
        es_emprendedor !== undefined ? (es_emprendedor ? 1 : 0) : null, 
        req.usuario.id
      ]
    );

    res.json({ mensaje: 'Perfil actualizado correctamente' });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al actualizar perfil', error: error.message });
  }
}

async function tieneRolVendedor(usuarioId) {
  const r = await pool.query(
    `SELECT 1
     FROM public.usuario_roles ur
     JOIN public.roles r ON r.id_rol = ur.id_rol
     WHERE ur.id_usuario = $1
       AND LOWER(TRIM(r.nombre)) = 'vendedor'
     LIMIT 1`,
    [usuarioId]
  );
  return r.rowCount > 0;
}

export async function obtenerDatosTransferenciaPropio(req, res) {
  const usuarioId = Number(req.usuario?.id);
  if (!Number.isSafeInteger(usuarioId) || usuarioId < 1) {
    return res.status(401).json({ mensaje: 'Sesión inválida.' });
  }

  try {
    const r = await pool.query(
      `SELECT banco, titular, clabe, fecha_actualizacion
       FROM public.datos_transferencia_vendedor
       WHERE id_vendedor = $1`,
      [usuarioId]
    );
    res.set('Cache-Control', 'no-store').json({
      datosTransferencia: r.rows[0] || null
    });
  } catch (error) {
    console.error('Error al obtener datos de transferencia:', error);
    res.status(500).json({ mensaje: 'No se pudieron consultar tus datos de transferencia.' });
  }
}

export async function guardarDatosTransferenciaVendedor(req, res) {
  const usuarioId = Number(req.usuario?.id);
  if (!Number.isSafeInteger(usuarioId) || usuarioId < 1) {
    return res.status(401).json({ mensaje: 'Sesión inválida.' });
  }

  const banco = String(req.body?.banco || '').trim().replace(/\s+/g, ' ');
  const clabe = String(req.body?.clabe || '').replace(/[\s-]+/g, '');

  if (banco.length < 2 || banco.length > 80) {
    return res.status(400).json({ mensaje: 'Ingresa un nombre de banco válido (2 a 80 caracteres).' });
  }
  if (!/^\d{16,20}$/.test(clabe)) {
    return res.status(400).json({ mensaje: 'Ingresa una CLABE (18 dígitos) o número de cuenta/tarjeta válido (16 a 20 dígitos).' });
  }

  try {
    if (!await tieneRolVendedor(usuarioId)) {
      return res.status(403).json({ mensaje: 'Solo los vendedores pueden registrar datos para transferencia.' });
    }

    const userRes = await pool.query(
      'SELECT nombre FROM public.usuarios WHERE id_usuario = $1 LIMIT 1',
      [usuarioId]
    );
    const titular = String(userRes.rows[0]?.nombre || req.body?.titular || '').trim().replace(/\s+/g, ' ');
    if (titular.length < 3 || titular.length > 120) {
      return res.status(400).json({ mensaje: 'No se pudo obtener el nombre del titular de tu perfil.' });
    }

    const r = await pool.query(
      `INSERT INTO public.datos_transferencia_vendedor (id_vendedor, banco, titular, clabe, fecha_actualizacion)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (id_vendedor) DO UPDATE
       SET banco = EXCLUDED.banco,
           titular = EXCLUDED.titular,
           clabe = EXCLUDED.clabe,
           fecha_actualizacion = NOW()
       RETURNING banco, titular, clabe, fecha_actualizacion`,
      [usuarioId, banco, titular, clabe]
    );

    return res.json({
      mensaje: 'Datos para transferencia guardados correctamente.',
      datosTransferencia: r.rows[0]
    });
  } catch (error) {
    console.error('Error al guardar datos de transferencia:', error);
    return res.status(500).json({ mensaje: 'No se pudieron guardar los datos de transferencia.' });
  }
}

export async function obtenerDatosTransferenciaPorVendedor(req, res) {
  const vendedorId = Number(req.params.id);
  if (!Number.isSafeInteger(vendedorId) || vendedorId < 1) {
    return res.status(400).json({ mensaje: 'Vendedor inválido.' });
  }

  try {
    const r = await pool.query(
      `SELECT u.id_usuario AS id_vendedor,
              u.nombre AS vendedor_nombre,
              dtv.banco,
              dtv.titular,
              dtv.clabe
       FROM public.usuarios u
       LEFT JOIN public.datos_transferencia_vendedor dtv
         ON dtv.id_vendedor = u.id_usuario
       WHERE u.id_usuario = $1`,
      [vendedorId]
    );

    if (!r.rowCount) {
      return res.status(404).json({ mensaje: 'Vendedor no encontrado.' });
    }

    const fila = r.rows[0];
    return res.set('Cache-Control', 'no-store').json({
      idVendedor: fila.id_vendedor,
      vendedorNombre: fila.vendedor_nombre,
      datosTransferencia: fila.clabe
        ? { banco: fila.banco, titular: fila.titular, clabe: fila.clabe }
        : null
    });
  } catch (error) {
    console.error('Error al consultar datos de transferencia del vendedor:', error);
    return res.status(500).json({ mensaje: 'No se pudieron consultar los datos de transferencia.' });
  }
}