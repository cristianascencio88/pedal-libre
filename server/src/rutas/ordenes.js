// POST  /api/ordenes                (técnico y administrador; guarda quién la registró)
// PATCH /api/ordenes/:id/aprobar    (administrador)
// PATCH /api/ordenes/:id/entregar   (administrador)
const express = require('express');
const { sql, consultar, enTransaccion } = require('../db');
const { ErrorApi, requiereRol } = require('../seguridad');

const router = express.Router();

const INT_MAX = 2147483647; // tope de las llaves INT de la base

function texto(valor, max) {
  return String(valor ?? '').trim().slice(0, max);
}

function hoyLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fechaValida(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [a, m, d] = iso.split('-').map(Number);
  const fecha = new Date(Date.UTC(a, m - 1, d));
  return fecha.getUTCFullYear() === a && fecha.getUTCMonth() === m - 1 && fecha.getUTCDate() === d;
}

const entero = v => Number.isInteger(v) && v > 0 && v <= INT_MAX;

// Revisa el cuerpo de la petición y lo deja limpio. Lanza 400 con la lista de errores.
function validarSolicitud(cuerpo) {
  const errores = [];
  const b = cuerpo?.bicicleta ?? {};

  const bicicleta = {
    id_bicicleta: texto(b.id_bicicleta, 50).toUpperCase(),
    marca: texto(b.marca, 50),
    modelo: texto(b.modelo, 50) || null,
    color: texto(b.color, 50) || null
  };
  if (!/^[A-Z0-9-]{3,30}$/.test(bicicleta.id_bicicleta)) {
    errores.push('El serial solo admite letras, números y guiones (de 3 a 30).');
  }

  const id_mecanico = Number(cuerpo?.id_mecanico);
  if (!entero(id_mecanico)) errores.push('Elige el mecánico.');

  const fecha_ingreso = texto(cuerpo?.fecha_ingreso, 10);
  if (!fechaValida(fecha_ingreso)) errores.push('Indica una fecha de ingreso válida.');
  else if (fecha_ingreso > hoyLocal()) errores.push('La fecha de ingreso no puede ser futura.');

  // Líneas: se suman las repetidas
  const porItem = new Map();
  const lineas = Array.isArray(cuerpo?.lineas) ? cuerpo.lineas : [];
  if (!lineas.length) errores.push('Agrega al menos un repuesto o servicio.');
  if (lineas.length > 50) errores.push('El presupuesto admite máximo 50 líneas.');
  for (const l of lineas.slice(0, 50)) {
    const id = Number(l?.id_item);
    const cantidad = Number(l?.cantidad);
    if (!entero(id) || !Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 1000) {
      errores.push('Hay una línea del presupuesto con ítem o cantidad inválidos.');
      continue;
    }
    porItem.set(id, (porItem.get(id) || 0) + cantidad);
  }

  let cliente_nuevo = null;
  let id_cliente = null;
  if (cuerpo?.cliente_nuevo) {
    const c = cuerpo.cliente_nuevo;
    cliente_nuevo = {
      nombre: texto(c.nombre, 50),
      apellidos: texto(c.apellidos, 50),
      correo: texto(c.correo, 50).toLowerCase(),
      celular: texto(c.celular, 15)
    };
    if (!cliente_nuevo.nombre || !cliente_nuevo.apellidos) errores.push('Escribe el nombre y los apellidos del cliente.');
    if (!/^\d{7,15}$/.test(cliente_nuevo.celular)) {
      errores.push('El celular debe tener solo números (de 7 a 15).');
    }
    if (cliente_nuevo.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente_nuevo.correo)) {
      errores.push('El correo no es válido.');
    }
  } else if (cuerpo?.id_cliente != null) {
    id_cliente = Number(cuerpo.id_cliente);
    if (!entero(id_cliente)) errores.push('El cliente no es válido.');
  }

  if (errores.length) throw new ErrorApi(400, [...new Set(errores)]);
  return {
    bicicleta, id_mecanico, fecha_ingreso, id_cliente, cliente_nuevo,
    lineas: [...porItem].map(([id_item, cantidad]) => ({ id_item, cantidad }))
  };
}

// Siguiente id: las llaves de la base no son IDENTITY.
// UPDLOCK + HOLDLOCK evita que dos registros simultáneos tomen el mismo número.
async function siguienteId(tx, tabla, campo) {
  const { recordset } = await consultar(
    `SELECT ISNULL(MAX(${campo}), 0) + 1 AS id FROM ${tabla} WITH (UPDLOCK, HOLDLOCK)`, {}, tx);
  return recordset[0].id;
}

router.post('/', async (req, res) => {
  const s = validarSolicitud(req.body);

  const resultado = await enTransaccion(async tx => {
    const errores = [];

    // Bicicleta: si el serial existe, el dueño es el registrado y no puede tener orden abierta
    const { recordset: bicis } = await consultar(
      'SELECT id_bicicleta, id_cliente FROM bicicletas WITH (UPDLOCK) WHERE id_bicicleta = @serial',
      { serial: [sql.VarChar(50), s.bicicleta.id_bicicleta] }, tx);
    const bici = bicis[0];

    let idCliente = null;
    if (bici) {
      idCliente = bici.id_cliente;
      const { recordset: abiertas } = await consultar(
        "SELECT TOP 1 id_orden FROM ordenes WHERE id_bicicleta = @serial AND estado <> 'Entregada'",
        { serial: [sql.VarChar(50), bici.id_bicicleta] }, tx);
      if (abiertas.length) errores.push(`Esa bici ya tiene abierta la orden N.º ${abiertas[0].id_orden}.`);
    } else {
      if (!s.bicicleta.marca) errores.push('Escribe la marca de la bici.');
      if (s.cliente_nuevo) {
        const { recordset } = await consultar(
          'SELECT 1 FROM clientes WHERE celular = @celular',
          { celular: [sql.BigInt, Number(s.cliente_nuevo.celular)] }, tx);
        if (recordset.length) errores.push('Ese celular ya pertenece a otro cliente.');
      } else if (s.id_cliente) {
        const { recordset } = await consultar(
          'SELECT 1 FROM clientes WHERE id_cliente = @id', { id: [sql.Int, s.id_cliente] }, tx);
        if (!recordset.length) errores.push('El cliente elegido no existe.');
        idCliente = s.id_cliente;
      } else {
        errores.push('Elige el cliente o registra uno nuevo.');
      }
    }

    const { recordset: mecanicos } = await consultar(
      'SELECT activo FROM mecanicos WHERE id_mecanico = @id', { id: [sql.Int, s.id_mecanico] }, tx);
    if (!mecanicos.length) errores.push('El mecánico elegido no existe.');
    else if (!mecanicos[0].activo) errores.push('El mecánico elegido ya no trabaja en el taller.');

    // Ítems: existen y alcanza el stock. El precio sale del catálogo, nunca del front.
    const items = new Map();
    for (const l of s.lineas) {
      const { recordset } = await consultar(
        'SELECT id_item, nombre, tipo, cantidad_stock, precio_unitario FROM items_servicio WITH (UPDLOCK) WHERE id_item = @id',
        { id: [sql.Int, l.id_item] }, tx);
      const item = recordset[0];
      if (!item) errores.push(`El ítem ${l.id_item} no existe.`);
      else if (item.tipo === 'Repuestos' && l.cantidad > (item.cantidad_stock ?? 0)) {
        errores.push(`No hay suficientes unidades de ${item.nombre} (quedan ${item.cantidad_stock ?? 0}).`);
      } else items.set(l.id_item, item);
    }

    if (errores.length) throw new ErrorApi(409, errores);

    // INSERT del cliente nuevo
    if (s.cliente_nuevo) {
      idCliente = await siguienteId(tx, 'clientes', 'id_cliente');
      const c = s.cliente_nuevo;
      await consultar(
        `INSERT INTO clientes (id_cliente, nombre, apellidos, correo, celular)
         VALUES (@id, @nombre, @apellidos, @correo, @celular)`,
        {
          id: [sql.Int, idCliente],
          nombre: [sql.VarChar(50), c.nombre],
          apellidos: [sql.VarChar(50), c.apellidos],
          correo: [sql.VarChar(50), c.correo], // la columna es NOT NULL: vacío si no lo dieron
          celular: [sql.BigInt, Number(c.celular)]
        }, tx);
    }

    // INSERT de la bicicleta nueva
    const serial = bici ? bici.id_bicicleta : s.bicicleta.id_bicicleta;
    if (!bici) {
      await consultar(
        `INSERT INTO bicicletas (id_bicicleta, marca, modelo, color, id_cliente)
         VALUES (@serial, @marca, @modelo, @color, @cliente)`,
        {
          serial: [sql.VarChar(50), serial],
          marca: [sql.VarChar(50), s.bicicleta.marca],
          modelo: [sql.VarChar(50), s.bicicleta.modelo],
          color: [sql.VarChar(50), s.bicicleta.color],
          cliente: [sql.Int, idCliente]
        }, tx);
    }

    // INSERT de la orden: empieza en diagnóstico. registrada_por = quién inició sesión.
    const idOrden = await siguienteId(tx, 'ordenes', 'id_orden');
    await consultar(
      `INSERT INTO ordenes (id_orden, id_mecanico, id_bicicleta, fecha_ingreso, fecha_aprobacion, fecha_entrega, estado, registrada_por)
       VALUES (@id, @mecanico, @serial, CONVERT(DATE, @fecha, 23), NULL, NULL, @estado, @usuario)`,
      {
        id: [sql.Int, idOrden],
        mecanico: [sql.Int, s.id_mecanico],
        serial: [sql.VarChar(50), serial],
        fecha: [sql.VarChar(10), s.fecha_ingreso],
        estado: [sql.NVarChar(50), 'En diagnóstico'],
        usuario: [sql.Int, req.usuario.id_usuario]
      }, tx);

    // INSERT del detalle con el precio de hoy.
    // El trigger trg_detalle_stock descuenta el stock de los repuestos.
    let idDetalle = await siguienteId(tx, 'detalle_ordenes', 'id_detalle_orden');
    let total = 0;
    for (const l of s.lineas) {
      const precio = items.get(l.id_item).precio_unitario;
      total += precio * l.cantidad;
      await consultar(
        `INSERT INTO detalle_ordenes (id_detalle_orden, id_orden, id_item, cantidad, precio_cobrado)
         VALUES (@id, @orden, @item, @cantidad, @precio)`,
        {
          id: [sql.Int, idDetalle++],
          orden: [sql.Int, idOrden],
          item: [sql.Int, l.id_item],
          cantidad: [sql.Int, l.cantidad],
          precio: [sql.Int, precio]
        }, tx);
    }

    return { id_orden: idOrden, total };
  });

  res.status(201).json(resultado);
});

// Cambio de estado con la fecha de hoy del servidor.
// El UPDATE solo afecta la orden si está en el estado esperado.
async function cambiarEstado(req, res, desde, hacia, campoFecha, mensaje) {
  const id = Number(req.params.id);
  if (!entero(id)) throw new ErrorApi(400, 'Número de orden inválido.');

  const { recordset } = await consultar(
    `UPDATE ordenes
     SET ${campoFecha} = CAST(GETDATE() AS DATE), estado = @hacia
     OUTPUT inserted.id_orden, inserted.estado,
            CONVERT(CHAR(10), inserted.fecha_aprobacion, 23) AS fecha_aprobacion,
            CONVERT(CHAR(10), inserted.fecha_entrega, 23)    AS fecha_entrega
     WHERE id_orden = @id AND estado = @desde`,
    {
      id: [sql.Int, id],
      desde: [sql.NVarChar(50), desde],
      hacia: [sql.NVarChar(50), hacia]
    });

  if (!recordset.length) throw new ErrorApi(409, mensaje);
  res.json(recordset[0]);
}

router.patch('/:id/aprobar', requiereRol('administrador'), (req, res) =>
  cambiarEstado(req, res, 'En diagnóstico', 'En reparación', 'fecha_aprobacion',
    'La orden no existe o ya fue aprobada.'));

router.patch('/:id/entregar', requiereRol('administrador'), (req, res) =>
  cambiarEstado(req, res, 'En reparación', 'Entregada', 'fecha_entrega',
    'La orden no está en reparación.'));

module.exports = router;
