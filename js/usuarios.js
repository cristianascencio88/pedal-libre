// Módulo 4: usuarios del sistema y mecánicos del taller (solo administrador).
// Crear usuarios, cambiar rol, activar o desactivar y restablecer contraseñas.
// Agregar mecánicos, retirarlos y enlazar cada usuario con el mecánico que es.
// Toda contraseña que pone el administrador es temporal: la persona la cambia al entrar.

const Usuarios = (() => {
  const $ = id => document.getElementById(id);
  let usuarios = [];
  let mecanicos = [];

  const NOMBRE_ROL = { tecnico: 'Técnico', administrador: 'Administrador' };

  function iniciar() {
    $('form-usuario').addEventListener('submit', crear);
    $('form-mecanicos').addEventListener('submit', e => {
      e.preventDefault();
      const id = Number($('m-tecnico').value);
      if (!id) return avisar('Elige un técnico.', 'error');
      restablecer(id);
    });
    $('u-lista').addEventListener('click', accion);
    $('u-lista').addEventListener('change', e => {
      const lista = e.target.closest('[data-rol]');
      if (lista) actualizar(Number(lista.dataset.rol), { rol: lista.value }, 'Rol actualizado.');
      const enlace = e.target.closest('[data-mecanico]');
      if (enlace) enlazar(Number(enlace.dataset.mecanico), enlace.value ? Number(enlace.value) : null);
    });
    $('m-lista').addEventListener('click', alternarMecanico);
    $('form-mecanico').addEventListener('submit', crearMecanico);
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
    try {
      [usuarios, mecanicos] = await Promise.all([Api.listarUsuarios(), Api.listarMecanicos()]);
      pintar();
      llenarTecnicos();
      pintarMecanicos();
      llenarMecanicoNuevo();
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  function pintar() {
    if (!usuarios.length) {
      $('u-lista').innerHTML = '<tr class="vacio"><td colspan="8">No hay usuarios.</td></tr>';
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
        <td><select class="mini" data-mecanico="${u.id_usuario}" aria-label="Mecánico de ${esc(u.usuario)}">${opcionesMecanico(u)}</select></td>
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

  // Mecánicos que puede ser este usuario: los activos, más el que ya tenga.
  // Los enlazados a otro usuario aparecen bloqueados.
  function opcionesMecanico(u) {
    return '<option value="">— No repara —</option>' + mecanicos
      .filter(m => m.activo || m.id_mecanico === u.id_mecanico)
      .map(m => {
        const deOtro = m.usuario && m.id_mecanico !== u.id_mecanico;
        return `<option value="${m.id_mecanico}" ${m.id_mecanico === u.id_mecanico ? 'selected' : ''} ${deOtro ? 'disabled' : ''}>
          ${esc(nombreCompleto(m))}${deOtro ? ` (es ${esc(m.usuario)})` : ''}</option>`;
      }).join('');
  }

  // Para el formulario de usuario nuevo: mecánicos activos sin usuario
  function llenarMecanicoNuevo() {
    const lista = $('u-mecanico');
    const valor = lista.value;
    lista.innerHTML = '<option value="">— No repara —</option>' + mecanicos
      .filter(m => m.activo && !m.usuario)
      .map(m => `<option value="${m.id_mecanico}">${esc(nombreCompleto(m))}</option>`).join('');
    lista.value = valor;
    if (lista.value !== valor) lista.value = '';
  }

  function pintarMecanicos() {
    $('m-lista').innerHTML = mecanicos.length ? mecanicos.map(m => `
      <tr class="${m.activo ? '' : 'inactivo'}">
        <td><strong>${esc(nombreCompleto(m))}</strong></td>
        <td>${m.usuario ? esc(m.usuario) : '<span class="suave">Sin usuario</span>'}</td>
        <td class="num">${m.ordenes}</td>
        <td>${m.activo ? '<span class="insignia entregada">Activo</span>' : '<span class="insignia">Retirado</span>'}</td>
        <td class="num"><button type="button" class="btn enlace" data-mec-activo="${m.id_mecanico}">${m.activo ? 'Retirar' : 'Reactivar'}</button></td>
      </tr>`).join('')
      : '<tr class="vacio"><td colspan="5">Todavía no hay mecánicos.</td></tr>';
  }

  async function enlazar(idUsuario, idMecanico) {
    try {
      await Api.actualizarUsuario(idUsuario, { id_mecanico: idMecanico });
      if (idUsuario === sesion.id_usuario) sesion.id_mecanico = idMecanico;
      avisar(idMecanico ? 'Mecánico enlazado.' : 'Enlace quitado.');
    } catch (error) {
      avisar(error.message, 'error');
    }
    mostrar();
  }

  // Retirar o reactivar. Se recargan los datos para que el registro
  // deje de ofrecer al mecánico retirado.
  async function alternarMecanico(e) {
    const boton = e.target.closest('[data-mec-activo]');
    if (!boton) return;
    const m = mecanicos.find(x => x.id_mecanico === Number(boton.dataset.mecActivo));
    const activar = !m.activo;
    if (!activar && !confirm(`¿Retirar a ${nombreCompleto(m)}? Ya no se le podrán asignar órdenes nuevas.`)) return;
    try {
      await Api.actualizarMecanico(m.id_mecanico, { activo: activar });
      await recargarDatos();
      avisar(activar ? 'Mecánico reactivado.' : 'Mecánico retirado.');
    } catch (error) {
      avisar(error.message, 'error');
    }
    mostrar();
  }

  async function crearMecanico(e) {
    e.preventDefault();
    const caja = $('mn-errores');
    caja.hidden = true;
    const boton = $('mn-crear');
    boton.disabled = true;
    try {
      const nuevo = await Api.crearMecanico({ nombre: $('mn-nombre').value.trim(), apellido: $('mn-apellido').value.trim() });
      $('form-mecanico').reset();
      await recargarDatos();
      avisar(`${nombreCompleto(nuevo)} agregado.`);
      mostrar();
    } catch (error) {
      caja.innerHTML = `<ul>${(error.errores || [error.message]).map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      caja.hidden = false;
    } finally {
      boton.disabled = false;
    }
  }

  // Lista de técnicos para la tarjeta de contraseñas
  function llenarTecnicos() {
    const tecnicos = usuarios.filter(u => u.rol === 'tecnico');
    const lista = $('m-tecnico');
    const valor = lista.value;
    lista.innerHTML = tecnicos.length
      ? '<option value="">Elige un técnico…</option>' + tecnicos.map(u =>
          `<option value="${u.id_usuario}">${esc(u.nombre)} · ${esc(u.usuario)}${u.activo ? '' : ' (inactivo)'}</option>`).join('')
      : '<option value="">No hay técnicos todavía</option>';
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
      clave: $('u-clave').value,
      id_mecanico: $('u-mecanico').value ? Number($('u-mecanico').value) : null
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

  return { iniciar, mostrar };
})();
