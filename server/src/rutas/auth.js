// POST /api/auth/login · POST /api/auth/logout · GET /api/auth/yo
const express = require('express');
const { sql, consultar } = require('../db');
const seg = require('../seguridad');

const router = express.Router();

// Hash de relleno: si el usuario no existe se hace el mismo trabajo,
// así el tiempo de respuesta no revela qué usuarios existen.
const hashRelleno = seg.hashClave('relleno-para-igualar-tiempos');

router.post('/login', async (req, res) => {
  const ip = req.ip;
  if (seg.loginBloqueado(ip)) {
    throw new seg.ErrorApi(429, 'Demasiados intentos fallidos. Espera 15 minutos e intenta de nuevo.');
  }

  const usuario = String(req.body?.usuario ?? '').trim();
  const clave = String(req.body?.clave ?? '');
  if (!usuario || !clave) throw new seg.ErrorApi(400, 'Escribe tu usuario y tu contraseña.');

  const { recordset } = await consultar(
    'SELECT id_usuario, usuario, nombre, rol, clave_hash, activo, debe_cambiar_clave, id_mecanico FROM usuarios WHERE usuario = @usuario',
    { usuario: [sql.VarChar(30), usuario.slice(0, 30)] }
  );
  const encontrado = recordset[0];
  const valida = await seg.verificarClave(clave, encontrado ? encontrado.clave_hash : await hashRelleno);

  if (!encontrado || !valida || !encontrado.activo) {
    seg.anotarFallo(ip);
    throw new seg.ErrorApi(401, 'Usuario o contraseña incorrectos.');
  }

  seg.limpiarFallos(ip);
  await consultar('UPDATE usuarios SET ultimo_acceso = SYSDATETIME() WHERE id_usuario = @id',
    { id: [sql.Int, encontrado.id_usuario] });

  seg.abrirSesion(res, encontrado);
  res.json(seg.datosPublicos(encontrado));
});

router.post('/logout', (req, res) => {
  seg.cerrarSesion(res);
  res.status(204).end();
});

router.get('/yo', seg.requiereSesion, (req, res) => {
  res.json(req.usuario);
});

// POST /api/auth/cambiar-clave  { clave_actual, clave_nueva }
// Cualquier usuario cambia SU contraseña. Es lo único que puede hacer
// quien tiene una contraseña temporal.
router.post('/cambiar-clave', seg.requiereSesion, async (req, res) => {
  const actual = String(req.body?.clave_actual ?? '');
  const nueva = req.body?.clave_nueva;

  const { recordset } = await consultar('SELECT clave_hash FROM usuarios WHERE id_usuario = @id',
    { id: [sql.Int, req.usuario.id_usuario] });
  if (!recordset.length || !(await seg.verificarClave(actual, recordset[0].clave_hash))) {
    throw new seg.ErrorApi(400, 'La contraseña actual no es correcta.');
  }

  const error = seg.validarClaveNueva(nueva);
  if (error) throw new seg.ErrorApi(400, error);
  if (nueva === actual) throw new seg.ErrorApi(400, 'La contraseña nueva debe ser distinta de la actual.');

  await consultar(
    'UPDATE usuarios SET clave_hash = @hash, debe_cambiar_clave = 0 WHERE id_usuario = @id',
    { id: [sql.Int, req.usuario.id_usuario], hash: [sql.VarChar(200), await seg.hashClave(nueva)] });

  res.json(seg.datosPublicos({ ...req.usuario, debe_cambiar_clave: false }));
});

module.exports = router;
