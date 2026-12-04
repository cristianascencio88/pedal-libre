// npm run setup
// 0. Crea la base pedal_libre si no existe (en el contenedor empieza vacía).
// 1. Ejecuta en orden los scripts de sql/ (esquema, usuarios, admin...).
//    Todos se pueden repetir sin dañar nada.
// 2. Si no hay ningún usuario, crea "admin" (administrador) y "tecnico" (técnico)
//    con contraseñas aleatorias que se muestran UNA sola vez.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../src/db');
const { hashClave } = require('../src/seguridad');

function claveAleatoria() {
  // 12 caracteres sin letras que se confunden (0/O, 1/l/I)
  const letras = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(12), b => letras[b % letras.length]).join('');
}

// SQL Server puede tardar en aceptar conexiones (sobre todo en el contenedor)
async function esperarServidor(intentos = 30) {
  for (let i = 1; ; i++) {
    try {
      await db.crearBaseSiFalta();
      return;
    } catch (error) {
      // Solo se reintenta si el servidor aún no responde; un error de SQL se muestra de una vez
      const deConexion = error.name === 'ConnectionError' || /ESOCKET|ETIMEOUT|ELOGIN|ECONN/.test(error.code || '');
      if (!deConexion || i >= intentos) throw error;
      console.log(`[..] Esperando a SQL Server (${i}/${intentos}): ${error.message}`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

async function principal() {
  await esperarServidor();
  console.log('[ok] Base de datos disponible.');

  // Todos los scripts numerados de sql/, en orden (00_, 01_, 02_...)
  const carpeta = path.join(__dirname, '..', '..', 'sql');
  const archivos = fs.readdirSync(carpeta).filter(a => /^\d+_.*\.sql$/i.test(a)).sort();

  for (const archivo of archivos) {
    const lotes = fs.readFileSync(path.join(carpeta, archivo), 'utf8')
      .replace(/^\s*USE\s+\S+?\s*;?\s*$/gim, '') // la conexión ya apunta a la base de .env
      .split(/^\s*GO\s*$/im)
      .map(l => l.trim())
      .filter(l => l.replace(/--.*$/gm, '').trim()); // descarta lotes con solo comentarios
    for (const lote of lotes) await db.consultar(lote);
    console.log(`[ok] ${archivo}`);
  }

  const { recordset } = await db.consultar('SELECT COUNT(*) AS total FROM usuarios');
  if (recordset[0].total > 0) {
    console.log(`[ok] Ya hay ${recordset[0].total} usuario(s); no se crean usuarios iniciales.`);
    return;
  }

  const iniciales = [
    { usuario: 'admin', nombre: 'Administrador', rol: 'administrador' },
    { usuario: 'tecnico', nombre: 'Técnico de prueba', rol: 'tecnico' }
  ];

  console.log('\nUsuarios creados (guarda estas contraseñas, no se vuelven a mostrar):\n');
  for (const u of iniciales) {
    const clave = claveAleatoria();
    await db.consultar(
      'INSERT INTO usuarios (usuario, nombre, rol, clave_hash) VALUES (@usuario, @nombre, @rol, @hash)',
      {
        usuario: [db.sql.VarChar(30), u.usuario],
        nombre: [db.sql.VarChar(100), u.nombre],
        rol: [db.sql.VarChar(15), u.rol],
        hash: [db.sql.VarChar(200), await hashClave(clave)]
      });
    console.log(`  ${u.rol.padEnd(14)} usuario: ${u.usuario.padEnd(8)} contraseña: ${clave}`);
  }
  console.log('\nCámbialas desde el módulo Usuarios después de entrar.');
}

principal()
  .catch(error => {
    console.error('[error]', error.message);
    process.exitCode = 1;
  })
  .finally(() => db.cerrar());
