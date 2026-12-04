// Crea un usuario o le cambia la contraseña desde la terminal.
// Útil si se pierde la contraseña del administrador.
//
//   npm run crear-usuario -- <usuario> <tecnico|administrador> "<Nombre>" [contraseña]
//
// Si no das la contraseña se genera una aleatoria y se muestra.
// Si el usuario ya existe, se actualizan su nombre, rol y contraseña, y queda activo.
const crypto = require('crypto');
const db = require('../src/db');
const { hashClave, validarClaveNueva } = require('../src/seguridad');
const { modulosPorRol } = require('../src/config');

async function principal() {
  const [usuarioArg, rol, nombre, claveArg] = process.argv.slice(2);
  const usuario = String(usuarioArg || '').trim().toLowerCase();

  if (!/^[a-z0-9._-]{3,30}$/.test(usuario) || !modulosPorRol[rol] || !nombre) {
    console.log('Uso: npm run crear-usuario -- <usuario> <tecnico|administrador> "<Nombre>" [contraseña]');
    process.exitCode = 1;
    return;
  }

  const clave = claveArg || crypto.randomBytes(9).toString('base64url');
  const error = validarClaveNueva(clave);
  if (error) {
    console.log(error);
    process.exitCode = 1;
    return;
  }

  const parametros = {
    usuario: [db.sql.VarChar(30), usuario],
    nombre: [db.sql.VarChar(100), nombre],
    rol: [db.sql.VarChar(15), rol],
    hash: [db.sql.VarChar(200), await hashClave(clave)]
  };
  const { rowsAffected } = await db.consultar(
    'UPDATE usuarios SET nombre = @nombre, rol = @rol, clave_hash = @hash, activo = 1 WHERE usuario = @usuario',
    parametros);

  if (rowsAffected[0]) {
    console.log(`[ok] Usuario "${usuario}" actualizado.`);
  } else {
    await db.consultar(
      'INSERT INTO usuarios (usuario, nombre, rol, clave_hash) VALUES (@usuario, @nombre, @rol, @hash)', parametros);
    console.log(`[ok] Usuario "${usuario}" creado como ${rol}.`);
  }
  if (!claveArg) console.log(`     Contraseña: ${clave}`);
}

principal()
  .catch(error => {
    console.error('[error]', error.message);
    process.exitCode = 1;
  })
  .finally(() => db.cerrar());
