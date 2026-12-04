// Servidor web local de Pedal Libre: API + front en http://localhost:3000
const config = require('./src/config');
const db = require('./src/db');
const app = require('./src/app');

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
