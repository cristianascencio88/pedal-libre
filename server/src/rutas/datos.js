// GET /api/datos
// Devuelve las tablas con la misma forma que usa el front.
// El mecánico solo recibe lo que necesita el registro de órdenes:
// catálogos y las órdenes abiertas (sin precios cobrados ni historial).
const express = require('express');
const { consultar } = require('../db');

const router = express.Router();

const CATALOGOS = `
  SELECT id_cliente, nombre, apellidos, correo, CAST(celular AS VARCHAR(20)) AS celular -- BIGINT; en JSON va como texto para comparar con lo que escribe el usuario
  FROM clientes;

  SELECT id_mecanico, nombre, apellido FROM mecanicos;

  SELECT id_bicicleta, marca, modelo, color, id_cliente FROM bicicletas;

  SELECT id_item, nombre, referencia, descripcion, cantidad_stock, tipo, precio_unitario
  FROM items_servicio;
`;

// Fechas como texto AAAA-MM-DD (estilo 23) para no depender de zonas horarias
const ORDENES_COMPLETAS = `
  SELECT id_orden, id_mecanico, id_bicicleta,
         CONVERT(CHAR(10), fecha_ingreso, 23)    AS fecha_ingreso,
         CONVERT(CHAR(10), fecha_aprobacion, 23) AS fecha_aprobacion,
         CONVERT(CHAR(10), fecha_entrega, 23)    AS fecha_entrega,
         estado
  FROM ordenes;

  SELECT id_detalle_orden, id_orden, id_item, cantidad, precio_cobrado
  FROM detalle_ordenes;
`;

const ORDENES_ABIERTAS = `
  SELECT id_orden, id_bicicleta, estado
  FROM ordenes
  WHERE estado <> 'Entregada';
`;

router.get('/', async (req, res) => {
  const esAdmin = req.usuario.rol === 'administrador';
  const { recordsets } = await consultar(CATALOGOS + (esAdmin ? ORDENES_COMPLETAS : ORDENES_ABIERTAS));
  const [clientes, mecanicos, bicicletas, items_servicio, ordenes, detalle_ordenes = []] = recordsets;
  res.json({ clientes, mecanicos, bicicletas, items_servicio, ordenes, detalle_ordenes });
});

module.exports = router;
