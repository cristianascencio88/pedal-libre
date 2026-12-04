// Servidor web local de Pedal Libre: API + front en http://localhost:3000
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const config = require('./src/config');
const db = require('./src/db');
const { ErrorApi, requiereSesion, requiereRol } = require('./src/seguridad');

const app = express();
const RAIZ = path.join(__dirname, '..'); // carpeta pedal-libre (el front)

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

// Cabeceras básicas de seguridad
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin'
  });
  next();
});

// ---------- API ----------
const api = express.Router();

// Si una petición trae cuerpo, debe ser JSON (los formularios de otros sitios no pueden enviarlo)
api.use((req, res, next) => {
  const tieneCuerpo = Number(req.headers['content-length']) > 0 || Boolean(req.headers['transfer-encoding']);
  if (tieneCuerpo && !req.is('application/json')) {
    throw new ErrorApi(415, 'Envía los datos como JSON.');
  }
  next();
});

api.get('/salud', async (req, res) => {
  await db.consultar('SELECT 1 AS ok');
  res.json({ api: 'ok', base_de_datos: 'ok' });
});

api.use('/auth', require('./src/rutas/auth'));
api.use('/datos', requiereSesion, require('./src/rutas/datos'));
api.use('/ordenes', requiereSesion, require('./src/rutas/ordenes'));
api.use('/usuarios', requiereSesion, requiereRol('administrador'), require('./src/rutas/usuarios'));

api.use((req, res) => {
  throw new ErrorApi(404, 'Ruta de la API no encontrada.');
});

app.use('/api', api);

// ---------- Front (solo estos archivos; nunca la carpeta server/) ----------
app.use('/css', express.static(path.join(RAIZ, 'css')));
app.use('/js', express.static(path.join(RAIZ, 'js')));
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(RAIZ, 'index.html')));
app.get('/login.html', (req, res) => res.sendFile(path.join(RAIZ, 'login.html')));

// ---------- Errores ----------
// Traduce errores de SQL Server a mensajes entendibles
function traducirErrorSql(error) {
  const numero = error.number ?? error.originalError?.info?.number ?? error.code;
  if (numero === 2627 || numero === 2601) return new ErrorApi(409, 'Ese registro ya existe.');
  if (numero === 547) {
    const texto = String(error.message);
    if (texto.includes('CK_items_stock')) return new ErrorApi(409, 'No hay stock suficiente para uno de los repuestos.');
    if (texto.includes('CK_ordenes_estado')) return new ErrorApi(409, 'Las fechas no cuadran con el estado de la orden.');
    return new ErrorApi(409, 'Los datos no cumplen las reglas de la base de datos.');
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') error = new ErrorApi(400, 'El JSON enviado no es válido.');
  const conocido = error instanceof ErrorApi ? error : traducirErrorSql(error);

  if (conocido) {
    return res.status(conocido.estado).json({ errores: conocido.errores });
  }

  console.error(`[error] ${req.method} ${req.originalUrl}:`, error);
  const sinBase = /ECONNREFUSED|Login failed|ODBC|connect|ESOCKET/i.test(String(error.message));
  res.status(sinBase ? 503 : 500).json({
    errores: [sinBase ? 'No se pudo conectar con la base de datos.' : 'Error interno del servidor.']
  });
});

// ---------- Arranque ----------
async function arrancar() {
  try {
    await db.consultar('SELECT TOP 1 1 FROM usuarios');
    console.log(`[ok] Conectado a SQL Server: ${config.db.servidor} / ${config.db.nombre}` +
      (db.usaLoginSql ? ' (login SQL)' : ' (autenticación de Windows)'));
  } catch (error) {
    console.error('[error] No se pudo usar la base de datos:', error.message);
    console.error('        Revisa que SQL Server esté encendido y ejecuta "npm run setup".');
  }

  // HOST=127.0.0.1 solo este equipo; HOST=0.0.0.0 abre la red local
  const servidor = app.listen(config.puerto, config.host, () => {
    console.log(`[ok] Pedal Libre en http://localhost:${config.puerto}`);
  });

  const apagar = async () => {
    servidor.close();
    await db.cerrar();
    process.exit(0);
  };
  process.on('SIGINT', apagar);
  process.on('SIGTERM', apagar);
}

arrancar();
