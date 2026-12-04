// Módulo 4: usuarios del sistema (solo administrador).
// Crear usuarios, cambiar rol, activar o desactivar y poner contraseña nueva.

const Usuarios = (() => {
  const $ = id => document.getElementById(id);
  let usuarios = [];

  const NOMBRE_ROL = { tecnico: 'Técnico', administrador: 'Administrador' };

  function iniciar() {
    $('form-usuario').addEventListener('submit', crear);
    $('u-lista').addEventListener('click', accion);
    $('u-lista').addEventListener('change', e => {
      const lista = e.target.closest('[data-rol]');
      if (lista) actualizar(Number(lista.dataset.rol), { rol: lista.value }, 'Rol actualizado.');
    });
  }

  async function mostrar() {
    try {
      usuarios = await Api.listarUsuarios();
      pintar();
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  function pintar() {
    if (!usuarios.length) {
      $('u-lista').innerHTML = '<tr class="vacio"><td colspan="6">No hay usuarios.</td></tr>';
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
        <td class="suave">${u.ultimo_acceso ? esc(u.ultimo_acceso) : 'Nunca'}</td>
        <td>${u.activo ? '<span class="insignia entregada">Activo</span>' : '<span class="insignia">Inactivo</span>'}</td>
        <td class="num">
          <button type="button" class="btn enlace" data-clave="${u.id_usuario}">Contraseña</button>
          ${yo ? '' : `<button type="button" class="btn enlace" data-activo="${u.id_usuario}">${u.activo ? 'Desactivar' : 'Activar'}</button>`}
        </td>
      </tr>`;
    }).join('');
  }

  async function accion(e) {
    const botonClave = e.target.closest('[data-clave]');
    const botonActivo = e.target.closest('[data-activo]');

    if (botonClave) {
      const u = usuarios.find(x => x.id_usuario === Number(botonClave.dataset.clave));
      const clave = prompt(`Nueva contraseña para ${u.usuario} (mínimo 8 caracteres):`);
      if (clave === null) return;
      actualizar(u.id_usuario, { clave }, 'Contraseña cambiada.');
    }

    if (botonActivo) {
      const u = usuarios.find(x => x.id_usuario === Number(botonActivo.dataset.activo));
      const activar = !u.activo;
      if (!activar && !confirm(`¿Desactivar a ${u.usuario}? Ya no podrá entrar.`)) return;
      actualizar(u.id_usuario, { activo: activar }, activar ? 'Usuario activado.' : 'Usuario desactivado.');
    }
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
      avisar(`Usuario ${datos.usuario} creado.`);
      mostrar();
    } catch (error) {
      caja.innerHTML = `<ul>${(error.errores || [error.message]).map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      caja.hidden = false;
    } finally {
      boton.disabled = false;
    }
  }

  return { iniciar, mostrar };
})();
