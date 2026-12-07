// Módulo 4: usuarios del sistema (solo administrador).
// Crear usuarios, cambiar rol, activar o desactivar y restablecer contraseñas.
// Toda contraseña que pone el administrador es temporal: la persona la cambia al entrar.

const Usuarios = (() => {
  const $ = id => document.getElementById(id);
  let usuarios = [];

  const NOMBRE_ROL = { tecnico: 'Mecánico', administrador: 'Administrador' };

  function iniciar() {
    $('form-usuario').addEventListener('submit', crear);
    $('form-taller').addEventListener('submit', guardarTaller);
    $('form-mecanicos').addEventListener('submit', e => {
      e.preventDefault();
      const id = Number($('m-tecnico').value);
      if (!id) return avisar('Elige un mecánico.', 'error');
      restablecer(id);
    });
    $('u-lista').addEventListener('click', accion);
    $('u-lista').addEventListener('change', e => {
      const lista = e.target.closest('[data-rol]');
      if (lista) actualizar(Number(lista.dataset.rol), { rol: lista.value }, 'Rol actualizado.');
    });
    $('u-temporal-cerrar').addEventListener('click', ocultarTemporal);
    $('u-temporal-copiar').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('u-temporal-clave').textContent);
        avisar('Contraseña copiada.');
      } catch {
        avisar('No se pudo copiar: selecciónala y cópiala a mano.', 'error');
      }
    });
  }

  async function mostrar() {
    pintarTaller();
    try {
      usuarios = await Api.listarUsuarios();
      pintar();
      llenarTecnicos();
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  function pintar() {
    if (!usuarios.length) {
      $('u-lista').innerHTML = '<tr class="vacio"><td colspan="7">No hay usuarios.</td></tr>';
      return;
    }
    $('u-lista').innerHTML = usuarios.map(u => {
      const yo = u.id_usuario === sesion.id_usuario;
      const opciones = Object.entries(NOMBRE_ROL).map(([valor, texto]) =>
        `<option value="${valor}" ${u.rol === valor ? 'selected' : ''}>${texto}</option>`).join('');
      return `<tr class="${u.activo ? '' : 'inactivo'}">
        <td><strong>${esc(u.usuario)}</strong>${yo ? ' <span class="suave">(tú)</span>' : ''}</td>
        <td>${esc(u.nombre)}</td>
        <td><select class="mini" data-rol="${u.id_usuario}" ${yo ? 'disabled' : ''} aria-label="Rol de ${esc(u.usuario)}">${opciones}</select></td>
        <td>${u.debe_cambiar_clave ? '<span class="insignia diagnostico">Temporal</span>' : '<span class="suave">Propia</span>'}</td>
        <td class="suave">${u.ultimo_acceso ? esc(u.ultimo_acceso) : 'Nunca'}</td>
        <td>${u.activo ? '<span class="insignia entregada">Activo</span>' : '<span class="insignia">Inactivo</span>'}</td>
        <td class="num">
          ${yo
            ? '<a class="btn enlace" href="cambiar-clave.html">Cambiar mi contraseña</a>'
            : `<button type="button" class="btn enlace" data-restablecer="${u.id_usuario}">Restablecer contraseña</button>
               <button type="button" class="btn enlace" data-activo="${u.id_usuario}">${u.activo ? 'Desactivar' : 'Activar'}</button>`}
        </td>
      </tr>`;
    }).join('');
  }

  // Lista de usuarios mecánicos para la tarjeta de contraseñas
  function llenarTecnicos() {
    const tecnicos = usuarios.filter(u => u.rol === 'tecnico');
    const lista = $('m-tecnico');
    const valor = lista.value;
    lista.innerHTML = tecnicos.length
      ? '<option value="">Elige un mecánico…</option>' + tecnicos.map(u =>
          `<option value="${u.id_usuario}">${esc(u.nombre)} · ${esc(u.usuario)}${u.activo ? '' : ' (inactivo)'}</option>`).join('')
      : '<option value="">No hay mecánicos todavía</option>';
    lista.value = valor;
    if (lista.value !== valor) lista.value = '';
    $('m-restablecer').disabled = !tecnicos.length;
  }

  function accion(e) {
    const botonRestablecer = e.target.closest('[data-restablecer]');
    const botonActivo = e.target.closest('[data-activo]');

    if (botonRestablecer) restablecer(Number(botonRestablecer.dataset.restablecer));

    if (botonActivo) {
      const u = usuarios.find(x => x.id_usuario === Number(botonActivo.dataset.activo));
      const activar = !u.activo;
      if (!activar && !confirm(`¿Desactivar a ${u.usuario}? Ya no podrá entrar.`)) return;
      actualizar(u.id_usuario, { activo: activar }, activar ? 'Usuario activado.' : 'Usuario desactivado.');
    }
  }

  // El servidor genera la contraseña temporal; aquí solo se muestra una vez
  async function restablecer(id) {
    const u = usuarios.find(x => x.id_usuario === id);
    if (!u) return;
    if (!confirm(`¿Generar una contraseña temporal para ${u.usuario}? La actual dejará de funcionar.`)) return;
    try {
      const respuesta = await Api.restablecerClave(id);
      $('u-temporal-usuario').textContent = respuesta.usuario;
      $('u-temporal-clave').textContent = respuesta.clave_temporal;
      $('u-temporal').hidden = false;
      $('u-temporal').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('m-tecnico').value = '';
    } catch (error) {
      avisar(error.message, 'error');
    }
    mostrar();
  }

  function ocultarTemporal() {
    $('u-temporal').hidden = true;
    $('u-temporal-clave').textContent = '';
  }

  async function actualizar(id, cambios, mensaje) {
    try {
      await Api.actualizarUsuario(id, cambios);
      avisar(mensaje);
    } catch (error) {
      avisar(error.message, 'error');
    }
    mostrar();
  }

  async function crear(e) {
    e.preventDefault();
    const caja = $('u-errores');
    caja.hidden = true;

    const datos = {
      usuario: $('u-usuario').value.trim().toLowerCase(),
      nombre: $('u-nombre').value.trim(),
      rol: $('u-rol').value,
      clave: $('u-clave').value
    };

    const boton = $('u-crear');
    boton.disabled = true;
    try {
      await Api.crearUsuario(datos);
      $('form-usuario').reset();
      avisar(`Usuario ${datos.usuario} creado. Deberá cambiar la contraseña al entrar.`);
      mostrar();
    } catch (error) {
      caja.innerHTML = `<ul>${(error.errores || [error.message]).map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      caja.hidden = false;
    } finally {
      boton.disabled = false;
    }
  }

  // ----- Datos del taller (nombre y ciudad; el id solo se muestra) -----
  function pintarTaller() {
    if (!taller) return;
    $('t-nombre').value = taller.nombre;
    $('t-ciudad').value = taller.ciudad || '';
    $('t-id').value = taller.id_taller;
  }

  async function guardarTaller(e) {
    e.preventDefault();
    const caja = $('t-errores');
    caja.hidden = true;
    const boton = $('t-guardar');
    boton.disabled = true;
    try {
      // Va a la variable global: la factura usa el nombre nuevo sin recargar
      taller = await Api.actualizarTaller({ nombre: $('t-nombre').value, ciudad: $('t-ciudad').value });
      pintarTaller();
      avisar('Datos del taller guardados.');
    } catch (error) {
      caja.innerHTML = `<ul>${(error.errores || [error.message]).map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      caja.hidden = false;
    } finally {
      boton.disabled = false;
    }
  }

  return { iniciar, mostrar };
})();
