// npm run setup  (y el contenedor, cada vez que arranca)
// Prepara la base y, si es una instalación nueva, crea el usuario "admin"
// con una contraseña temporal aleatoria que debe cambiar en su primer login.
//
// La línea "[admin-temporal] usuario=admin clave=..." la lee scripts/deploy.sh
// para mostrar la contraseña al final del despliegue. No cambies su formato.
const db = require('../src/db');
const { prepararBase } = require('../src/preparar');

prepararBase()
  .then(({ claveAdmin }) => {
    if (!claveAdmin) {
      console.log('[ok] Ya existe un administrador: no se crea ni se cambia ninguna contraseña.');
      return;
    }
    console.log('');
    console.log('[admin] Instalación nueva: se creó el usuario "admin".');
    console.log(`[admin-temporal] usuario=admin clave=${claveAdmin}`);
    console.log('[admin] Es una contraseña TEMPORAL: el sistema pedirá cambiarla en el primer login.');
    console.log('');
  })
  .catch(error => {
    console.error('[error]', error.message);
    process.exitCode = 1;
  })
  .finally(() => db.cerrar());
