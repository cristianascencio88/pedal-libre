// La aplicación Express: API + front. server.js la enciende; las pruebas la usan directo.
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./db');
const version = require('./version');
const { ErrorApi, requiereSesion, requiereClaveAlDia, requiereRol } = require('./seguridad');

const app = express();
const RAIZ = path.join(__dirname, '..', '..'); // carpeta pedal-libre (el front)

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' })); // 1 MB: alcanza para un CSV de ~1000 ítems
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

// Versión que está corriendo (pública: se muestra también en el login)
api.get('/version', (req, res) => res.json(version));

// Con contraseña temporal solo funcionan /auth (login, yo, cambiar-clave, logout)
const sesionAlDia = [requiereSesion, requiereClaveAlDia];

api.use('/auth', require('./rutas/auth'));
api.use('/datos', sesionAlDia, require('./rutas/datos'));
// Identidad del taller: todos la leen; solo el administrador edita nombre y ciudad (el PATCH lo exige adentro)
api.use('/taller', sesionAlDia, require('./rutas/taller'));
api.use('/ordenes', sesionAlDia, require('./rutas/ordenes'));
api.use('/usuarios', sesionAlDia, requiereRol('administrador'), require('./rutas/usuarios'));
// Catálogos: solo el administrador los ve y los modifica
api.use('/mecanicos', sesionAlDia, requiereRol('administrador'), require('./rutas/mecanicos'));
api.use('/items', sesionAlDia, requiereRol('administrador'), require('./rutas/items'));

api.use((req, res) => {
  throw new ErrorApi(404, 'Ruta de la API no encontrada.');
});

app.use('/api', api);

// ---------- Front (solo estos archivos; nunca la carpeta server/) ----------
app.use('/css', express.static(path.join(RAIZ, 'css')));
app.use('/js', express.static(path.join(RAIZ, 'js')));
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(RAIZ, 'index.html')));
app.get('/login.html', (req, res) => res.sendFile(path.join(RAIZ, 'login.html')));
app.get('/cambiar-clave.html', (req, res) => res.sendFile(path.join(RAIZ, 'cambiar-clave.html')));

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
    return res.status(conocido.estado).json({
      errores: conocido.errores,
      ...(conocido.codigo ? { codigo: conocido.codigo } : {})
    });
  }

  console.error(`[error] ${req.method} ${req.originalUrl}:`, error);
  const sinBase = /ECONNREFUSED|Login failed|ODBC|connect|ESOCKET/i.test(String(error.message));
  res.status(sinBase ? 503 : 500).json({
    errores: [sinBase ? 'No se pudo conectar con la base de datos.' : 'Error interno del servidor.']
  });
});

module.exports = app;
