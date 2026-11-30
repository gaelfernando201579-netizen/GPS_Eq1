import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { crearCargadorArchivo, validarImagen } from '../middleware/uploadMiddleware.js';

export const cargarFoto = crearCargadorArchivo('foto');

export async function subirFotoProducto(req, res) {
  const usuario = Number(req.usuario?.id);
  try {
    const rol = await pool.query(
      `SELECT 1 FROM public.usuario_roles ur JOIN public.roles r ON r.id_rol=ur.id_rol
       WHERE ur.id_usuario=$1 AND LOWER(TRIM(r.nombre))='vendedor'`,
      [usuario]
    );
    if (!rol.rowCount) {
      return res.status(403).json({ mensaje: 'Solo vendedores autorizados pueden subir fotografías.' });
    }
    const urlBase = String(process.env.SUPABASE_URL || 'https://asdodmbkcsvegssefcwd.supabase.co').replace(/\/$/, '');
    const clave = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
    if (!urlBase || !clave) {
      return res.status(503).json({ mensaje: 'Falta configurar Storage en el backend.' });
    }
    const imagen = await validarImagen(req.file);
    const ext = imagen.ext || 'jpg';
    const ruta = `fotos/${usuario}/${randomUUID()}.${ext}`;
    const r = await fetch(`${urlBase}/storage/v1/object/products/${ruta}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clave}`,
        apikey: clave,
        'Content-Type': imagen.mime || 'image/jpeg',
        'x-upsert': 'false'
      },
      body: imagen.buffer
    });
    if (!r.ok) {
      const fallo = await r.text();
      console.error('Storage:', r.status, fallo);
      return res.status(502).json({ mensaje: 'No se pudo guardar la foto en Storage. Revisa que exista el bucket products.' });
    }
    res.status(201).json({ imagen_url: `${urlBase}/storage/v1/object/public/products/${ruta}` });
  } catch (e) {
    console.error('Subiendo foto de producto:', e);
    res.status(e.status || 400).json({ mensaje: e.message || 'No se pudo subir la foto.' });
  }
}
