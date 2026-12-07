// Gestión de usuarios (solo administrador)
// GET   /api/usuarios
// POST  /api/usuarios        { usuario, nombre, rol, clave, id_mecanico? }
// PATCH /api/usuarios/:id    { nombre?, rol?, activo?, clave?, id_mecanico? }
//
// id_mecanico enlaza la cuenta con el mecánico que es esa persona (o null si no repara).
// POST  /api/usuarios/:id/restablecer-clave  → { clave_temporal }
//
// Toda contraseña que pone el administrador es TEMPORAL: el usuario
// debe cambiarla en su siguiente login (debe_cambiar_clave = 1).
const express = require('express');
const { sql, consultar } = require('../db');
const { ErrorApi, hashClave, validarClaveNueva, generarClaveTemporal } = require('../seguridad');
const { modulosPorRol } = require('../config');

const router = express.Router();
const ROLES = Object.keys(modulosPorRol);

const COLUMNAS = `id_usuario, usuario, nombre, rol, activo, debe_cambiar_clave, id_mecanico,
  CONVERT(VARCHAR(16), creado_en, 120)     AS creado_en,
  CONVERT(VARCHAR(16), ultimo_acceso, 120) AS ultimo_acceso`;

// Revisa el mecánico a enlazar: null (ninguno) o uno activo que no tenga otro usuario.
// Devuelve el id limpio o agrega el error a la lista.
async function validarMecanico(valor, idUsuario, errores) {
  if (valor === null || valor === '') return null;
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    errores.push('El mecánico elegido no es válido.');
    return null;
  }
  const { recordset } = await consultar(
    `SELECT m.activo, u.usuario
     FROM mecanicos m
     LEFT JOIN usuarios u ON u.id_mecanico = m.id_mecanico AND u.id_usuario <> @usuario
     WHERE m.id_mecanico = @id`,
    { id: [sql.Int, id], usuario: [sql.Int, idUsuario ?? 0] });
  if (!recordset.length) errores.push('El mecánico elegido no existe.');
  else if (!recordset[0].activo) errores.push('El mecánico elegido ya no trabaja en el taller.');
  else if (recordset[0].usuario) errores.push(`Ese mecánico ya está enlazado al usuario ${recordset[0].usuario}.`);
  return id;
}

router.get('/', async (req, res) => {
  const { recordset } = await consultar(`SELECT ${COLUMNAS} FROM usuarios ORDER BY usuario`);
  res.json(recordset);
});

router.post('/', async (req, res) => {
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase();
  const nombre = String(req.body?.nombre ?? '').trim();
  const rol = String(req.body?.rol ?? '');
  const clave = req.body?.clave;

  const errores = [];
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) errores.push('El usuario debe tener de 3 a 30 letras minúsculas, números, punto, guion o guion bajo.');
  if (!nombre || nombre.length > 100) errores.push('Escribe el nombre de la persona (máximo 100 caracteres).');
  if (!ROLES.includes(rol)) errores.push('El rol debe ser técnico o administrador.');
  const errorClave = validarClaveNueva(clave);
  if (errorClave) errores.push(errorClave);
  const idMecanico = await validarMecanico(req.body?.id_mecanico ?? null, null, errores);
  if (errores.length) throw new ErrorApi(400, errores);

  const { recordset: existe } = await consultar('SELECT 1 FROM usuarios WHERE usuario = @u',
    { u: [sql.VarChar(30), usuario] });
  if (existe.length) throw new ErrorApi(409, 'Ya existe un usuario con ese nombre.');

  const { recordset } = await consultar(
    `INSERT INTO usuarios (usuario, nombre, rol, clave_hash, debe_cambiar_clave, id_mecanico)
     OUTPUT inserted.id_usuario
     VALUES (@usuario, @nombre, @rol, @hash, 1, @mecanico)`,
    {
      mecanico: [sql.Int, idMecanico],
      usuario: [sql.VarChar(30), usuario],
      nombre: [sql.VarChar(100), nombre],
      rol: [sql.VarChar(15), rol],
      hash: [sql.VarChar(200), await hashClave(clave)]
    });

  const { recordset: creado } = await consultar(`SELECT ${COLUMNAS} FROM usuarios WHERE id_usuario = @id`,
    { id: [sql.Int, recordset[0].id_usuario] });
  res.status(201).json(creado[0]);
});

router.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorApi(400, 'Usuario inválido.');
  const cuerpo = req.body ?? {};
  const esUnoMismo = id === req.usuario.id_usuario;

  const cambios = [];
  const parametros = { id: [sql.Int, id] };
  const errores = [];

  if (cuerpo.nombre !== undefined) {
    const nombre = String(cuerpo.nombre).trim();
    if (!nombre || nombre.length > 100) errores.push('Escribe el nombre de la persona (máximo 100 caracteres).');
    cambios.push('nombre = @nombre');
    parametros.nombre = [sql.VarChar(100), nombre];
  }
  if (cuerpo.rol !== undefined) {
    if (!ROLES.includes(cuerpo.rol)) errores.push('El rol debe ser técnico o administrador.');
    if (esUnoMismo && cuerpo.rol !== 'administrador') errores.push('No puedes quitarte el rol de administrador a ti mismo.');
    cambios.push('rol = @rol');
    parametros.rol = [sql.VarChar(15), cuerpo.rol];
  }
  if (cuerpo.activo !== undefined) {
    if (typeof cuerpo.activo !== 'boolean') errores.push('El campo activo debe ser verdadero o falso.');
    if (esUnoMismo && cuerpo.activo === false) errores.push('No puedes desactivar tu propio usuario.');
    cambios.push('activo = @activo');
    parametros.activo = [sql.Bit, cuerpo.activo];
  }
  if (cuerpo.id_mecanico !== undefined) {
    parametros.mecanico = [sql.Int, await validarMecanico(cuerpo.id_mecanico, id, errores)];
    cambios.push('id_mecanico = @mecanico');
  }
  if (cuerpo.clave !== undefined) {
    const errorClave = validarClaveNueva(cuerpo.clave);
    if (esUnoMismo) errores.push('Tu propia contraseña cámbiala con "Cambiar mi contraseña".');
    else if (errorClave) errores.push(errorClave);
    else {
      cambios.push('clave_hash = @hash', 'debe_cambiar_clave = 1');
      parametros.hash = [sql.VarChar(200), await hashClave(cuerpo.clave)];
    }
  }

  if (errores.length) throw new ErrorApi(400, errores);
  if (!cambios.length) throw new ErrorApi(400, 'No hay cambios para guardar.');

  const { rowsAffected } = await consultar(`UPDATE usuarios SET ${cambios.join(', ')} WHERE id_usuario = @id`, parametros);
  if (!rowsAffected[0]) throw new ErrorApi(404, 'El usuario no existe.');

  const { recordset } = await consultar(`SELECT ${COLUMNAS} FROM usuarios WHERE id_usuario = @id`, { id: [sql.Int, id] });
  res.json(recordset[0]);
});

// El sistema genera una contraseña temporal aleatoria y la devuelve UNA vez
// para que el administrador se la entregue al usuario (p. ej. a un mecánico).
router.post('/:id/restablecer-clave', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorApi(400, 'Usuario inválido.');
  if (id === req.usuario.id_usuario) {
    throw new ErrorApi(400, 'Tu propia contraseña cámbiala con "Cambiar mi contraseña".');
  }

  const clave = generarClaveTemporal();
  const { recordset } = await consultar(
    `UPDATE usuarios SET clave_hash = @hash, debe_cambiar_clave = 1
     OUTPUT inserted.usuario
     WHERE id_usuario = @id`,
    { id: [sql.Int, id], hash: [sql.VarChar(200), await hashClave(clave)] });
  if (!recordset.length) throw new ErrorApi(404, 'El usuario no existe.');

  res.json({ usuario: recordset[0].usuario, clave_temporal: clave });
});

module.exports = router;
