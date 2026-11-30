// Dirección única y centralizada del backend de CAMPY
export const API_URL = (import.meta.env.VITE_API_URL || 'https://gps-eq1.onrender.com').replace(/\/$/, '');

const esViteLocalDev =
  !import.meta.env.PROD &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
  window.location.protocol === 'http:';

export const URLS_RECUPERACION =
  esViteLocalDev && API_URL !== 'http://localhost:5000'
    ? ['http://localhost:5000', API_URL]
    : [API_URL];

// Almacenamiento seguro que prioriza SharedPreferences privadas nativas en Android (MODE_PRIVATE)
// con respaldo en localStorage cuando se ejecuta en navegador web.
export const almacenSeguro = {
  getItem(clave) {
    try {
      if (typeof window !== 'undefined' && typeof window.CampyNative?.obtenerDatoSeguro === 'function') {
        const valorNativo = window.CampyNative.obtenerDatoSeguro(String(clave));
        if (valorNativo !== null && valorNativo !== undefined && valorNativo !== '') {
          return valorNativo;
        }
      }
      return localStorage.getItem(clave);
    } catch {
      return null;
    }
  },

  setItem(clave, valor) {
    const strValor = String(valor ?? '');
    try {
      if (typeof window !== 'undefined' && typeof window.CampyNative?.guardarDatoSeguro === 'function') {
        window.CampyNative.guardarDatoSeguro(String(clave), strValor);
      }
    } catch (_) {}
    try {
      localStorage.setItem(clave, strValor);
    } catch (_) {}
  },

  removeItem(clave) {
    try {
      if (typeof window !== 'undefined' && typeof window.CampyNative?.eliminarDatoSeguro === 'function') {
        window.CampyNative.eliminarDatoSeguro(String(clave));
      }
    } catch (_) {}
    try {
      localStorage.removeItem(clave);
    } catch (_) {}
  },

  limpiarSesion() {
    const claves = [
      'campy_sesion_activa_v3',
      'campy_oauth_pendiente',
      'campy_token',
      'campy_usuario',
      'campy_pantalla'
    ];
    try {
      if (typeof window !== 'undefined' && typeof window.CampyNative?.limpiarSesionSegura === 'function') {
        window.CampyNative.limpiarSesionSegura();
      }
    } catch (_) {}
    claves.forEach((c) => {
      try {
        localStorage.removeItem(c);
      } catch (_) {}
    });
  }
};

export function obtenerTokenSesion() {
  return almacenSeguro.getItem('campy_token') || null;
}
