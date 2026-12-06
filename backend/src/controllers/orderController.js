
import { pool } from '../config/db.js';

const NUM_MAX_PRODUCTOS = 10;
const CANTIDAD_MAX = 10;

function errorCliente(mensaje, status = 400) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

function normalizarItems(items) {
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > NUM_MAX_PRODUCTOS
  ) {
    throw errorCliente(`Agrega entre 1 y ${NUM_MAX_PRODUCTOS} productos al carrito.`);
  }

  const cantidades = new Map();

  for (const item of items) {
    const id = Number(item.id_producto ?? item.id);
    const cantidad = Number(item.cantidad);

    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !Number.isSafeInteger(cantidad) ||
      cantidad < 1 ||
      cantidad > NUM_MAX_PRODUCTOS
    ) {
      throw errorCliente(`Solo puedes agregar entre 1 y ${NUM_MAX_PRODUCTOS} productos al carrito.`);
    }

    const nuevaCantidad = (cantidades.get(id) || 0) + cantidad;

    if (nuevaCantidad > NUM_MAX_PRODUCTOS) {
      throw errorCliente(`Máximo ${NUM_MAX_PRODUCTOS} productos en el carrito.`);
    }

    cantidades.set(id, nuevaCantidad);
  }

  const totalUnidades = [...cantidades.values()].reduce((acc, n) => acc + n, 0);
  if (totalUnidades > NUM_MAX_PRODUCTOS) {
    throw errorCliente(`El carrito puede tener máximo ${NUM_MAX_PRODUCTOS} productos en total.`);
  }

  return cantidades;
}

export async function crearPedido(req, res) {
  let client;

  try {
    if (
      !Number.isSafeInteger(Number(req.usuario?.id)) ||
      Number(req.usuario.id) <= 0
    ) {
      throw errorCliente('Debes iniciar sesión para comprar.', 401);
    }

    const cantidades = normalizarItems(req.body?.items);
    const metodoPago = String(req.body?.metodoPago || '').toLowerCase();
    const metodos = {
      efectivo: 'Efectivo',
      transferencia: 'Transferencia',
      tarjeta: 'Tarjeta'
    };

    if (!metodos[metodoPago]) {
      throw errorCliente(
        'Elige un método de pago para enviar el pedido.'
      );
    }

    const puntoEntrega = req.body?.puntoEntrega?.trim();
    const horarioEntrega = req.body?.horarioEntrega;
    const fechaEntrega = new Date(horarioEntrega);

    if (
      typeof puntoEntrega !== 'string' ||
      puntoEntrega.length < 5 ||
      puntoEntrega.length > 200
    ) {
      throw errorCliente(
        'Especifica un punto de entrega de al menos 5 caracteres.'
      );
    }

    if (
      typeof horarioEntrega !== 'string' ||
      !Number.isFinite(fechaEntrega.getTime())
    ) {
      throw errorCliente(
        'Selecciona una fecha y hora de entrega válidas.'
      );
    }

    const obtenerPartesMexico = (fechaObj) => {
      const partes = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Mexico_City',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(fechaObj);
      const dia = partes.find((p) => p.type === 'weekday')?.value || '';
      const horaVal = Number(partes.find((p) => p.type === 'hour')?.value);
      const minutoVal = Number(partes.find((p) => p.type === 'minute')?.value);
      return { dia, hora: horaVal, minuto: minutoVal, minutos: horaVal * 60 + minutoVal };
    };

    const entregaMx = obtenerPartesMexico(fechaEntrega);
    if (entregaMx.dia === 'Sun') {
      throw errorCliente(
        'No hay entregas los domingos. Selecciona una fecha de lunes a sábado.'
      );
    }

    if (entregaMx.minutos < 7 * 60) {
      throw errorCliente(
        'El horario de entregas comienza a partir de las 7:00 a. m.'
      );
    }

    if (entregaMx.dia === 'Sat') {
      if (entregaMx.minutos > 14 * 60) {
        throw errorCliente(
          'Los sábados el horario de entrega es de 7:00 a. m. a 2:00 p. m.'
        );
      }
    } else if (entregaMx.minutos > 19 * 60) {
      throw errorCliente(
        'El sistema se encuentra cerrado para realizar ventas después de las 7'
      );
    }

    if (fechaEntrega.getTime() <= Date.now()) {
      throw errorCliente(
        'La fecha u hora seleccionada ya pasó. Elige una fecha y hora posterior a la actual.'
      );
    }

    if (fechaEntrega.getTime() > Date.now() + 30 * 86400000) {
      throw errorCliente(
        'Selecciona una fecha dentro de los próximos 30 días.'
      );
    }

    client = await pool.connect();
    await client.query('BEGIN');

    const compradorId = Number(req.usuario.id);

    const tarjetaId =
      metodoPago === 'tarjeta'
        ? Number(req.body?.idTarjeta)
        : null;

    if (metodoPago === 'tarjeta') {
      if (!Number.isSafeInteger(tarjetaId) || tarjetaId < 1) {
        throw errorCliente(
          'Selecciona una tarjeta de prueba guardada.'
        );
      }

      const tarjeta = await client.query(
        `SELECT 1
         FROM public.tarjetas_guardadas
         WHERE id_usuario = $1
           AND id_tarjeta = $2`,
        [compradorId, tarjetaId]
      );

      if (!tarjeta.rowCount) {
        throw errorCliente(
          'La tarjeta no pertenece a tu cuenta.',
          403
        );
      }
    }

    const comprador = await client.query(
      `SELECT id_usuario
       FROM public.usuarios
       WHERE id_usuario = $1
       AND LOWER(estado) = 'activo'`,
      [compradorId]
    );

    if (!comprador.rowCount) {
      throw errorCliente('Tu cuenta no está activa.', 403);
    }

    const resultados = await client.query(
      `SELECT id_producto, id_vendedor, nombre,
              precio, cantidad_disponible, estado
       FROM public.productos
       WHERE id_producto = ANY($1::integer[])
         AND inhabilitado_permanente = FALSE
         AND EXISTS (
           SELECT 1
           FROM public.usuario_roles ur
           JOIN public.roles r
             ON r.id_rol = ur.id_rol
           WHERE ur.id_usuario = public.productos.id_vendedor
             AND LOWER(TRIM(r.nombre)) = 'vendedor'
         )
       ORDER BY id_producto
       FOR UPDATE`,
      [[...cantidades.keys()]]
    );

    if (resultados.rowCount !== cantidades.size) {
      throw errorCliente(
        'Uno de los productos ya no está disponible.',
        409
      );
    }

    const porVendedor = new Map();

    for (const producto of resultados.rows) {
      const cantidad = cantidades.get(producto.id_producto);

      if (
        [
          'inactivo',
          'rechazado',
          'eliminado',
          'bloqueado',
          'pendiente'
        ].includes(String(producto.estado).toLowerCase())
      ) {
        throw errorCliente(
          `El producto "${producto.nombre}" no está disponible.`,
          409
        );
      }

      if (Number(producto.cantidad_disponible) < cantidad) {
        throw errorCliente(
          `No hay suficientes existencias de "${producto.nombre}".`,
          409
        );
      }

      if (
        !Number.isFinite(Number(producto.precio)) ||
        Number(producto.precio) < 0
      ) {
        throw errorCliente(
          `Precio inválido para "${producto.nombre}".`,
          409
        );
      }

      if (Number(producto.id_vendedor) === compradorId) {
        throw errorCliente(
          'No puedes comprarte productos a ti mismo.',
          400
        );
      }

      const idVendedor = Number(producto.id_vendedor);

      if (!porVendedor.has(idVendedor)) {
        porVendedor.set(idVendedor, []);
      }

      porVendedor.get(idVendedor).push({
        ...producto,
        cantidad
      });
    }

    const idsPedidos = [];

    for (const [idVendedor, productos] of porVendedor) {
      const subtotalCentavos = productos.reduce(
        (suma, producto) =>
          suma +
          Math.round(Number(producto.precio) * 100) *
          producto.cantidad,
        0
      );

      const subtotal = (subtotalCentavos / 100).toFixed(2);

      const creado = await client.query(
        `INSERT INTO public.pedidos
          (
            id_comprador,
            id_vendedor,
            subtotal,
            total,
            punto_entrega_acordado,
            horario_entrega_acordado,
            estado,
            fecha_pedido
          )
         VALUES (
           $1, $2, $3, $3, $4, $5,
           'Pendiente', CURRENT_TIMESTAMP
         )
         RETURNING id_pedido`,
        [
          compradorId,
          idVendedor,
          subtotal,
          puntoEntrega,
          fechaEntrega.toISOString()
        ]
      );

      const idPedido = creado.rows[0].id_pedido;

      await client.query(
        `INSERT INTO public.pedido_metodos_pago
          (
            pedido_id,
            id_comprador,
            metodo,
            id_tarjeta
          )
         VALUES ($1, $2, $3, $4)`,
        [
          idPedido,
          compradorId,
          metodos[metodoPago],
          tarjetaId
        ]
      );

      for (const producto of productos) {
        const precio = Number(producto.precio).toFixed(2);

        const subtotalDetalle = (
          Math.round(Number(producto.precio) * 100) *
          producto.cantidad / 100
        ).toFixed(2);

        await client.query(
          `INSERT INTO public.detalle_pedido
            (
              id_pedido,
              id_producto,
              cantidad,
              precio_unitario,
              subtotal
            )
           VALUES ($1, $2, $3, $4, $5)`,
          [
            idPedido,
            producto.id_producto,
            producto.cantidad,
            precio,
            subtotalDetalle
          ]
        );
      }

      idsPedidos.push(idPedido);
    }

    await client.query('COMMIT');

    return res.status(201).json({
      mensaje:
        idsPedidos.length === 1
          ? 'Pedido realizado correctamente.'
          : 'Pedidos realizados correctamente.',
      idsPedidos,
      totalPedidos: idsPedidos.length
    });

  } catch (error) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }

    if (!error.status) {
      console.error('Error guardando pedido:', error);
    }

    return res.status(error.status || 500).json({
      mensaje: error.status
        ? error.message
        : 'No se pudo realizar el pedido.'
    });

  } finally {
    if (client) client.release();
  }
}

async function consultarPedidos(req, res, campo) {
  try {
    if (
      !Number.isSafeInteger(Number(req.usuario?.id)) ||
      Number(req.usuario.id) <= 0
    ) {
      return res.status(401).json({
        mensaje: 'Inicia sesión para ver tus pedidos.'
      });
    }

    const resultado = await pool.query(
      `SELECT
         p.id_pedido,
         p.estado,
         p.total,
         p.subtotal,
         p.fecha_pedido,
         p.punto_entrega_acordado,
         p.horario_entrega_acordado,

         c.nombre AS comprador_nombre,
         v.nombre AS vendedor_nombre,

         d.id_producto,
         d.cantidad,
         d.precio_unitario,

         pr.nombre AS producto_nombre,
         pr.imagen_url,

         cal.estrellas AS calificacion_estrellas,
         cal.comentario AS calificacion_comentario,

         mp.metodo AS metodo_pago,

         rp.estado AS estado_reparto,
         rp.id_repartidor,
         rp.lugar_recoleccion,
         rp.punto_entrega AS punto_entrega_reparto,
         rp.comision AS comision_repartidor,
         rp.confirmacion_comprador AS confirmacion_envio,
         COALESCE(p.costo_envio, 0) AS costo_envio,
         COALESCE(p.aviso_envio_rechazado, FALSE) AS aviso_envio_rechazado,

         p.comentario_entrega_comprador,
         p.comentario_entrega_vendedor,
         p.comentario_entrega_repartidor,

         ru.nombre AS repartidor_nombre,

         CASE
           WHEN p.id_vendedor = $1 THEN
             COALESCE(
               (
                 SELECT json_agg(
                   json_build_object(
                     'id', ra.id_reasignacion,
                     'repartidor', COALESCE(
                       u.nombre,
                       'Repartidor'
                     ),
                     'motivo', ra.motivo,
                     'fecha', ra.fecha
                   )
                   ORDER BY
                     ra.fecha DESC,
                     ra.id_reasignacion DESC
                 )
                 FROM public.reparto_reasignaciones ra
                 LEFT JOIN public.usuarios u
                   ON u.id_usuario = ra.id_repartidor_anterior
                 WHERE ra.id_pedido = p.id_pedido
               ),
               '[]'::json
             )
           ELSE '[]'::json
         END AS avisos_reasignacion

       FROM public.pedidos p

       JOIN public.usuarios c
         ON c.id_usuario = p.id_comprador

       JOIN public.usuarios v
         ON v.id_usuario = p.id_vendedor

       LEFT JOIN public.detalle_pedido d
         ON d.id_pedido = p.id_pedido

       LEFT JOIN public.productos pr
         ON pr.id_producto = d.id_producto

       LEFT JOIN public.calificaciones_pedidos cal
         ON cal.id_pedido = p.id_pedido

       LEFT JOIN public.pedido_metodos_pago mp
         ON mp.pedido_id = p.id_pedido

       LEFT JOIN public.pedido_repartos rp
         ON rp.id_pedido = p.id_pedido

       LEFT JOIN public.usuarios ru
         ON ru.id_usuario = rp.id_repartidor

       WHERE p.${campo} = $1
         AND p.oculto_por_retiro_vendedor = FALSE

       ORDER BY
         p.id_pedido DESC,
         d.id_producto`,
      [Number(req.usuario.id)]
    );

    const mapa = new Map();

    for (const fila of resultado.rows) {
      if (!mapa.has(fila.id_pedido)) {
        mapa.set(fila.id_pedido, {
          id: fila.id_pedido,

          compradorNombre: fila.comprador_nombre,
          compradorCarrera: '',

          tienda: `Vende: ${fila.vendedor_nombre}`,

          estado: fila.estado,
          total: Number(fila.total),

          puntoEntrega: fila.punto_entrega_acordado,
          hora: fila.horario_entrega_acordado,

          lugarRecoleccion:
            fila.lugar_recoleccion ||
            'Por acordar con el vendedor',

          metodoPago: fila.metodo_pago || 'Sin elegir',

          requiereRepartidor: fila.estado_reparto !== null,
          estadoReparto: fila.estado_reparto,
          confirmacionEnvio: fila.confirmacion_envio || null,
          costoEnvio: Number(fila.costo_envio || 0),
          avisoEnvioRechazado: Boolean(fila.aviso_envio_rechazado),

          repartidorId: fila.id_repartidor,
          repartidorAsignado: fila.repartidor_nombre || null,

          comisionRepartidor:
            fila.comision_repartidor === null
              ? 0
              : Number(fila.comision_repartidor),

          notaCancelacion: '',

          avisosReasignacion:
            fila.avisos_reasignacion || [],

          comentarioEntregaComprador:
            fila.comentario_entrega_comprador || '',

          comentarioEntregaVendedor:
            fila.comentario_entrega_vendedor || '',

          comentarioEntregaRepartidor:
            fila.comentario_entrega_repartidor || '',

          calificacion:
            fila.calificacion_estrellas === null
              ? null
              : {
                  estrellas: Number(
                    fila.calificacion_estrellas
                  ),
                  comentario:
                    fila.calificacion_comentario || ''
                },

          items: []
        });
      }

      if (fila.id_producto !== null) {
        mapa.get(fila.id_pedido).items.push({
          id: fila.id_producto,
          nombre: fila.producto_nombre,
          imagen: fila.imagen_url,
          cantidad: Number(fila.cantidad),
          precio: Number(fila.precio_unitario)
        });
      }
    }

    return res.json([...mapa.values()]);

  } catch (error) {
    console.error('Error consultando pedidos:', error);

    return res.status(500).json({
      mensaje: 'No se pudieron consultar los pedidos.'
    });
  }
}

export async function obtenerMisPedidos(req, res) {
  return consultarPedidos(req, res, 'id_comprador');
}

export async function obtenerPedidosVendedor(req, res) {
  const permiso = await pool.query(
    `SELECT 1
     FROM public.usuario_roles ur
     JOIN public.roles r
       ON r.id_rol = ur.id_rol
     WHERE ur.id_usuario = $1
       AND LOWER(r.nombre) = 'vendedor'
     LIMIT 1`,
    [req.usuario.id]
  ).catch(() => null);

  if (!permiso) {
    return res.status(500).json({
      mensaje: 'No se pudo validar el rol del vendedor.'
    });
  }

  if (!permiso.rowCount) {
    return res.status(403).json({
      mensaje: 'No tienes rol de vendedor.'
    });
  }

  return consultarPedidos(req, res, 'id_vendedor');
}

export async function cancelarPedido(req, res) {
  const idPedido = Number(req.params.id);

  if (!Number.isSafeInteger(idPedido) || idPedido <= 0) {
    return res.status(400).json({
      mensaje: 'Pedido inválido.'
    });
  }

  try {
    const resultado = await pool.query(
      `UPDATE public.pedidos
       SET estado = 'Cancelado'
       WHERE id_pedido = $1
         AND id_comprador = $2
         AND estado = 'Pendiente'
         AND oculto_por_retiro_vendedor = FALSE
         AND fecha_pedido >= CURRENT_TIMESTAMP - INTERVAL '10 minutes'
       RETURNING id_pedido`,
      [idPedido, req.usuario.id]
    );

    if (!resultado.rowCount) {
      return res.status(409).json({
        mensaje:
          'Solo puedes cancelar tus pedidos pendientes dentro de los primeros 10 minutos.'
      });
    }

    return res.json({
      mensaje: 'Pedido cancelado.'
    });

  } catch (error) {
    console.error('Error al cancelar pedido:', error);

    return res.status(500).json({
      mensaje: 'No se pudo cancelar el pedido.'
    });
  }
}

export async function actualizarEstadoPedidoVendedor(req, res) {
  const idPedido = Number(req.params.id);
  const estadoNuevo = req.body?.estado;

  const estadosPermitidos = [
    'En preparación',
    'En camino',
    'En el punto de entrega',
    'Entregado',
    'Cancelado'
  ];

  if (
    !Number.isSafeInteger(idPedido) ||
    idPedido <= 0 ||
    !estadosPermitidos.includes(estadoNuevo)
  ) {
    return res.status(400).json({
      mensaje: 'Pedido o estado inválido.'
    });
  }

  if (
    !Number.isSafeInteger(Number(req.usuario?.id)) ||
    Number(req.usuario.id) <= 0
  ) {
    return res.status(401).json({
      mensaje: 'Debes iniciar sesión.'
    });
  }

  try {
    const vendedorId = Number(req.usuario.id);

    const rol = await pool.query(
      `SELECT 1
       FROM public.usuario_roles ur
       JOIN public.roles r
         ON r.id_rol = ur.id_rol
       WHERE ur.id_usuario = $1
         AND LOWER(r.nombre) = 'vendedor'
       LIMIT 1`,
      [vendedorId]
    );

    if (!rol.rowCount) {
      return res.status(403).json({
        mensaje:
          'Solo un vendedor puede modificar sus pedidos.'
      });
    }

    const transiciones = {
      'En preparación': ['Pendiente'],
      'En camino': ['En preparación'],
      'En el punto de entrega': ['En camino'],
      'Entregado': ['En el punto de entrega'],
      'Cancelado': [
        'Pendiente',
        'En preparación',
        'En camino',
        'En el punto de entrega'
      ]
    };

    const resultado = await pool.query(
      `UPDATE public.pedidos
       SET estado = $1
       WHERE id_pedido = $2
         AND id_vendedor = $3
         AND estado = ANY($4::text[])
         AND oculto_por_retiro_vendedor = FALSE
         AND (
           $1 = 'Cancelado'
           OR NOT EXISTS (
             SELECT 1
             FROM public.pedido_repartos rp
             WHERE rp.id_pedido = $2
           )
         )
       RETURNING id_pedido, estado`,
      [
        estadoNuevo,
        idPedido,
        vendedorId,
        transiciones[estadoNuevo]
      ]
    );

    if (!resultado.rowCount) {
      return res.status(409).json({
        mensaje:
          'No fue posible cambiar el estado: el pedido no pertenece a tu cuenta o ya cambió de estado.'
      });
    }

    return res.json({
      mensaje: 'Estado del pedido actualizado.',
      pedido: resultado.rows[0]
    });

  } catch (error) {
    console.error(
      'Error actualizando el estado del pedido:',
      error
    );

    return res.status(500).json({
      mensaje: 'No se pudo actualizar el pedido.'
    });
  }
}

export async function confirmarRecepcionComprador(req, res) {
  const idPedido = Number(req.params.id);

  if (!Number.isSafeInteger(idPedido) || idPedido <= 0) {
    return res.status(400).json({
      mensaje: 'Pedido inválido.'
    });
  }

  if (
    !Number.isSafeInteger(Number(req.usuario?.id)) ||
    Number(req.usuario.id) <= 0
  ) {
    return res.status(401).json({
      mensaje: 'Debes iniciar sesión.'
    });
  }

  try {
    const resultado = await pool.query(
      `UPDATE public.pedidos
       SET estado = 'Entregado'
       WHERE id_pedido = $1
         AND id_comprador = $2
         AND estado = 'En el punto de entrega'
         AND oculto_por_retiro_vendedor = FALSE
       RETURNING id_pedido, estado`,
      [idPedido, Number(req.usuario.id)]
    );

    if (!resultado.rowCount) {
      return res.status(409).json({
        mensaje:
          'Solo puedes confirmar la recepción cuando el pedido está en el punto de entrega.'
      });
    }

    return res.json({
      mensaje: 'Recepción confirmada.',
      pedido: resultado.rows[0]
    });

  } catch (error) {
    console.error('Error confirmando recepción:', error);

    return res.status(500).json({
      mensaje: 'No se pudo confirmar la recepción.'
    });
  }
}

// Una calificación por pedido entregado, solo del comprador autenticado.
export async function calificarPedido(req, res) {
  const idPedido = Number(req.params.id);
  const idComprador = Number(req.usuario?.id);
  const estrellas = Number(req.body?.estrellas);
  const comentario = req.body?.comentario ?? '';

  if (
    !Number.isSafeInteger(idComprador) ||
    idComprador <= 0
  ) {
    return res.status(401).json({
      mensaje: 'Debes iniciar sesión para calificar.'
    });
  }

  if (
    !Number.isSafeInteger(idPedido) ||
    idPedido <= 0
  ) {
    return res.status(400).json({
      mensaje: 'Pedido inválido.'
    });
  }

  if (
    !Number.isInteger(estrellas) ||
    estrellas < 1 ||
    estrellas > 5 ||
    typeof comentario !== 'string' ||
    comentario.trim().length > 1000
  ) {
    return res.status(400).json({
      mensaje:
        'Selecciona de 1 a 5 estrellas y un comentario de máximo 1000 caracteres.'
    });
  }

  try {
    const resultado = await pool.query(
      `INSERT INTO public.calificaciones_pedidos
         (
           id_pedido,
           id_comprador,
           estrellas,
           comentario
         )
       SELECT
         p.id_pedido,
         p.id_comprador,
         $3::smallint,
         $4::text
       FROM public.pedidos p
       WHERE p.id_pedido = $1
         AND p.id_comprador = $2
         AND p.estado = 'Entregado'
         AND p.oculto_por_retiro_vendedor = FALSE
       ON CONFLICT (id_pedido) DO NOTHING
       RETURNING
         id_pedido,
         estrellas,
         comentario,
         fecha_calificacion`,
      [
        idPedido,
        idComprador,
        estrellas,
        comentario.trim()
      ]
    );

    if (!resultado.rowCount) {
      return res.status(409).json({
        mensaje:
          'Solo puedes calificar una vez un pedido propio que ya fue entregado.'
      });
    }

    return res.status(201).json({
      mensaje: 'Calificación guardada correctamente.',
      calificacion: resultado.rows[0]
    });

  } catch (error) {
    console.error('Error guardando calificación:', error);

    return res.status(500).json({
      mensaje: 'No se pudo guardar la calificación.'
    });
  }
}
