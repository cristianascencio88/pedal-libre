// Prepara la base de datos. Lo usan "npm run setup", el contenedor al arrancar y las pruebas.
//   0. Crea la base si no existe (en una instalación nueva empieza vacía).
//   1. Ejecuta en orden los scripts numerados de sql/ (todos se pueden repetir).
//   2. Si no hay ningún administrador, crea "admin" con una contraseña temporal
//      aleatoria que debe cambiar en su primer login.
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { hashClave, generarClaveTemporal } = require('./seguridad');

const CARPETA_SQL = path.join(__dirname, '..', '..', 'sql');

// SQL Server puede tardar en aceptar conexiones (sobre todo en el contenedor)
async function esperarServidor(intentos, log) {
  for (let i = 1; ; i++) {
    try {
      await db.crearBaseSiFalta();
      return;
    } catch (error) {
      // Solo se reintenta si el servidor aún no responde; un error de SQL se muestra de una vez
      const deConexion = error.name === 'ConnectionError' || /ESOCKET|ETIMEOUT|ELOGIN|ECONN/.test(error.code || '');
      if (!deConexion || i >= intentos) throw error;
      log(`[..] Esperando a SQL Server (${i}/${intentos}): ${error.message}`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

async function aplicarScripts(log) {
  const archivos = fs.readdirSync(CARPETA_SQL).filter(a => /^\d+_.*\.sql$/i.test(a)).sort();
  for (const archivo of archivos) {
    const lotes = fs.readFileSync(path.join(CARPETA_SQL, archivo), 'utf8')
      .replace(/^\s*USE\s+\S+?\s*;?\s*$/gim, '') // la conexión ya apunta a la base configurada
      .split(/^\s*GO\s*$/im)
      .map(l => l.trim())
      .filter(l => l.replace(/--.*$/gm, '').trim()); // descarta lotes con solo comentarios
    for (const lote of lotes) await db.consultar(lote);
    log(`[ok] ${archivo}`);
  }
  return archivos;
}

// Devuelve la contraseña temporal si creó el admin; null si ya había administrador
async function crearAdminSiFalta() {
  const { recordset } = await db.consultar(
    "SELECT COUNT(*) AS total FROM usuarios WHERE rol = 'administrador'");
  if (recordset[0].total > 0) return null;

  const clave = generarClaveTemporal();
  await db.consultar(
    `INSERT INTO usuarios (usuario, nombre, rol, clave_hash, debe_cambiar_clave)
     VALUES ('admin', 'Administrador', 'administrador', @hash, 1)`,
    { hash: [db.sql.VarChar(200), await hashClave(clave)] });
  return clave;
}

async function prepararBase({ intentos = 30, log = console.log } = {}) {
  await esperarServidor(intentos, log);
  log('[ok] Base de datos disponible.');
  const scripts = await aplicarScripts(log);
  const claveAdmin = await crearAdminSiFalta();
  return { scripts, claveAdmin };
}

module.exports = { prepararBase };
