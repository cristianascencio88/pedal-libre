// Entorno de pruebas: base temporal propia, app en un puerto libre y limpieza al final.
// NUNCA toca la base real: el nombre se fija aquí antes de cargar la configuración
// y se verifica antes de crear o borrar nada.
const path = require('path');
const { spawnSync } = require('child_process');

const NOMBRE_BD = `pedal_libre_test_${process.pid}_${Date.now().toString(36)}`;
process.env.DB_NOMBRE = NOMBRE_BD;

const config = require('../src/config');
if (config.db.nombre !== NOMBRE_BD || !config.db.nombre.startsWith('pedal_libre_test_')) {
  throw new Error(`Las pruebas solo corren sobre una base pedal_libre_test_*; la configuración apunta a "${config.db.nombre}".`);
}

const db = require('../src/db');
const app = require('../src/app');

const CARPETA_SERVER = path.join(__dirname, '..');

// Ejecuta scripts/preparar-bd.js como lo hace el contenedor (y deploy.sh lee su salida)
function ejecutarPreparacion() {
  const r = spawnSync(process.execPath, ['scripts/preparar-bd.js'], {
    cwd: CARPETA_SERVER,
    env: { ...process.env, DB_NOMBRE: NOMBRE_BD },
    encoding: 'utf8',
    timeout: 120000
  });
  if (r.status !== 0) throw new Error(`preparar-bd.js falló:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

// Catálogo mínimo para poder registrar órdenes
async function cargarCatalogo() {
  await db.consultar(`
    INSERT INTO mecanicos (id_mecanico, nombre, apellido) VALUES (1, 'Pedro', 'Prueba');
    INSERT INTO items_servicio (id_item, nombre, referencia, descripcion, cantidad_stock, tipo, precio_unitario) VALUES
      (1, 'Mano de obra', 'MO-1', 'Revisión', NULL, 'Mano de Obra', 25000),
      (2, 'Neumático', 'R-1', 'Neumático rin 29', 5, 'Repuestos', 18000);`);
}

let servidor = null;
let base = '';

function iniciarServidor() {
  return new Promise(resolve => {
    servidor = app.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${servidor.address().port}`;
      resolve(base);
    });
  });
}

// Cliente HTTP con su propia cookie de sesión (cada usuario, su navegador)
function cliente() {
  let cookie = '';
  return async (metodo, ruta, cuerpo) => {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: {
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {})
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined
    });
    const nueva = r.headers.get('set-cookie');
    if (nueva) cookie = nueva.split(';')[0];
    const texto = await r.text();
    let json;
    try { json = JSON.parse(texto); } catch { json = texto; }
    return { status: r.status, json };
  };
}

async function finalizar() {
  if (servidor) await new Promise(r => servidor.close(r));
  await db.cerrar();

  // Borra la base temporal (conectado a master)
  const pool = await new db.sql.ConnectionPool(db.configuracion('master')).connect();
  try {
    await pool.request().input('nombre', db.sql.NVarChar(128), NOMBRE_BD).query(`
      IF DB_ID(@nombre) IS NOT NULL AND @nombre LIKE 'pedal[_]libre[_]test[_]%'
      BEGIN
        DECLARE @sql NVARCHAR(400) =
          N'ALTER DATABASE ' + QUOTENAME(@nombre) + N' SET SINGLE_USER WITH ROLLBACK IMMEDIATE; ' +
          N'DROP DATABASE ' + QUOTENAME(@nombre);
        EXEC (@sql);
      END`);
  } finally {
    await pool.close();
  }
}

module.exports = { NOMBRE_BD, db, ejecutarPreparacion, cargarCatalogo, iniciarServidor, cliente, finalizar };
