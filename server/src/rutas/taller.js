// Identidad del taller (tabla dbo.taller, una sola fila; ver docs/decisiones.md)
// GET   /api/taller   cualquier usuario con sesión → { id_taller, nombre, ciudad }
// PATCH /api/taller   solo administrador           { nombre?, ciudad? }
// El id_taller NUNCA se cambia: lo genera la base una vez y viaja con los datos.
const express = require('express');
const { sql, consultar } = require('../db');
const { ErrorApi, requiereRol } = require('../seguridad');

const router = express.Router();

const CAMPOS_EDITABLES = ['nombre', 'ciudad'];

async function leerTaller() {
  const { recordset } = await consultar('SELECT id_taller, nombre, ciudad FROM dbo.taller WHERE fila = 1');
  if (!recordset.length) throw new ErrorApi(500, 'No están los datos del taller. Ejecuta la preparación de la base (npm run setup).');
  return recordset[0];
}

// Revisa el cuerpo y devuelve solo los cambios válidos
function validar(cuerpo) {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) throw new ErrorApi(400, 'Envía los cambios del taller.');
  if ('id_taller' in cuerpo) throw new ErrorApi(400, 'El id del taller no se puede cambiar.');
  const desconocidos = Object.keys(cuerpo).filter(c => !CAMPOS_EDITABLES.includes(c));
  if (desconocidos.length) throw new ErrorApi(400, `Solo se pueden cambiar nombre y ciudad (sobra: ${desconocidos.join(', ')}).`);

  const cambios = {};
  const errores = [];
  if (cuerpo.nombre !== undefined) {
    const nombre = String(cuerpo.nombre ?? '').trim();
    if (!nombre) errores.push('Escribe el nombre del taller.');
    else if (nombre.length > 100) errores.push('El nombre admite máximo 100 caracteres.');
    cambios.nombre = nombre;
  }
  if (cuerpo.ciudad !== undefined) {
    const ciudad = String(cuerpo.ciudad ?? '').trim();
    if (ciudad.length > 60) errores.push('La ciudad admite máximo 60 caracteres.');
    cambios.ciudad = ciudad || null; // vacía = "sin dato" (NULL)
  }
  if (errores.length) throw new ErrorApi(400, errores);
  if (!Object.keys(cambios).length) throw new ErrorApi(400, 'No hay cambios para guardar.');
  return cambios;
}

router.get('/', async (req, res) => {
  res.json(await leerTaller());
});

router.patch('/', requiereRol('administrador'), async (req, res) => {
  const cambios = validar(req.body);
  const tamanos = { nombre: 100, ciudad: 60 };
  const parametros = {};
  for (const [campo, valor] of Object.entries(cambios)) parametros[campo] = [sql.VarChar(tamanos[campo]), valor];

  await consultar(
    `UPDATE dbo.taller SET ${Object.keys(cambios).map(c => `${c} = @${c}`).join(', ')} WHERE fila = 1`,
    parametros);
  res.json(await leerTaller());
});

module.exports = router;
