// =====================================================================
// CAPA API: el único archivo que "habla" con el servidor.
// El front y la API están en el mismo servidor (http://localhost:3000),
// así que las rutas son relativas y la cookie de sesión viaja sola.
// =====================================================================

const URL_API = '/api';

const Api = (() => {
  // Hace la petición y convierte los errores de la API en excepciones.
  // Si la sesión venció (401), manda a la pantalla de login.
  async function pedir(metodo, ruta, cuerpo) {
    const opciones = { method: metodo, credentials: 'same-origin', headers: {} };
    if (cuerpo !== undefined) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }

    let respuesta;
    try {
      respuesta = await fetch(URL_API + ruta, opciones);
    } catch {
      const error = new Error('No se pudo conectar con la API. Revisa que el servidor esté encendido.');
      error.errores = [error.message];
      throw error;
    }

    if (respuesta.status === 204) return null;
    const datos = await respuesta.json().catch(() => ({}));

    if (!respuesta.ok) {
      const errores = datos.errores || [`Error ${respuesta.status} del servidor.`];
      if (respuesta.status === 401 && !location.pathname.endsWith('login.html')) {
        location.href = 'login.html';
      }
      const error = new Error(errores.join(' '));
      error.errores = errores;
      error.estado = respuesta.status;
      throw error;
    }
    return datos;
  }

  return {
    // ----- Sesión -----
    // POST /api/auth/login
    login: (usuario, clave) => pedir('POST', '/auth/login', { usuario, clave }),
    // POST /api/auth/logout
    logout: () => pedir('POST', '/auth/logout'),
    // GET /api/auth/yo  → { usuario, nombre, rol, modulos }
    yo: () => pedir('GET', '/auth/yo'),

    // ----- Taller -----
    // GET /api/datos (el técnico recibe solo catálogos y órdenes abiertas)
    obtenerTodo: () => pedir('GET', '/datos'),

    // POST /api/ordenes → { id_orden, total }
    // El front NO envía precios: el servidor copia el precio de hoy a precio_cobrado.
    crearOrden: solicitud => pedir('POST', '/ordenes', solicitud),

    // PATCH /api/ordenes/:id/aprobar  (la fecha la pone el servidor)
    aprobarOrden: idOrden => pedir('PATCH', `/ordenes/${idOrden}/aprobar`),

    // PATCH /api/ordenes/:id/entregar
    entregarOrden: idOrden => pedir('PATCH', `/ordenes/${idOrden}/entregar`),

    // ----- Usuarios (solo administrador) -----
    listarUsuarios: () => pedir('GET', '/usuarios'),
    crearUsuario: datos => pedir('POST', '/usuarios', datos),
    actualizarUsuario: (id, cambios) => pedir('PATCH', `/usuarios/${id}`, cambios)
  };
})();
