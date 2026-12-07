// Mecánicos del taller (solo administrador)
// GET   /api/mecanicos        lista, con el usuario enlazado y cuántas órdenes tiene
// POST  /api/mecanicos        { nombre, apellido }
// PATCH /api/mecanicos/:id    { nombre?, apellido?, activo? }
//
// Un mecánico no se borra: se desactiva. Sus órdenes viejas lo siguen necesitando.
const express = require('express');
const { sql, consultar, enTransaccion } = require('../db');
const { ErrorApi } = require('../seguridad');

const router = express.Router();

const LISTA = `
  SELECT m.id_mecanico, m.nombre, m.apellido, m.activo,
         u.usuario AS usuario,
         (SELECT COUNT(*) FROM ordenes o WHERE o.id_mecanico = m.id_mecanico) AS ordenes
  FROM mecanicos m
  LEFT JOIN usuarios u ON u.id_mecanico = m.id_mecanico`;

function nombreValido(valor, campo, errores) {
  const texto = String(valor ?? '').trim();
  if (!texto || texto.length > 50) errores.push(`Escribe el ${campo} del mecánico (máximo 50 caracteres).`);
  return texto;
}

function idValido(valor) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw new ErrorApi(400, 'Mecánico inválido.');
  return id;
}

async function leer(id) {
  const { recordset } = await consultar(`${LISTA} WHERE m.id_mecanico = @id`, { id: [sql.Int, id] });
  return recordset[0];
}

router.get('/', async (req, res) => {
  const { recordset } = await consultar(`${LISTA} ORDER BY m.activo DESC, m.nombre, m.apellido`);
  res.json(recordset);
});

router.post('/', async (req, res) => {
  const errores = [];
  const nombre = nombreValido(req.body?.nombre, 'nombre', errores);
  const apellido = nombreValido(req.body?.apellido, 'apellido', errores);
  if (errores.length) throw new ErrorApi(400, errores);

  // La llave no es IDENTITY: siguiente número con bloqueo, como en las órdenes
  const id = await enTransaccion(async tx => {
    const { recordset } = await consultar(
      'SELECT ISNULL(MAX(id_mecanico), 0) + 1 AS id FROM mecanicos WITH (UPDLOCK, HOLDLOCK)', {}, tx);
    const nuevo = recordset[0].id;
    await consultar(
      'INSERT INTO mecanicos (id_mecanico, nombre, apellido, activo) VALUES (@id, @nombre, @apellido, 1)',
      { id: [sql.Int, nuevo], nombre: [sql.VarChar(50), nombre], apellido: [sql.VarChar(50), apellido] }, tx);
    return nuevo;
  });

  res.status(201).json(await leer(id));
});

router.patch('/:id', async (req, res) => {
  const id = idValido(req.params.id);
  const cuerpo = req.body ?? {};
  const errores = [];
  const cambios = [];
  const parametros = { id: [sql.Int, id] };

  if (cuerpo.nombre !== undefined) {
    parametros.nombre = [sql.VarChar(50), nombreValido(cuerpo.nombre, 'nombre', errores)];
    cambios.push('nombre = @nombre');
  }
  if (cuerpo.apellido !== undefined) {
    parametros.apellido = [sql.VarChar(50), nombreValido(cuerpo.apellido, 'apellido', errores)];
    cambios.push('apellido = @apellido');
  }
  if (cuerpo.activo !== undefined) {
    if (typeof cuerpo.activo !== 'boolean') errores.push('El campo activo debe ser verdadero o falso.');
    parametros.activo = [sql.Bit, cuerpo.activo];
    cambios.push('activo = @activo');
  }

  if (errores.length) throw new ErrorApi(400, errores);
  if (!cambios.length) throw new ErrorApi(400, 'No hay cambios para guardar.');

  const { rowsAffected } = await consultar(
    `UPDATE mecanicos SET ${cambios.join(', ')} WHERE id_mecanico = @id`, parametros);
  if (!rowsAffected[0]) throw new ErrorApi(404, 'El mecánico no existe.');

  res.json(await leer(id));
});

module.exports = router;
