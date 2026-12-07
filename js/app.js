// Arranque de la aplicación y navegación entre módulos.
// La dirección dice qué módulo ver: #registro, #facturas/9105, #reportes, #usuarios
// Solo se puede entrar a los módulos que la API permite al rol del usuario
// (la API también lo verifica: ocultar el menú no es la única protección).

const MODULOS = {
  registro: () => Registro,
  facturas: () => Facturas,
  reportes: () => Reportes,
  mecanicos: () => Mecanicos,
  items: () => Items,
  usuarios: () => Usuarios
};

function navegar() {
  const [nombre, parametro] = location.hash.replace('#', '').split('/');
  const permitidos = sesion.modulos;
  const vista = permitidos.includes(nombre) ? nombre : permitidos[0];
  if (nombre && nombre !== vista) history.replaceState(null, '', `#${vista}`);

  document.querySelectorAll('.vista').forEach(seccion => {
    seccion.hidden = seccion.id !== vista;
  });
  document.querySelectorAll('.nav a').forEach(enlace => {
    if (enlace.dataset.vista === vista) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  });

  MODULOS[vista]().mostrar(parametro);
}

function pintarSesion() {
  document.querySelectorAll('.nav a').forEach(enlace => {
    enlace.hidden = !puede(enlace.dataset.vista);
  });
  // Con un solo módulo el menú sobra
  document.querySelector('.nav').hidden = sesion.modulos.length < 2;
  document.querySelector('.logo').href = `#${sesion.modulos[0]}`;

  document.getElementById('sesion-nombre').textContent = sesion.nombre;
  document.getElementById('sesion-rol').textContent =
    sesion.rol === 'administrador' ? 'Administrador' : 'Mecánico';
  document.getElementById('sesion').hidden = false;

  // Los módulos a los que no tiene acceso se quitan de la página
  Object.keys(MODULOS).filter(m => !puede(m)).forEach(m => document.getElementById(m)?.remove());
}

async function arrancar() {
  try {
    sesion = await Api.yo();
  } catch (error) {
    if (error.estado === 401) return; // Api ya redirige a login.html
    return mostrarFalla(error);
  }

  // Con contraseña temporal no se entra a ningún módulo
  if (sesion.debe_cambiar_clave) {
    location.replace('cambiar-clave.html');
    return;
  }

  pintarSesion();

  try {
    [taller] = await Promise.all([Api.obtenerTaller(), recargarDatos()]);
  } catch (error) {
    return mostrarFalla(error);
  }

  sesion.modulos.forEach(m => MODULOS[m]().iniciar());

  document.getElementById('btn-salir').addEventListener('click', async () => {
    try { await Api.logout(); } finally { location.href = 'login.html'; }
  });

  window.addEventListener('hashchange', navegar);
  navegar();
}

function mostrarFalla(error) {
  const alerta = document.createElement('div');
  alerta.className = 'alerta error';
  alerta.innerHTML = '<strong>No se pudo conectar con la API.</strong> ';
  alerta.append(error.message || 'Revisa que el servidor esté encendido y recarga la página.');
  document.querySelector('main').replaceChildren(alerta);
}

arrancar();
