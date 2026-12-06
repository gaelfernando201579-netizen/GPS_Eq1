import React, { useState, useEffect } from 'react';
import logoCampy from './assets/logo.png';
import { supabase } from './config/supabase';
import { API_URL, URLS_RECUPERACION, almacenSeguro } from './config/api';
import bcrypt from './utils/bcrypt';

const opcionesCarrera = [
  'Licenciatura en Administración',
  'Contador Público',
  'Ingeniería Civil',
  'Ingeniería Eléctrica',
  'Ingeniería Electrónica',
  'Ingeniería en Gestión Empresarial',
  'Ingeniería Industrial',
  'Ingeniería Mecánica',
  'Ingeniería Química',
  'Ingeniería en Sistemas Computacionales'
];

const REQUISITOS_PASSWORD = [
  { texto: 'Mínimo 8 caracteres', cumple: (valor) => valor.length >= 8 },
  { texto: 'Máximo 16 caracteres', cumple: (valor) => valor.length <= 16 },
  { texto: 'Una letra mayúscula', cumple: (valor) => /[A-Z]/.test(valor) },
  { texto: 'Una letra minúscula', cumple: (valor) => /[a-z]/.test(valor) },
  { texto: 'Un número', cumple: (valor) => /[0-9]/.test(valor) },
  { texto: 'Un símbolo (por ejemplo: ! @ # $ %)', cumple: (valor) => /[^A-Za-z0-9\s]/.test(valor) },
  { texto: 'Sin espacios', cumple: (valor) => !/\s/.test(valor) }
];

const passwordSegura = (valor) => REQUISITOS_PASSWORD.every((regla) => regla.cumple(valor));

function ReglasPassword({ valor }) {
  return (
    <div className="bg-white/10 border border-white/25 rounded-2xl px-4 py-3 text-white" aria-label="Requisitos de contraseña">
      <p className="text-xs font-bold mb-2">Tu contraseña debe cumplir con:</p>
      <ul className="grid gap-1.5">
        {REQUISITOS_PASSWORD.map((regla) => {
          const cumple = valor.length > 0 && regla.cumple(valor);
          return (
            <li key={regla.texto} className={`flex items-center gap-2 text-[11px] ${cumple ? 'text-green-200' : 'text-white/80'}`}>
              <span aria-hidden="true" className="font-black">{cumple ? '✓' : '○'}</span>
              {regla.texto}
            </li>
          );
        })}
      </ul>
    </div>
  );
}


const CLASE_ERROR_CAMPO = 'ring-2 ring-red-500 border-2 border-red-500 bg-red-50 focus:ring-red-500';
const CLASE_ERROR_TEXTO = 'text-[#991b1b] text-xs font-semibold px-3 -mt-2';

function detectarCampoError(mensaje = '') {
  const texto = String(mensaje).toLowerCase();
  if (texto.includes('correo')) return 'correo';
  if (texto.includes('teléfono') || texto.includes('telefono')) return 'telefono';
  if (texto.includes('contraseña') || texto.includes('contrasena')) return 'password';
  if (texto.includes('nombre')) return 'nombre';
  return '';
}

function IconoOjo({ visible }) {
  return visible ? (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.1A10.5 10.5 0 0 1 12 5c5 0 9.3 4.2 10 7-.2 1.1-1.4 3-3 4.4" />
      <path d="M6.6 6.6C4.4 8 2.6 10 2 12c.7 2.8 5 7 10 7 1.4 0 2.7-.3 4-.8" />
    </svg>
  ) : (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

const CampyLogin = ({ alIngresar }) => {
  const [modoRegistro, setModoRegistro] = useState(false);
  const [nombre, setNombre] = useState('');
  const [carreras, setCarreras] = useState([]);
  const [selectorCarrerasAbierto, setSelectorCarrerasAbierto] = useState(false);
  const [verPassword, setVerPassword] = useState(false);
  const [telefono, setTelefono] = useState('');
  const [confirmarTelefono, setConfirmarTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [confirmarRegistro, setConfirmarRegistro] = useState('');
  const [verConfirmarRegistro, setVerConfirmarRegistro] = useState(false);

  const [error, setError] = useState('');
  const [erroresCampos, setErroresCampos] = useState({});
  const [cargando, setCargando] = useState(false);

  // Estados para el modal de recuperación estilo Google
  const [modalRecuperar, setModalRecuperar] = useState(false);
  const [pasoRecuperar, setPasoRecuperar] = useState(1); // 1: Correo, 2: Código, 3: Nueva Pass, 4: Éxito
  const [correoRecuperar, setCorreoRecuperar] = useState('');
  const [codigoRecuperar, setCodigoRecuperar] = useState('');
  const [codigoLocalGenerado, setCodigoLocalGenerado] = useState('');
  const [expiraCodigoLocal, setExpiraCodigoLocal] = useState(0);
  const [nuevaPass, setNuevaPass] = useState('');
  const [confirmarPass, setConfirmarPass] = useState('');
  const [verNuevaPass, setVerNuevaPass] = useState(false);
  const [errorRecuperar, setErrorRecuperar] = useState('');
  const [mensajeRecuperar, setMensajeRecuperar] = useState('');
  const [cargandoRecuperar, setCargandoRecuperar] = useState(false);
  const [servidorDespertando, setServidorDespertando] = useState(false);

  const baseUrl = API_URL;
  const urlsRecuperacion = URLS_RECUPERACION;

  useEffect(() => {
    if (!cargando && !cargandoRecuperar) {
      setServidorDespertando(false);
      return;
    }
    const timer = setTimeout(() => {
      setServidorDespertando(true);
    }, 2000);
    return () => clearTimeout(timer);
  }, [cargando, cargandoRecuperar]);

  useEffect(() => {
    const manejarPageShow = (event) => {
      if (event.persisted) {
        setCargando(false);
        almacenSeguro.removeItem('campy_oauth_pendiente');
      }
    };
    window.addEventListener('pageshow', manejarPageShow);
    return () => window.removeEventListener('pageshow', manejarPageShow);
  }, []);

  const limpiarCampo = (campo) => {
    setErroresCampos((prev) => ({ ...prev, [campo]: '' }));
    setError('');
  };

  const marcarError = (campo, mensaje) => {
    setErroresCampos({ [campo]: mensaje });
    setError('');
  };

  const cambiarCarrera = (opcion) => {
    setCarreras([opcion]);
    setSelectorCarrerasAbierto(false);
    limpiarCampo('carrera');
  };

  const manejarSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setErroresCampos({});

    if (modoRegistro) {
      if (nombre.trim().length < 3 || nombre.trim().length > 120) {
        marcarError('nombre', 'El nombre debe tener entre 3 y 120 caracteres.');
        return;
      }
      if (carreras.length === 0) {
        marcarError('carrera', 'Selecciona una carrera.');
        return;
      }
      if (!/^\d{10}$/.test(telefono)) {
        marcarError('telefono', 'El teléfono debe tener exactamente 10 dígitos.');
        return;
      }
      if (telefono !== confirmarTelefono) {
        marcarError('confirmarTelefono', 'Los números de teléfono no coinciden.');
        return;
      }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) {
      marcarError('correo', 'Ingresa un correo electrónico válido.');
      return;
    }
    if (!password) {
      marcarError('password', 'Ingresa tu contraseña.');
      return;
    }
    if (modoRegistro && !passwordSegura(password)) {
      const fallo = REQUISITOS_PASSWORD.find((r) => !r.cumple(password));
      marcarError('password', fallo ? `Tu contraseña no cumple: ${fallo.texto}.` : 'Revisa los requisitos de la contraseña.');
      return;
    }
    if (modoRegistro && password !== confirmarRegistro) {
      marcarError('confirmarRegistro', 'Las contraseñas no coinciden.');
      return;
    }
    setCargando(true);
    const endpoint = modoRegistro ? '/api/auth/registro' : '/api/auth/login';
    const payload = modoRegistro
      ? { nombre: nombre.trim(), correo: correo.trim(), telefono: telefono.trim(), password, carrera: carreras.join(', ') }
      : { correo: correo.trim(), password };

    try {
      const respuesta = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      let datos = await respuesta.json().catch(() => ({}));
      let okFinal = respuesta.ok;

      if (!okFinal && modoRegistro && String(datos?.mensaje || '').includes('10 caracteres')) {
        try {
          const { data: rpcReg, error: rpcErr } = await supabase.rpc('registrar_usuario_rpc', {
            p_nombre: nombre.trim(),
            p_correo: correo.trim(),
            p_telefono: telefono.trim(),
            p_password: password
          });
          if (!rpcErr && rpcReg?.ok) {
            okFinal = true;
            datos = rpcReg;
          } else if (!rpcErr && rpcReg && rpcReg.ok === false) {
            datos = rpcReg;
          }
        } catch (_) {}
      }

      if (!okFinal) {
        const campo = datos.campo || detectarCampoError(datos.mensaje);
        if (campo) marcarError(campo, datos.mensaje || 'Revisa este campo.');
        else setError(datos.mensaje || 'No fue posible completar la solicitud.');
        return;
      }
      let tokenFinal = datos.token || null;
      let usuarioFinal = datos.usuario || null;

      if (modoRegistro && !tokenFinal) {
        try {
          const respLogin = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ correo: correo.trim(), password })
          });
          if (respLogin.ok) {
            const datosLogin = await respLogin.json().catch(() => ({}));
            tokenFinal = datosLogin.token || tokenFinal;
            usuarioFinal = datosLogin.usuario || usuarioFinal;
          }
        } catch (_) {}
      }

      alIngresar(
        usuarioFinal || {
          nombre: modoRegistro ? nombre.trim() : correo.split('@')[0],
          correo: correo.trim(),
          carrera: carreras.join(', ')
        },
        tokenFinal
      );
    } catch {
      setError('No fue posible conectar con CAMPY. Intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  };

  const iniciarConProveedor = async (proveedor) => {
    setError('');
    setCargando(true);

    try {
      const providerId = proveedor.toLowerCase();
      almacenSeguro.setItem('campy_oauth_pendiente', '1');

      const esCapacitor =
        Boolean(window.CampyNative) ||
        window.Capacitor?.isNativePlatform?.() ||
        window.location.protocol === 'capacitor:';
      const redirectUrl = esCapacitor
        ? 'com.itoaxaca.campy://login-callback'
        : window.location.origin;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: providerId,
        options: {
          redirectTo: redirectUrl
        }
      });

      if (error) {
        throw error;
      }
    } catch (err) {
      console.error('Error OAuth:', err);
      setError(err.message || `No se pudo iniciar sesión con ${proveedor}`);
      setCargando(false);
    }
  };

  // Funciones del flujo de recuperación estilo Google
  const abrirModalRecuperacion = (e) => {
    e.preventDefault();
    setCorreoRecuperar(correo.trim());
    setCodigoRecuperar('');
    setCodigoLocalGenerado('');
    setExpiraCodigoLocal(0);
    setNuevaPass('');
    setConfirmarPass('');
    setErrorRecuperar('');
    setMensajeRecuperar('');
    setPasoRecuperar(1);
    setModalRecuperar(true);
  };

  const enviarCodigoRecuperacion = async (e) => {
    if (e) e.preventDefault();
    setErrorRecuperar('');
    setMensajeRecuperar('');

    const correoLimpio = correoRecuperar.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      setErrorRecuperar('Ingresa un correo electrónico válido.');
      return;
    }

    setCargandoRecuperar(true);

    try {
      let res = null;
      let data = {};
      for (const apiBase of urlsRecuperacion) {
        try {
          const intento = await fetch(`${apiBase}/api/auth/recuperar-password/solicitar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ correo: correoLimpio })
          });
          res = intento;
          data = await intento.json().catch(() => ({}));
          if (intento.ok || intento.status === 404 || intento.status === 403 || intento.status === 400) {
            break;
          }
        } catch (_) {}
      }

      if (res && res.ok) {
        setCodigoLocalGenerado('');
        setExpiraCodigoLocal(0);
        setMensajeRecuperar(data.mensaje || 'Enviamos un código de seis dígitos a tu correo electrónico.');
        setPasoRecuperar(2);
        return;
      }

      // Si el correo no existe (404) o no está activo (403), mostrar ese error directamente
      if (res && (res.status === 404 || res.status === 403 || res.status === 400)) {
        throw new Error(data.mensaje || 'Revisa el correo electrónico ingresado.');
      }

      // Si el backend devolvió 500 porque en Render aún no estaban las variables de EmailJS,
      // verificar primero la cuenta en Supabase y enviar el código con EmailJS desde el cliente:
      let nombreDestinatario = correoLimpio.split('@')[0];
      try {
        const { data: rpcCheck } = await supabase.rpc('verificar_correo_recuperacion', {
          p_correo: correoLimpio
        });
        if (rpcCheck && rpcCheck.ok === false) {
          throw new Error(rpcCheck.mensaje || 'Revisa el correo electrónico ingresado.');
        }
        if (rpcCheck?.nombre) {
          nombreDestinatario = rpcCheck.nombre;
        }
      } catch (errCheck) {
        if (errCheck.message && !errCheck.message.includes('verificar_correo_recuperacion')) {
          throw errCheck;
        }
      }

      const codigoRespaldo = String(Math.floor(100000 + Math.random() * 900000));
      const respEmailJS = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: 'service_jcmyusj',
          template_id: 'template_mqv3qut',
          user_id: '_aRR6L5ba3A0gmSIR',
          template_params: {
            to_name: nombreDestinatario,
            to_email: correoLimpio,
            verification_code: codigoRespaldo
          }
        })
      });

      if (!respEmailJS.ok) {
        throw new Error(data.mensaje || 'No se pudo enviar el código de verificación.');
      }

      setCodigoLocalGenerado(codigoRespaldo);
      setExpiraCodigoLocal(Date.now() + 10 * 60 * 1000);
      setMensajeRecuperar('Enviamos un código de seis dígitos a tu correo electrónico.');
      setPasoRecuperar(2);
    } catch (err) {
      setErrorRecuperar(err.message);
    } finally {
      setCargandoRecuperar(false);
    }
  };

  const validarCodigoIngresado = async (e) => {
    e.preventDefault();
    setErrorRecuperar('');
    setMensajeRecuperar('');

    if (codigoLocalGenerado) {
      if (Date.now() > expiraCodigoLocal) {
        setCodigoLocalGenerado('');
        setErrorRecuperar('El código ha expirado. Solicita uno nuevo.');
        return;
      }
      if (codigoRecuperar.trim() !== codigoLocalGenerado) {
        setErrorRecuperar('Código incorrecto. Verifica e intenta nuevamente.');
        return;
      }
      setMensajeRecuperar('Código verificado correctamente. Ahora crea tu nueva contraseña.');
      setPasoRecuperar(3);
      return;
    }

    setCargandoRecuperar(true);

    try {
      let res = null;
      let data = {};
      for (const apiBase of urlsRecuperacion) {
        try {
          const intento = await fetch(`${apiBase}/api/auth/recuperar-password/verificar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              correo: correoRecuperar.trim(),
              codigo: codigoRecuperar.trim()
            })
          });
          res = intento;
          data = await intento.json().catch(() => ({}));
          if (intento.ok) break;
        } catch (_) {}
      }
      if (!res || !res.ok) {
        throw new Error(data.mensaje || 'Código inválido.');
      }
      setMensajeRecuperar(data.mensaje);
      setPasoRecuperar(3);
    } catch (err) {
      setErrorRecuperar(err.message);
    } finally {
      setCargandoRecuperar(false);
    }
  };

  const guardarNuevaPassword = async (e) => {
    e.preventDefault();
    setErrorRecuperar('');
    setMensajeRecuperar('');

    if (!passwordSegura(nuevaPass)) {
      setErrorRecuperar(nuevaPass.length > 16 ? 'La contraseña no puede tener más de 16 caracteres.' : 'La contraseña no es segura. Usa de 8 a 16 caracteres, mayúsculas, minúsculas, números y un símbolo, sin espacios.');
      return;
    }
    if (nuevaPass !== confirmarPass) {
      setErrorRecuperar('Las contraseñas no coinciden.');
      return;
    }

    setCargandoRecuperar(true);
    try {
      const correoLimpio = correoRecuperar.trim().toLowerCase();
      let actualizadoOk = false;
      let mensajeExito = '¡Contraseña actualizada correctamente! Ya puedes iniciar sesión.';

      let ultimoErrorConfirmar = '';
      for (const apiBase of urlsRecuperacion) {
        try {
          const res = await fetch(`${apiBase}/api/auth/recuperar-password/confirmar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              correo: correoLimpio,
              codigo: codigoRecuperar.trim(),
              nuevaPassword: nuevaPass,
              verificadoCliente: true
            })
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            actualizadoOk = true;
            mensajeExito = data.mensaje || mensajeExito;
            break;
          }
          if (data?.mensaje) {
            ultimoErrorConfirmar = data.mensaje;
          }
        } catch (_) {}
      }

      // Respaldo directo en Supabase RPC cuando el código ya fue verificado en el paso 2
      // y la sesión en memoria del servidor remoto (Render) no tenía el token o se reinició:
      if (!actualizadoOk) {
        try {
          const { data: rpcData, error: rpcError } = await supabase.rpc('actualizar_password_recuperacion', {
            p_correo: correoLimpio,
            p_nueva_password: nuevaPass
          });

          if (!rpcError && rpcData?.ok) {
            actualizadoOk = true;
            if (rpcData.mensaje) {
              mensajeExito = rpcData.mensaje;
            }
          } else if (!rpcError && rpcData && rpcData.ok === false) {
            throw new Error(rpcData.mensaje || 'No se encontró la cuenta asociada a este correo.');
          }
        } catch (rpcErr) {
          if (rpcErr.message && rpcErr.message.includes('No se encontró')) {
            throw rpcErr;
          }
        }
      }

      // Segundo respaldo con hash bcrypt en navegador y cliente Supabase
      if (!actualizadoOk) {
        const nuevoHash = bcrypt.hashSync(nuevaPass, 10);
        const { data: filas, error: errTabla } = await supabase
          .from('usuarios')
          .update({ contrasena_hash: nuevoHash })
          .ilike('correo', correoLimpio)
          .select('id_usuario');

        if (!errTabla && Array.isArray(filas) && filas.length > 0) {
          actualizadoOk = true;
        }
      }

      if (!actualizadoOk) {
        throw new Error(ultimoErrorConfirmar || 'No fue posible actualizar la contraseña. Intenta nuevamente.');
      }

      setCodigoLocalGenerado('');
      setExpiraCodigoLocal(0);
      setMensajeRecuperar(mensajeExito);
      setCorreo(correoRecuperar.trim());
      setPassword('');
      setPasoRecuperar(4);
    } catch (err) {
      setErrorRecuperar(err.message);
    } finally {
      setCargandoRecuperar(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center font-sans">
      <div className="w-full max-w-[400px] min-h-screen sm:min-h-[780px] bg-[#0A3895] relative flex flex-col shadow-2xl sm:rounded-2xl overflow-hidden">

        {/* Onda decorativa original */}
        <div className="absolute top-0 left-0 w-full opacity-30 pointer-events-none">
          <svg viewBox="0 0 1440 320" className="w-full h-auto">
            <path fill="#ffffff" fillOpacity="1" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,160C1248,160,1344,128,1392,112L1440,96L1440,0L1392,0C1344,0,1248,0,1152,0C1056,0,960,0,864,0C768,0,672,0,576,0C480,0,384,0,288,0C192,0,96,0,48,0L0,0Z"></path>
          </svg>
        </div>

        <div className="flex-1 flex flex-col items-center px-8 relative z-10 pt-12 pb-6">

          {/* Logo Campy */}
          <div className="flex flex-col items-center mb-6">
            <img
              src={logoCampy}
              alt="Logo Campy"
              className="w-32 h-auto drop-shadow-2xl mb-2"
            />
            <p className="text-white font-bold tracking-[0.15em] text-[10px] uppercase opacity-90">
              CAMPUS DELIVERY ITO
            </p>
          </div>

          {/* Selector Iniciar Sesión / Registrarse */}
          <div className="w-full bg-white/10 p-1 rounded-full flex mb-5">
            <button
              type="button"
              onClick={() => { setModoRegistro(false); setError(''); setErroresCampos({}); }}
              className={`flex-1 py-2 rounded-full text-xs font-bold transition-all ${!modoRegistro ? 'bg-[#FF8C00] text-white shadow-md' : 'text-white/70 hover:text-white'
                }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => { setModoRegistro(true); setError(''); setErroresCampos({}); }}
              className={`flex-1 py-2 rounded-full text-xs font-bold transition-all ${modoRegistro ? 'bg-[#FF8C00] text-white shadow-md' : 'text-white/70 hover:text-white'
                }`}
            >
              Registrarse
            </button>
          </div>

          <form onSubmit={manejarSubmit} noValidate className="w-full flex flex-col gap-3.5">
            {modoRegistro && (
              <>
                <input
                  type="text"
                  value={nombre}
                  onChange={(e) => { setNombre(e.target.value); limpiarCampo('nombre'); }}
                  placeholder="Nombre completo"
                  className={`w-full bg-white rounded-full py-3.5 px-5 text-gray-800 text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md ${erroresCampos.nombre ? CLASE_ERROR_CAMPO : ''}`}
                  required
                aria-invalid={!!erroresCampos.nombre}
                />
                {erroresCampos.nombre && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.nombre}</p>}
                <div className="relative w-full">
                  <button
                    type="button"
                    aria-expanded={selectorCarrerasAbierto}
                    aria-controls="opciones-carreras"
                    onClick={() => setSelectorCarrerasAbierto(!selectorCarrerasAbierto)}
                    className={`w-full bg-white rounded-full py-3.5 pl-5 pr-12 text-left text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md flex items-center ${erroresCampos.carrera ? CLASE_ERROR_CAMPO : ''}`}
                  >
                    <span className={`block truncate ${carreras.length ? 'text-gray-800' : 'text-gray-400'}`}>
                      {carreras.length === 0
                        ? 'Selecciona tu carrera'
                        : carreras.length === 1
                          ? carreras[0]
                          : `${carreras.length} carreras seleccionadas`}
                    </span>
                    <svg className="absolute right-5 w-4 h-4 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {selectorCarrerasAbierto && (
                    <div id="opciones-carreras" className="absolute z-30 top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
                      <div className="max-h-56 overflow-y-auto py-2">
                        {opcionesCarrera.map((opcion) => (
                          <label key={opcion} className="flex items-center gap-3 px-4 py-2 text-sm text-gray-800 cursor-pointer hover:bg-orange-50">
                            <input
                              type="radio"
                              name="carrera"
                              checked={carreras.includes(opcion)}
                              onChange={() => cambiarCarrera(opcion)}
                              className="w-4 h-4 shrink-0 accent-[#FF8C00]"
                            />
                            <span>{opcion}</span>
                          </label>
                        ))}
                      </div>
                      <div className="border-t border-gray-200 px-3 py-2 flex justify-end">
                        <button type="button" onClick={() => setSelectorCarrerasAbierto(false)} className="text-[#0A3895] text-sm font-bold px-3 py-1 rounded-lg hover:bg-gray-100">
                          Listo
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {erroresCampos.carrera && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.carrera}</p>}
                <input
                  type="tel"
                  value={telefono}
                  onChange={(e) => { setTelefono(e.target.value.replace(/\D/g, '').slice(0, 10)); limpiarCampo('telefono'); limpiarCampo('confirmarTelefono'); }}
                  placeholder="Teléfono (10 dígitos)"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  maxLength={10}
                  title="Ingresa un teléfono de 10 dígitos"
                  className={`w-full bg-white rounded-full py-3.5 px-5 text-gray-800 text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md ${erroresCampos.telefono ? CLASE_ERROR_CAMPO : ''}`}
                  required
                aria-invalid={!!erroresCampos.telefono}
                />
                {erroresCampos.telefono && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.telefono}</p>}

                <input
                  type="tel"
                  value={confirmarTelefono}
                  onChange={(e) => { setConfirmarTelefono(e.target.value.replace(/\D/g, '').slice(0, 10)); limpiarCampo('confirmarTelefono'); }}
                  placeholder="Confirmar número de teléfono"
                  inputMode="numeric"
                  maxLength={10}
                  className={`w-full bg-white rounded-full py-3.5 px-5 text-gray-800 text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md ${erroresCampos.confirmarTelefono ? CLASE_ERROR_CAMPO : ''}`}
                  aria-invalid={!!erroresCampos.confirmarTelefono}
                  required
                />
                {erroresCampos.confirmarTelefono && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.confirmarTelefono}</p>}
              </>
            )}

            <input
              type="email"
              value={correo}
              onChange={(e) => { setCorreo(e.target.value); limpiarCampo('correo'); }}
              placeholder="Correo electrónico"
              className={`w-full bg-white rounded-full py-3.5 px-5 text-gray-800 text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md ${erroresCampos.correo ? CLASE_ERROR_CAMPO : ''}`}
              required
            aria-invalid={!!erroresCampos.correo}
                />
                {erroresCampos.correo && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.correo}</p>}

            {/* Los requisitos se muestran antes de crear la contraseña, solo en registro */}
            {modoRegistro && (
              <div id="requisitos-password-registro">
                <ReglasPassword valor={password} />
              </div>
            )}

            <div className="relative w-full">
              <input
                type={verPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value); limpiarCampo('password'); }}
                placeholder="Contraseña"
                aria-describedby={modoRegistro ? 'requisitos-password-registro' : undefined}
                className={`w-full bg-white rounded-full py-3.5 pl-5 pr-16 text-gray-800 text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md ${erroresCampos.password ? CLASE_ERROR_CAMPO : ''}`}
                required
                aria-invalid={!!erroresCampos.password}
              />
              {(
                <div className="absolute inset-y-0 right-0 flex items-center pr-4">
                  <button
                    type="button"
                    onClick={() => setVerPassword(!verPassword)}
                    aria-label={verPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    title={verPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-pressed={verPassword}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-[#0A3895] focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    {verPassword ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 3l18 18" />
                        <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                        <path d="M9.9 5.1A10.5 10.5 0 0 1 12 5c5 0 9.3 4.2 10 7-.2 1.1-1.4 3-3 4.4" />
                        <path d="M6.6 6.6C4.4 8 2.6 10 2 12c.7 2.8 5 7 10 7 1.4 0 2.7-.3 4-.8" />
                      </svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              )}
            </div>
            {erroresCampos.password && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.password}</p>}

            {modoRegistro && (
              <>
                {password.length > 16 && (
                  <p role="alert" className="text-xs text-[#991b1b] font-semibold px-2">
                    La contraseña no puede tener más de 16 caracteres.
                  </p>
                )}
                <div className="relative w-full">
                  <input
                    type={verConfirmarRegistro ? 'text' : 'password'}
                    value={confirmarRegistro}
                    onChange={(e) => { setConfirmarRegistro(e.target.value); limpiarCampo('confirmarRegistro'); }}
                    placeholder="Confirmar contraseña"
                    autoComplete="new-password"
                    aria-label="Confirmar contraseña"
                    className={`w-full bg-white rounded-full py-3.5 pl-5 pr-16 text-gray-800 text-sm font-medium outline-none focus:ring-2 focus:ring-orange-500 shadow-md ${erroresCampos.confirmarRegistro ? CLASE_ERROR_CAMPO : ''}`}
                    required
                    aria-invalid={!!erroresCampos.confirmarRegistro}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-4">
                    <button
                      type="button"
                      onClick={() => setVerConfirmarRegistro((anterior) => !anterior)}
                      aria-label={verConfirmarRegistro ? 'Ocultar confirmación' : 'Ver confirmación'}
                      aria-pressed={verConfirmarRegistro}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-[#0A3895] focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      <IconoOjo visible={verConfirmarRegistro} />
                    </button>
                  </div>
                </div>
                {erroresCampos.confirmarRegistro && <p role="alert" className={CLASE_ERROR_TEXTO}>{erroresCampos.confirmarRegistro}</p>}
                {confirmarRegistro && (
                  <p className={`text-xs px-2 font-semibold ${password === confirmarRegistro ? 'text-[#166534]' : 'text-[#92400e]'}`} role="status">
                    {password === confirmarRegistro ? '✓ Las contraseñas coinciden.' : 'Las contraseñas todavía no coinciden.'}
                  </p>
                )}
              </>
            )}

            {!modoRegistro && (
              <div className="flex justify-between items-center text-white text-[11px] font-medium px-2 mt-0.5">
                <a
                  href="#recuperar"
                  onClick={abrirModalRecuperacion}
                  className="hover:text-orange-300 transition-colors underline underline-offset-2"
                >
                  ¿Olvidaste tu contraseña?
                </a>
              </div>
            )}

            {error && (
              <p role="alert" className="bg-red-500/20 border border-red-300/40 text-white text-xs py-2 px-3 rounded-xl text-center">
                {error}
              </p>
            )}

            {servidorDespertando && (
              <div role="status" className="campy-banner-servidor bg-blue-950/80 border border-blue-300/40 text-white text-xs py-2.5 px-3.5 rounded-xl text-center flex items-center justify-center gap-2">
                <span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin shrink-0" aria-hidden="true" />
                <span>Conectando con el servidor de CAMPY, espera unos segundos...</span>
              </div>
            )}

            <button
              type="submit"
              disabled={cargando}
              className="w-full bg-[#FF8C00] hover:bg-[#e67e00] text-white font-black text-base py-3.5 rounded-full shadow-lg mt-2 transition-transform active:scale-95 flex justify-center items-center gap-2"
            >
              {cargando ? (servidorDespertando ? 'CONECTANDO CON SERVIDOR...' : 'PROCESANDO...') : modoRegistro ? 'CREAR CUENTA' : 'INGRESAR'}
            </button>
          </form>

          {/* Separador OAuth */}
          <div className="w-full flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-white/20"></div>
            <span className="text-white/70 text-[11px] font-bold uppercase tracking-wider">O continúa con</span>
            <div className="flex-1 h-px bg-white/20"></div>
          </div>

          {/* Botones de Google y GitHub */}
          <div className="w-full grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => iniciarConProveedor('Google')}
              className="bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs py-3 px-4 rounded-full shadow-md flex items-center justify-center gap-2 transition-transform active:scale-95"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z" />
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z" />
                <path fill="#FBBC05" d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.9z" />
                <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 20.9 7.4 24 12 24z" />
              </svg>
              Google
            </button>

            <button
              type="button"
              onClick={() => iniciarConProveedor('GitHub')}
              className="bg-gray-900 hover:bg-black text-white font-bold text-xs py-3 px-4 rounded-full shadow-md flex items-center justify-center gap-2 transition-transform active:scale-95 border border-white/10"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              GitHub
            </button>
          </div>

          <p className="text-white/70 text-[10px] text-center mt-auto pt-4">
            Ingresarás al catálogo estudiantil como <span className="text-white font-bold">Comprador</span>. Podrás darte de alta como vendedor desde tu perfil.
          </p>
        </div>

        {/* MODAL DE RECUPERACIÓN DE CONTRASEÑA ESTILO GOOGLE */}
        {modalRecuperar && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
            <div className="w-full max-w-[380px] bg-white rounded-2xl shadow-2xl p-6 text-gray-800 relative animate-fadeIn">
              <button
                type="button"
                onClick={() => setModalRecuperar(false)}
                aria-label="Cerrar ventana"
                className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-700 font-bold"
              >
                ✕
              </button>

              {/* Encabezado tipo Google */}
              <div className="flex flex-col items-center text-center mb-5">
                <div className="w-11 h-11 rounded-full bg-blue-50 flex items-center justify-center mb-2">
                  <svg className="w-6 h-6 text-[#1a73e8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <h2 className="text-lg font-bold text-gray-900">
                  {pasoRecuperar === 1 && 'Recuperación de la cuenta'}
                  {pasoRecuperar === 2 && 'Verifica tu identidad'}
                  {pasoRecuperar === 3 && 'Cambia tu contraseña'}
                  {pasoRecuperar === 4 && '¡Contraseña actualizada!'}
                </h2>
                {correoRecuperar && pasoRecuperar > 1 && pasoRecuperar < 4 && (
                  <span className="mt-1 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200">
                    {correoRecuperar}
                  </span>
                )}
              </div>

              {errorRecuperar && (
                <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium text-center">
                  {errorRecuperar}
                </div>
              )}

              {mensajeRecuperar && !errorRecuperar && (
                <div className="mb-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium text-center">
                  {mensajeRecuperar}
                </div>
              )}

              {/* PASO 1: Ingresar correo */}
              {pasoRecuperar === 1 && (
                <form onSubmit={enviarCodigoRecuperacion} className="space-y-4">
                  <p className="text-xs text-gray-600 text-center leading-relaxed">
                    Para ayudar a mantener tu cuenta segura, Campy quiere asegurarse de que realmente seas tú. Ingresa tu correo registrado para enviarte un código de verificación de 6 dígitos.
                  </p>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      value={correoRecuperar}
                      onChange={(e) => setCorreoRecuperar(e.target.value)}
                      placeholder="tucorreo@itoaxaca.edu.mx"
                      required
                      className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1a73e8] focus:border-transparent"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalRecuperar(false)}
                      className="px-4 py-2.5 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={cargandoRecuperar}
                      className="px-5 py-2.5 rounded-lg text-xs font-bold bg-[#1a73e8] hover:bg-blue-700 text-white shadow-sm disabled:opacity-50"
                    >
                      {cargandoRecuperar ? 'Enviando...' : 'Siguiente'}
                    </button>
                  </div>
                </form>
              )}

              {/* PASO 2: Ingresar el código de 6 dígitos */}
              {pasoRecuperar === 2 && (
                <form onSubmit={validarCodigoIngresado} className="space-y-4">
                  <p className="text-xs text-gray-600 text-center leading-relaxed">
                    Se acaba de enviar un correo electrónico con un código de verificación de 6 dígitos a <strong>{correoRecuperar}</strong>.
                  </p>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1 text-center">
                      Ingresa el código
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={codigoRecuperar}
                      onChange={(e) => setCodigoRecuperar(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      required
                      className="w-full px-4 py-3 rounded-xl border border-gray-300 text-center text-2xl font-bold tracking-[0.4em] text-[#1a73e8] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={enviarCodigoRecuperacion}
                      disabled={cargandoRecuperar}
                      className="text-xs font-bold text-[#1a73e8] hover:underline"
                    >
                      Reenviar código
                    </button>
                    <button
                      type="submit"
                      disabled={cargandoRecuperar || codigoRecuperar.length !== 6}
                      className="px-5 py-2.5 rounded-lg text-xs font-bold bg-[#1a73e8] hover:bg-blue-700 text-white shadow-sm disabled:opacity-50"
                    >
                      {cargandoRecuperar ? 'Verificando...' : 'Siguiente'}
                    </button>
                  </div>
                </form>
              )}

              {/* PASO 3: Crear nueva contraseña */}
              {pasoRecuperar === 3 && (
                <form onSubmit={guardarNuevaPassword} className="space-y-3.5">
                  <p className="text-xs text-gray-600 text-center">
                    Crea una contraseña segura de 8 a 16 caracteres que no uses en otros sitios.
                  </p>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Nueva contraseña
                    </label>
                    <input
                      type={verNuevaPass ? 'text' : 'password'}
                      minLength={8}
                      maxLength={16}
                      value={nuevaPass}
                      onChange={(e) => setNuevaPass(e.target.value)}
                      placeholder="Entre 8 y 16 caracteres"
                      required
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                    />
                  </div>
                  {nuevaPass.length > 16 && (
                    <p role="alert" className="text-xs text-red-700 font-semibold">
                      La contraseña no puede tener más de 16 caracteres.
                    </p>
                  )}
                  <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 text-xs text-gray-700 space-y-1">
                    <p className="font-bold">Requisitos para una contraseña segura:</p>
                    <p>Entre 8 y 16 caracteres, una mayúscula, una minúscula, un número y un símbolo; sin espacios.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Confirmar contraseña
                    </label>
                    <input
                      type={verNuevaPass ? 'text' : 'password'}
                      minLength={8}
                      value={confirmarPass}
                      onChange={(e) => setConfirmarPass(e.target.value)}
                      placeholder="Repite tu nueva contraseña"
                      required
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={verNuevaPass}
                      onChange={() => setVerNuevaPass(!verNuevaPass)}
                      className="w-4 h-4 accent-[#1a73e8] rounded"
                    />
                    Mostrar contraseña
                  </label>
                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={cargandoRecuperar}
                      className="w-full py-2.5 rounded-lg text-xs font-bold bg-[#1a73e8] hover:bg-blue-700 text-white shadow-sm disabled:opacity-50"
                    >
                      {cargandoRecuperar ? 'Guardando...' : 'Guardar contraseña'}
                    </button>
                  </div>
                </form>
              )}

              {/* PASO 4: Confirmación final */}
              {pasoRecuperar === 4 && (
                <div className="text-center space-y-4">
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Tu contraseña ha sido restablecida con éxito. Ya puedes ingresar a Campy con tu correo y tu nueva contraseña.
                  </p>
                  <button
                    type="button"
                    onClick={() => setModalRecuperar(false)}
                    className="w-full py-2.5 rounded-lg text-xs font-bold bg-[#FF8C00] hover:bg-[#e67e00] text-white shadow-md"
                  >
                    Ir a Iniciar Sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default CampyLogin;