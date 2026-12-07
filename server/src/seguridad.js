// Contraseñas, sesiones y permisos por rol.
const crypto = require('crypto');
const { promisify } = require('util');
const jwt = require('jsonwebtoken');
const config = require('./config');
const { sql, consultar } = require('./db');

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'pedal_sesion';

// ---------- Errores que la API devuelve al front ----------
// El front espera { errores: ['...'] } con el código HTTP adecuado.
class ErrorApi extends Error {
  constructor(estado, errores) {
    const lista = Array.isArray(errores) ? errores : [errores];
    super(lista.join(' '));
    this.estado = estado;
    this.errores = lista;
  }
}

// ---------- Contraseñas (scrypt, sin dependencias externas) ----------
// Formato guardado: scrypt$N$r$p$sal$hash  (sal y hash en base64)
const N = 16384, R = 8, P = 1, LARGO = 64;

async function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const hash = await scrypt(clave, sal, LARGO, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${hash.toString('base64')}`;
}

async function verificarClave(clave, guardado) {
  const partes = String(guardado || '').split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [, n, r, p, salB64, hashB64] = partes;
  const esperado = Buffer.from(hashB64, 'base64');
  const calculado = await scrypt(clave, Buffer.from(salB64, 'base64'), esperado.length, {
    N: Number(n), r: Number(r), p: Number(p)
  });
  return crypto.timingSafeEqual(esperado, calculado);
}

function validarClaveNueva(clave) {
  if (typeof clave !== 'string' || clave.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (clave.length > 100) return 'La contraseña es demasiado larga.';
  if (!/[A-Za-z]/.test(clave) || !/\d/.test(clave)) return 'La contraseña debe tener letras y números.';
  return null;
}

// Contraseña temporal: 12 caracteres sin los que se confunden (0/O, 1/l/I).
// Siempre lleva letras y números, así cumple validarClaveNueva.
function generarClaveTemporal() {
  const letras = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const numeros = '23456789';
  const todos = letras + numeros;
  for (;;) {
    const clave = Array.from(crypto.randomBytes(12), b => todos[b % todos.length]).join('');
    if (/[A-Za-z]/.test(clave) && /\d/.test(clave)) return clave;
  }
}

// ---------- Sesión en cookie httpOnly ----------
function abrirSesion(res, usuario) {
  const horas = config.sesionHoras;
  const token = jwt.sign({ sub: usuario.id_usuario }, config.jwtSecreto, { expiresIn: `${horas}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,       // el JavaScript de la página no puede leerla
    sameSite: 'strict',   // no viaja en peticiones desde otros sitios
    secure: false,        // servidor local por http; poner true si se usa https
    maxAge: horas * 3600 * 1000,
    path: '/'
  });
}

function cerrarSesion(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

function datosPublicos(u) {
  return {
    id_usuario: u.id_usuario,
    usuario: u.usuario,
    nombre: u.nombre,
    rol: u.rol,
    id_mecanico: u.id_mecanico ?? null, // el mecánico que es este usuario (para preseleccionarlo)
    debe_cambiar_clave: Boolean(u.debe_cambiar_clave),
    // Con contraseña temporal no se ve ningún módulo hasta cambiarla
    modulos: u.debe_cambiar_clave ? [] : (config.modulosPorRol[u.rol] || [])
  };
}

// Exige una sesión válida. El usuario se vuelve a leer de la base en cada
// petición: si lo desactivan o le cambian el rol, aplica de inmediato.
async function requiereSesion(req, res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new ErrorApi(401, 'Inicia sesión para continuar.');

  let datos;
  try {
    datos = jwt.verify(token, config.jwtSecreto);
  } catch {
    cerrarSesion(res);
    throw new ErrorApi(401, 'Tu sesión venció. Inicia sesión otra vez.');
  }

  const { recordset } = await consultar(
    'SELECT id_usuario, usuario, nombre, rol, activo, debe_cambiar_clave, id_mecanico FROM usuarios WHERE id_usuario = @id',
    { id: [sql.Int, Number(datos.sub)] }
  );
  const usuario = recordset[0];
  if (!usuario || !usuario.activo) {
    cerrarSesion(res);
    throw new ErrorApi(401, 'Tu usuario no está activo.');
  }

  req.usuario = datosPublicos(usuario);
  next();
}

// Con contraseña temporal solo se puede cambiar la contraseña o salir.
// El front reconoce el código y lleva a la pantalla de cambio.
function requiereClaveAlDia(req, res, next) {
  if (req.usuario.debe_cambiar_clave) {
    const error = new ErrorApi(403, 'Debes cambiar tu contraseña temporal antes de continuar.');
    error.codigo = 'DEBE_CAMBIAR_CLAVE';
    throw error;
  }
  next();
}

// Exige uno de los roles indicados (después de requiereSesion)
function requiereRol(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.usuario.rol)) {
      throw new ErrorApi(403, 'Tu rol no tiene permiso para esta acción.');
    }
    next();
  };
}

// ---------- Freno a intentos de login (en memoria) ----------
const intentos = new Map(); // ip -> { fallos, desde }
const MAX_FALLOS = 8;
const VENTANA_MS = 15 * 60 * 1000;

function loginBloqueado(ip) {
  const registro = intentos.get(ip);
  if (!registro) return false;
  if (Date.now() - registro.desde > VENTANA_MS) {
    intentos.delete(ip);
    return false;
  }
  return registro.fallos >= MAX_FALLOS;
}

function anotarFallo(ip) {
  const registro = intentos.get(ip);
  if (!registro || Date.now() - registro.desde > VENTANA_MS) intentos.set(ip, { fallos: 1, desde: Date.now() });
  else registro.fallos++;
}

function limpiarFallos(ip) {
  intentos.delete(ip);
}

module.exports = {
  ErrorApi,
  hashClave,
  verificarClave,
  validarClaveNueva,
  generarClaveTemporal,
  requiereClaveAlDia,
  abrirSesion,
  cerrarSesion,
  datosPublicos,
  requiereSesion,
  requiereRol,
  loginBloqueado,
  anotarFallo,
  limpiarFallos
};
