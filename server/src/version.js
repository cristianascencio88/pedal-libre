// Versión de la app que está corriendo, para mostrarla en la esquina de la UI.
//   numero: viene de server/package.json (se sube con "npm.cmd version ...", ver CHANGELOG.md)
//   commit: los 7 primeros caracteres del commit de git con que se construyó.
//           En Docker no hay git: lo entrega la variable VERSION_COMMIT (Dockerfile / pipeline).
// Se calcula una sola vez al arrancar: si el servidor no se reinicia, sigue mostrando
// la versión vieja (así se nota cuando falta reiniciar).
const path = require('path');
const { execFileSync } = require('child_process');
const { version } = require('../package.json');

function leerCommit() {
  const variable = String(process.env.VERSION_COMMIT ?? '').trim();
  if (variable) return variable.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: path.join(__dirname, '..'),
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000
    }).toString().trim() || null;
  } catch {
    return null; // sin git ni variable: se muestra solo el número
  }
}

module.exports = Object.freeze({ numero: version, commit: leerCommit() });
