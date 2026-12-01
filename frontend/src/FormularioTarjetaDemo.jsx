
import { useState } from 'react';
import { guardarTarjeta } from './tarjetasDemo.js';

export default function FormularioTarjetaDemo({
  usuarioId,
  alGuardar,
  alCancelar
}) {
  const [titular, setTitular] = useState('');
  const [numero, setNumero] = useState('');
  const [vencimiento, setVencimiento] = useState('');
  const [cvv, setCvv] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

 async function guardar(e) {
    e.preventDefault();

    setError('');
    setGuardando(true);

    try {
      const tarjeta = await guardarTarjeta(usuarioId, {
        titular,
        numero,
        vencimiento,
        cvv
      });

      setNumero('');
      setCvv('');
      await alGuardar?.(tarjeta);
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      onSubmit={guardar}
      autoComplete="off"
      className="space-y-3 rounded-2xl border border-blue-100 bg-white p-3"
    >
      <h4 className="font-black text-[#0A3895]">
        Agregar tarjeta
      </h4>

      <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-2">
        Aviso de seguridad: no introduzcas información de una cuenta bancaria real.
        Solo se guardan los últimos 4 dígitos para fines de prueba.
      </p>

      <label className="block text-xs font-semibold">
        Nombre del titular

        <input
          className="mt-1 w-full rounded-lg border p-2"
          required
          maxLength={80}
          value={titular}
          onChange={e => setTitular(e.target.value)}
          placeholder="Nombre y apellido"
          autoComplete="off"
        />
      </label>

      <label className="block text-xs font-semibold">
        Número de tarjeta

        <input
          className="mt-1 w-full rounded-lg border p-2"
          required
          inputMode="numeric"
          value={numero}
          onChange={e => {
            const digitos = e.target.value.replace(/\D/g, '').slice(0, 16);
            const formateado = digitos.replace(/(\d{4})(?=\d)/g, '$1 ');
            setNumero(formateado);
          }}
          placeholder="0000 0000 0000 0000"
          autoComplete="off"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-semibold">
          Vencimiento (MM/AA)

          <input
            className="mt-1 w-full rounded-lg border p-2"
            required
            inputMode="numeric"
            placeholder="MM/AA"
            value={vencimiento}
            onChange={e => {
              const digitos = e.target.value.replace(/\D/g, '').slice(0, 4);
              const formateado =
                digitos.length > 2
                  ? `${digitos.slice(0, 2)}/${digitos.slice(2)}`
                  : digitos;
              setVencimiento(formateado);
            }}
            autoComplete="off"
          />
        </label>

        <label className="block text-xs font-semibold">
          CVV

          <input
            className="mt-1 w-full rounded-lg border p-2"
            required
            type="password"
            inputMode="numeric"
            placeholder="123"
            value={cvv}
            onChange={e =>
              setCvv(
                e.target.value
                  .replace(/\D/g, '')
                  .slice(0, 4)
              )
            }
            autoComplete="off"
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        {alCancelar && (
          <button
            type="button"
            onClick={alCancelar}
            className="flex-1 rounded-xl border px-3 py-3 font-bold text-sm"
          >
            Cancelar
          </button>
        )}

        <button
          type="submit"
          disabled={guardando}
          className="flex-1 rounded-xl bg-[#FF8C00] px-3 py-3 font-bold text-white text-sm disabled:opacity-60"
        >
          {guardando ? 'Guardando tarjeta...' : 'Guardar tarjeta'}
        </button>
      </div>
    </form>
  );
}
