// Módulo: ítems de servicio (solo administrador).
// Repuestos y mano de obra: agregar, editar, eliminar (si no están en órdenes)
// y cargar muchos a la vez desde un archivo CSV.

const Items = (() => {
  const $ = id => document.getElementById(id);
  let items = [];
  let editando = null; // id_item que se está editando

  const PLANTILLA =
    'nombre;referencia;descripcion;tipo;precio_unitario;cantidad_stock\r\n' +
    'Neumático rin 29;R-01;Neumático rin 29;Repuestos;18000;10\r\n' +
    'Pastillas de freno;R-02;Par de pastillas;Repuestos;12000;6\r\n' +
    'Mano de obra general;MO-01;Revisión y montaje;Mano de Obra;25000;\r\n' +
    'Lavado;MO-03;Lavado y lubricado;Mano de Obra;35000;\r\n';

  function iniciar() {
    $('form-item').addEventListener('submit', guardar);
    $('it-cancelar').addEventListener('click', limpiar);
    $('it-tipo').addEventListener('change', ajustarStock);
    $('it-buscar').addEventListener('input', pintar);
    $('it-lista').addEventListener('click', e => {
      const editar = e.target.closest('[data-editar]');
      const eliminar = e.target.closest('[data-eliminar]');
      if (editar) empezarEdicion(Number(editar.dataset.editar));
      if (eliminar) borrar(Number(eliminar.dataset.eliminar));
    });
    $('form-csv').addEventListener('submit', subirCsv);
    $('csv-plantilla').addEventListener('click', descargarPlantilla);
    ajustarStock();
  }

  async function mostrar() {
    try {
      items = await Api.listarItems();
      pintar();
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  // ---------- Lista ----------
  function pintar() {
    const texto = $('it-buscar').value.trim().toLowerCase();
    const visibles = items.filter(i =>
      !texto || `${i.nombre} ${i.referencia || ''}`.toLowerCase().includes(texto));

    if (!visibles.length) {
      $('it-lista').innerHTML = `<tr class="vacio"><td colspan="6">${items.length
        ? 'Ningún ítem coincide con la búsqueda.'
        : 'Todavía no hay ítems. Agrégalos uno a uno o carga un CSV.'}</td></tr>`;
      return;
    }
    $('it-lista').innerHTML = visibles.map(i => `
      <tr class="${i.id_item === editando ? 'editando' : ''}">
        <td>${esc(i.nombre)}<span class="ref">${i.referencia ? `Ref. ${esc(i.referencia)}` : 'Sin referencia'}</span></td>
        <td>${esc(i.tipo)}</td>
        <td class="num">${dinero(i.precio_unitario)}</td>
        <td class="num">${i.tipo === 'Repuestos'
          ? `<span class="stock ${i.cantidad_stock === 0 ? 'agotado' : ''}">${i.cantidad_stock === 0 ? 'Agotado' : i.cantidad_stock}</span>`
          : '<span class="suave">—</span>'}</td>
        <td class="num">${i.ordenes}</td>
        <td class="num">
          <button type="button" class="btn enlace" data-editar="${i.id_item}">Editar</button>
          ${i.ordenes === 0
            ? `<button type="button" class="btn enlace peligro" data-eliminar="${i.id_item}">Eliminar</button>`
            : ''}
        </td>
      </tr>`).join('');
  }

  // ---------- Formulario ----------
  // La mano de obra no lleva stock (en la base queda NULL)
  function ajustarStock() {
    const esRepuesto = $('it-tipo').value === 'Repuestos';
    $('it-stock-campo').hidden = !esRepuesto;
  }

  function empezarEdicion(id) {
    const i = items.find(x => x.id_item === id);
    if (!i) return;
    editando = id;
    $('it-nombre').value = i.nombre;
    $('it-referencia').value = i.referencia || '';
    $('it-descripcion').value = i.descripcion || '';
    $('it-tipo').value = i.tipo;
    $('it-tipo').disabled = i.ordenes > 0; // el tipo no cambia si ya se usó en órdenes
    $('it-precio').value = i.precio_unitario;
    $('it-stock').value = i.cantidad_stock ?? 0;
    $('it-titulo').textContent = `Editar ${i.nombre}`;
    $('it-guardar').textContent = 'Guardar cambios';
    $('it-cancelar').hidden = false;
    $('it-errores').hidden = true;
    ajustarStock();
    $('form-item').scrollIntoView({ behavior: 'smooth', block: 'center' });
    pintar();
  }

  function limpiar() {
    editando = null;
    $('form-item').reset();
    $('it-tipo').disabled = false;
    $('it-titulo').textContent = 'Nuevo ítem';
    $('it-guardar').textContent = 'Agregar ítem';
    $('it-cancelar').hidden = true;
    $('it-errores').hidden = true;
    ajustarStock();
    pintar();
  }

  function mostrarErrores(caja, error) {
    caja.innerHTML = `<ul>${(error.errores || [error.message]).map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
    caja.hidden = false;
  }

  async function guardar(e) {
    e.preventDefault();
    const tipo = $('it-tipo').value;
    const datos = {
      nombre: $('it-nombre').value.trim(),
      referencia: $('it-referencia').value.trim(),
      descripcion: $('it-descripcion').value.trim(),
      tipo,
      precio_unitario: $('it-precio').value === '' ? '' : Number($('it-precio').value),
      cantidad_stock: tipo === 'Repuestos' ? ($('it-stock').value === '' ? '' : Number($('it-stock').value)) : null
    };
    $('it-errores').hidden = true;

    const boton = $('it-guardar');
    boton.disabled = true;
    try {
      if (editando) await Api.actualizarItem(editando, datos);
      else await Api.crearItem(datos);
      avisar(editando ? 'Ítem actualizado.' : `${datos.nombre} agregado.`);
      limpiar();
      await Promise.all([mostrar(), recargarDatos()]); // el registro usa este catálogo
    } catch (error) {
      mostrarErrores($('it-errores'), error);
    } finally {
      boton.disabled = false;
    }
  }

  async function borrar(id) {
    const i = items.find(x => x.id_item === id);
    if (!i || !confirm(`¿Eliminar ${i.nombre} del catálogo?`)) return;
    try {
      await Api.eliminarItem(id);
      avisar('Ítem eliminado.');
      if (editando === id) limpiar();
      await Promise.all([mostrar(), recargarDatos()]);
    } catch (error) {
      avisar(error.message, 'error');
    }
  }

  // ---------- CSV ----------
  // Lee el archivo como UTF-8; si no lo es (Excel "CSV" a secas guarda en ANSI),
  // lo lee como Windows-1252 para no dañar las tildes.
  async function leerArchivo(archivo) {
    const bytes = await archivo.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  async function subirCsv(e) {
    e.preventDefault();
    const errores = $('csv-errores');
    const resultado = $('csv-resultado');
    errores.hidden = true;
    resultado.hidden = true;

    const archivo = $('csv-archivo').files[0];
    if (!archivo) return mostrarErrores(errores, { message: 'Elige un archivo .csv.' });
    if (!/\.csv$/i.test(archivo.name)) return mostrarErrores(errores, { message: 'El archivo debe tener extensión .csv.' });
    if (archivo.size > 900 * 1024) return mostrarErrores(errores, { message: 'El archivo es demasiado grande (máximo 900 KB).' });

    const boton = $('csv-subir');
    boton.disabled = true;
    boton.textContent = 'Cargando…';
    try {
      const respuesta = await Api.importarItems(await leerArchivo(archivo));
      resultado.textContent = `Se cargaron ${respuesta.importados} ítem(s) desde ${archivo.name}.`;
      resultado.hidden = false;
      $('form-csv').reset();
      await Promise.all([mostrar(), recargarDatos()]);
    } catch (error) {
      mostrarErrores(errores, error);
    } finally {
      boton.disabled = false;
      boton.textContent = 'Cargar ítems';
    }
  }

  // Plantilla con BOM para que Excel la abra con las tildes bien
  function descargarPlantilla() {
    const blob = new Blob(['﻿' + PLANTILLA], { type: 'text/csv;charset=utf-8' });
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(blob);
    enlace.download = 'plantilla-items-pedal-libre.csv';
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
  }

  return { iniciar, mostrar };
})();
