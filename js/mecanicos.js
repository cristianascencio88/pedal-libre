// Módulo: mecánicos del taller (solo administrador).
// Agregar, editar y eliminar (solo si no tienen órdenes).

const Mecanicos = (() => {
  const $ = id => document.getElementById(id);
  let mecanicos = [];
  let editando = null; // id_mecanico que se está editando

  function iniciar() {
    $('form-mecanico').addEventListener('submit', guardar);
    $('mec-cancelar').addEventListener('click', limpiar);
    $('mec-lista').addEventListener('click', e => {
      const editar = e.target.closest('[data-editar]');
      const eliminar = e.target.closest('[data-eliminar]');
      if (editar) empezarEdicion(Number(editar.dataset.editar));
      if (eliminar) borrar(Number(eliminar.dataset.eliminar));
    });
  }

  async function mostrar() {
    try {
      mecanicos = await Api.listarMecanicos();
      pintar();
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  function pintar() {
    if (!mecanicos.length) {
      $('mec-lista').innerHTML = '<tr class="vacio"><td colspan="4">Todavía no hay mecánicos. Agrega el primero.</td></tr>';
      return;
    }
    $('mec-lista').innerHTML = mecanicos.map(m => `
      <tr class="${m.id_mecanico === editando ? 'editando' : ''}">
        <td>${esc(m.nombre)}</td>
        <td>${esc(m.apellido)}</td>
        <td class="num">${m.ordenes}</td>
        <td class="num">
          <button type="button" class="btn enlace" data-editar="${m.id_mecanico}">Editar</button>
          ${m.ordenes === 0
            ? `<button type="button" class="btn enlace peligro" data-eliminar="${m.id_mecanico}">Eliminar</button>`
            : ''}
        </td>
      </tr>`).join('');
  }

  function empezarEdicion(id) {
    const m = mecanicos.find(x => x.id_mecanico === id);
    if (!m) return;
    editando = id;
    $('mec-nombre').value = m.nombre;
    $('mec-apellido').value = m.apellido;
    $('mec-titulo').textContent = `Editar a ${m.nombre} ${m.apellido}`;
    $('mec-guardar').textContent = 'Guardar cambios';
    $('mec-cancelar').hidden = false;
    $('mec-errores').hidden = true;
    $('mec-nombre').focus();
    pintar();
  }

  function limpiar() {
    editando = null;
    $('form-mecanico').reset();
    $('mec-titulo').textContent = 'Nuevo mecánico';
    $('mec-guardar').textContent = 'Agregar mecánico';
    $('mec-cancelar').hidden = true;
    $('mec-errores').hidden = true;
    pintar();
  }

  async function guardar(e) {
    e.preventDefault();
    const datos = { nombre: $('mec-nombre').value.trim(), apellido: $('mec-apellido').value.trim() };
    const caja = $('mec-errores');
    caja.hidden = true;

    const boton = $('mec-guardar');
    boton.disabled = true;
    try {
      if (editando) await Api.actualizarMecanico(editando, datos);
      else await Api.crearMecanico(datos);
      avisar(editando ? 'Mecánico actualizado.' : `${datos.nombre} ${datos.apellido} agregado.`);
      limpiar();
      await Promise.all([mostrar(), recargarDatos()]); // la lista del registro también cambia
    } catch (error) {
      caja.innerHTML = `<ul>${(error.errores || [error.message]).map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      caja.hidden = false;
    } finally {
      boton.disabled = false;
    }
  }

  async function borrar(id) {
    const m = mecanicos.find(x => x.id_mecanico === id);
    if (!m || !confirm(`¿Eliminar a ${m.nombre} ${m.apellido}?`)) return;
    try {
      await Api.eliminarMecanico(id);
      avisar('Mecánico eliminado.');
      if (editando === id) limpiar();
      await Promise.all([mostrar(), recargarDatos()]);
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  return { iniciar, mostrar };
})();
