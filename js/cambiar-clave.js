// Pantalla de cambio de contraseña.
// Obligatoria si la contraseña es temporal (admin de una instalación nueva,
// usuario recién creado o al que le restablecieron la clave); voluntaria si no.
(async () => {
  const $ = id => document.getElementById(id);

  let sesion;
  try {
    sesion = await Api.yo(); // sin sesión, Api manda a login.html
  } catch {
    return;
  }

  $('c-nombre').textContent = sesion.nombre;
  $('c-obligatorio').hidden = !sesion.debe_cambiar_clave;
  $('c-volver').hidden = sesion.debe_cambiar_clave; // con clave temporal no hay a dónde volver

  $('c-salir').addEventListener('click', async () => {
    try { await Api.logout(); } finally { location.href = 'login.html'; }
  });

  $('form-clave').addEventListener('submit', async e => {
    e.preventDefault();
    const caja = $('c-error');
    caja.hidden = true;

    const actual = $('c-actual').value;
    const nueva = $('c-nueva').value;
    const mostrar = mensaje => { caja.textContent = mensaje; caja.hidden = false; };

    if (!actual || !nueva) return mostrar('Completa todos los campos.');
    if (nueva !== $('c-repetir').value) return mostrar('Las dos contraseñas nuevas no coinciden.');
    if (nueva.length < 8 || !/[A-Za-z]/.test(nueva) || !/\d/.test(nueva)) {
      return mostrar('La contraseña nueva debe tener mínimo 8 caracteres, con letras y números.');
    }
    if (nueva === actual) return mostrar('La contraseña nueva debe ser distinta de la actual.');

    const boton = $('c-guardar');
    boton.disabled = true;
    boton.textContent = 'Guardando…';
    try {
      await Api.cambiarClave(actual, nueva);
      location.replace('./');
    } catch (error) {
      mostrar(error.message);
    } finally {
      boton.disabled = false;
      boton.textContent = 'Guardar contraseña';
    }
  });
})();
