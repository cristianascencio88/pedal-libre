// Lee server/.env (si existe) y deja la configuración en un solo lugar.
const path = require('path');
const crypto = require('crypto');

try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch {
  // Sin .env se usan los valores por defecto de abajo
}

const env = process.env;

let jwtSecreto = env.JWT_SECRETO;
if (!jwtSecreto || jwtSecreto.startsWith('cambia-esto')) {
  jwtSecreto = crypto.randomBytes(32).toString('hex');
  console.warn('[aviso] JWT_SECRETO no está en .env: las sesiones se cerrarán al reiniciar el servidor.');
}

module.exports = {
  puerto: Number(env.PUERTO) || 3000,
  host: env.HOST || '127.0.0.1',
  db: {
    servidor: env.DB_SERVIDOR || '.\\SQLEXPRESS',
    nombre: env.DB_NOMBRE || 'pedal_libre',
    driver: env.DB_DRIVER || 'ODBC Driver 18 for SQL Server',
    puerto: Number(env.DB_PUERTO) || 1433,
    usuario: env.DB_USUARIO || '',
    clave: env.DB_CLAVE || ''
  },
  jwtSecreto,
  sesionHoras: Number(env.SESION_HORAS) || 8,

  // Qué módulos ve cada rol. El front lo recibe en /api/auth/yo.
  modulosPorRol: {
    tecnico: ['registro'],
    administrador: ['registro', 'facturas', 'reportes', 'mecanicos', 'items', 'usuarios']
  }
};
