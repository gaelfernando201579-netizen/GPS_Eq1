
import { API_URL, obtenerTokenSesion } from './config/api';

async function peticion(ruta, opciones = {}) {
  const token = obtenerTokenSesion();

  if (!token) {
    throw new Error('Inicia sesión nuevamente.');
  }

  const respuesta = await fetch(`${API_URL}${ruta}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...opciones.headers
    }
  });

  const datos = await respuesta.json().catch(() => ({}));

  if (!respuesta.ok) {
    throw new Error(
      datos.mensaje || 'Error al consultar las tarjetas.'
    );
  }

  return datos;
}

const notificar = () => {
  window.dispatchEvent(
    new Event('campy-tarjetas-actualizadas')
  );
};

export async function obtenerTarjetas() {
  return peticion('/api/tarjetas');
}

function detectarMarcaTarjeta(numero) {
  if (/^4/.test(numero)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(numero)) return 'Mastercard';
  if (/^3[47]/.test(numero)) return 'American Express';
  return 'Tarjeta';
}

export async function guardarTarjeta(_usuarioId, datos) {
  const titular = String(datos.titular || '').trim();
  const numero = String(datos.numero || '').replace(/\D/g, '');
  const vencDigitos = String(datos.vencimiento || '').replace(/\D/g, '');
  const vencimiento =
    vencDigitos.length === 4
      ? `${vencDigitos.slice(0, 2)}/${vencDigitos.slice(2)}`
      : String(datos.vencimiento || '').trim();
  const cvv = String(datos.cvv || '').replace(/\D/g, '');

  if (titular.length < 3 || titular.length > 80) {
    throw new Error('Ingresa el nombre del titular (entre 3 y 80 caracteres).');
  }

  if (!/^\d{16}$/.test(numero)) {
    throw new Error('Ingresa un número de tarjeta de 16 dígitos.');
  }

  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(vencimiento)) {
    throw new Error('Ingresa un vencimiento válido en formato MM/AA (mes entre 01 y 12).');
  }

  if (!/^\d{3,4}$/.test(cvv)) {
    throw new Error('Ingresa un código CVV válido de 3 o 4 dígitos.');
  }

  const tarjeta = await peticion('/api/tarjetas', {
    method: 'POST',
    body: JSON.stringify({
      titular,
      marca: detectarMarcaTarjeta(numero),
      ultimos4: numero.slice(-4),
      vencimiento
    })
  });

  notificar();
  return tarjeta;
}

export async function eliminarTarjeta(_usuarioId, id) {
  await peticion(
    `/api/tarjetas/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );

  notificar();
}

export async function predeterminarTarjeta(id) {
  await peticion(
    `/api/tarjetas/${encodeURIComponent(id)}/predeterminada`,
    { method: 'PATCH' }
  );

  notificar();
}
