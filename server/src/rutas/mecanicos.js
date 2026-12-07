// Catálogo de mecánicos (solo administrador)
// GET    /api/mecanicos        → lista con cuántas órdenes tiene cada uno
// POST   /api/mecanicos        { nombre, apellido }
// PATCH  /api/mecanicos/:id    { nombre?, apellido? }
// DELETE /api/mecanicos/:id    solo si no tiene órdenes (ordenes.id_mecanico → FK)
const express = require('express');
const { sql, consultar, enTransaccion } = require('../db');
const { ErrorApi } = require('../seguridad');

const router = express.Router();

const LISTA = `
  SELECT m.id_mecanico, m.nombre, m.apellido,
         (SELECT COUNT(*) FROM ordenes o WHERE o.id_mecanico = m.id_mecanico) AS ordenes
  FROM mecanicos m`;

function idValido(valor) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorApi(400, 'Mecánico inválido.');
  return id;
}

// Limpia y valida nombre y apellido (columnas VARCHAR(50) NOT NULL)
function validar(cuerpo, parcial = false) {
  const datos = {};
  const errores = [];
  for (const [campo, etiqueta] of [['nombre', 'el nombre'], ['apellido', 'el apellido']]) {
    if (parcial && cuerpo?.[campo] === undefined) continue;
    const valor = String(cuerpo?.[campo] ?? '').trim();
    if (!valor) errores.push(`Escribe ${etiqueta} del mecánico.`);
    else if (valor.length > 50) errores.push(`El campo ${campo} admite máximo 50 caracteres.`);
    datos[campo] = valor;
  }
  if (errores.length) throw new ErrorApi(400, errores);
  return datos;
}

async function buscar(id) {
  const { recordset } = await consultar(`${LISTA} WHERE m.id_mecanico = @id`, { id: [sql.Int, id] });
  return recordset[0];
}

router.get('/', async (req, res) => {
  const { recordset } = await consultar(`${LISTA} ORDER BY m.nombre, m.apellido`);
  res.json(recordset);
});

router.post('/', async (req, res) => {
  const datos = validar(req.body);

  const id = await enTransaccion(async tx => {
    const { recordset: repetido } = await consultar(
      'SELECT 1 FROM mecanicos WHERE nombre = @nombre AND apellido = @apellido',
      { nombre: [sql.VarChar(50), datos.nombre], apellido: [sql.VarChar(50), datos.apellido] }, tx);
    if (repetido.length) throw new ErrorApi(409, `Ya existe un mecánico llamado ${datos.nombre} ${datos.apellido}.`);

    // Las llaves no son IDENTITY: siguiente número con bloqueo
    const { recordset } = await consultar(
      'SELECT ISNULL(MAX(id_mecanico), 0) + 1 AS id FROM mecanicos WITH (UPDLOCK, HOLDLOCK)', {}, tx);
    const nuevo = recordset[0].id;
    await consultar(
      'INSERT INTO mecanicos (id_mecanico, nombre, apellido) VALUES (@id, @nombre, @apellido)',
      { id: [sql.Int, nuevo], nombre: [sql.VarChar(50), datos.nombre], apellido: [sql.VarChar(50), datos.apellido] }, tx);
    return nuevo;
  });

  res.status(201).json(await buscar(id));
});

router.patch('/:id', async (req, res) => {
  const id = idValido(req.params.id);
  const datos = validar(req.body, true);
  const campos = Object.keys(datos);
  if (!campos.length) throw new ErrorApi(400, 'No hay cambios para guardar.');

  const parametros = { id: [sql.Int, id] };
  campos.forEach(c => { parametros[c] = [sql.VarChar(50), datos[c]]; });
  const { rowsAffected } = await consultar(
    `UPDATE mecanicos SET ${campos.map(c => `${c} = @${c}`).join(', ')} WHERE id_mecanico = @id`, parametros);
  if (!rowsAffected[0]) throw new ErrorApi(404, 'El mecánico no existe.');

  res.json(await buscar(id));
});

// Un mecánico con órdenes no se borra: la orden perdería quién la hizo
router.delete('/:id', async (req, res) => {
  const id = idValido(req.params.id);
  const mecanico = await buscar(id);
  if (!mecanico) throw new ErrorApi(404, 'El mecánico no existe.');
  if (mecanico.ordenes > 0) {
    throw new ErrorApi(409, `No se puede eliminar: ${mecanico.nombre} tiene ${mecanico.ordenes} orden(es) registrada(s).`);
  }
  await consultar('DELETE FROM mecanicos WHERE id_mecanico = @id', { id: [sql.Int, id] });
  res.status(204).end();
});

module.exports = router;
