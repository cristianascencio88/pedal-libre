// Conexión a SQL Server.
// Por defecto usa autenticación de Windows (driver msnodesqlv8 + ODBC).
// Si .env trae DB_USUARIO y DB_CLAVE, usa un login de SQL Server (driver tedious).
const { db } = require('./config');

const usaLoginSql = Boolean(db.usuario && db.clave);
const sql = usaLoginSql ? require('mssql') : require('mssql/msnodesqlv8');

function configuracion(baseDatos = db.nombre) {
  const pool = { max: 10, min: 0, idleTimeoutMillis: 30000 };

  if (usaLoginSql) {
    // ".\SQLEXPRESS" -> servidor "localhost", instancia "SQLEXPRESS"
    // "db" (contenedor) -> servidor "db", puerto DB_PUERTO o 1433
    const [host, instancia] = db.servidor.split('\\');
    return {
      server: host === '.' || !host ? 'localhost' : host,
      ...(instancia ? {} : { port: db.puerto }),
      database: baseDatos,
      user: db.usuario,
      password: db.clave,
      options: { instanceName: instancia, encrypt: false, trustServerCertificate: true },
      pool
    };
  }

  return {
    connectionString:
      `Driver={${db.driver}};Server=${db.servidor};Database=${baseDatos};` +
      'Trusted_Connection=yes;TrustServerCertificate=yes;',
    pool
  };
}

// Crea la base (con la intercalación en español) si todavía no existe.
// Se conecta a master porque la base aún no está.
async function crearBaseSiFalta() {
  const pool = await new sql.ConnectionPool(configuracion('master')).connect();
  try {
    await pool.request()
      .input('nombre', sql.NVarChar(128), db.nombre)
      .query(`IF DB_ID(@nombre) IS NULL
              BEGIN
                DECLARE @crear NVARCHAR(400) =
                  N'CREATE DATABASE ' + QUOTENAME(@nombre) + N' COLLATE Modern_Spanish_CI_AS';
                EXEC (@crear);
              END`);
  } finally {
    await pool.close();
  }
}

let poolPromesa = null;

// Un solo pool para toda la aplicación
function obtenerPool() {
  if (!poolPromesa) {
    poolPromesa = new sql.ConnectionPool(configuracion())
      .connect()
      .catch(error => {
        poolPromesa = null; // se reintenta en la siguiente petición
        throw error;
      });
  }
  return poolPromesa;
}

// Atajo: consulta con parámetros { nombre: [tipo, valor] }
async function consultar(texto, parametros = {}, transaccion = null) {
  const peticion = transaccion ? new sql.Request(transaccion) : (await obtenerPool()).request();
  for (const [nombre, [tipo, valor]] of Object.entries(parametros)) {
    peticion.input(nombre, tipo, valor);
  }
  return peticion.query(texto);
}

// Ejecuta fn(transaccion) y hace COMMIT; si algo falla, ROLLBACK
async function enTransaccion(fn) {
  const transaccion = new sql.Transaction(await obtenerPool());
  await transaccion.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const resultado = await fn(transaccion);
    await transaccion.commit();
    return resultado;
  } catch (error) {
    try { await transaccion.rollback(); } catch { /* ya estaba cerrada */ }
    throw error;
  }
}

async function cerrar() {
  if (poolPromesa) {
    const pool = await poolPromesa.catch(() => null);
    poolPromesa = null;
    if (pool) await pool.close();
  }
}

module.exports = { sql, configuracion, obtenerPool, consultar, enTransaccion, cerrar, crearBaseSiFalta, usaLoginSql };
