// Pantalla de inicio de sesión.
(() => {
  const $ = id => document.getElementById(id);

  // Si ya hay sesión abierta, entra directo
  Api.yo()
    .then(s => location.replace(s.debe_cambiar_clave ? 'cambiar-clave.html' : './'))
    .catch(() => {});

  $('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const usuario = $('l-usuario').value.trim();
    const clave = $('l-clave').value;
    const caja = $('l-error');
    caja.hidden = true;

    if (!usuario || !clave) {
      caja.textContent = 'Escribe tu usuario y tu contraseña.';
      caja.hidden = false;
      return;
    }

    const boton = $('l-entrar');
    boton.disabled = true;
    boton.textContent = 'Entrando…';
    try {
      const sesion = await Api.login(usuario, clave);
      // Con contraseña temporal, primero hay que cambiarla
      location.replace(sesion.debe_cambiar_clave ? 'cambiar-clave.html' : './');
    } catch (error) {
      caja.textContent = error.message;
      caja.hidden = false;
      $('l-clave').value = '';
      $('l-clave').focus();
    } finally {
      boton.disabled = false;
      boton.textContent = 'Entrar';
    }
  });
})();
