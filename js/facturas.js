// Módulo 2: resumen de pedidos y facturas.
// Lista las órdenes y muestra su presupuesto o factura con el precio cobrado.

const Facturas = (() => {
  const $ = id => document.getElementById(id);
  let seleccion = null;  // id_orden que se está viendo
  let filtro = 'Todas';

  function iniciar() {
    $('f-buscar').addEventListener('input', pintarLista);
    $('f-filtros').addEventListener('click', e => {
      const boton = e.target.closest('[data-filtro]');
      if (!boton) return;
      filtro = boton.dataset.filtro;
      pintarFiltros();
      pintarLista();
    });
    $('f-lista').addEventListener('click', e => {
      const boton = e.target.closest('[data-orden]');
      if (boton) location.hash = `#facturas/${boton.dataset.orden}`;
    });
    $('f-detalle').addEventListener('click', e => {
      const boton = e.target.closest('[data-accion]');
      if (!boton) return;
      if (boton.dataset.accion === 'aprobar') cambiarEstado(boton, 'aprobar');
      if (boton.dataset.accion === 'entregar') cambiarEstado(boton, 'entregar');
      if (boton.dataset.accion === 'imprimir') window.print();
    });
  }

  function mostrar(parametro) {
    if (parametro) seleccion = Number(parametro);
    pintarFiltros();
    pintarLista();
    pintarDetalle();
  }

  // ---------- Lista ----------
  function pintarFiltros() {
    $('f-filtros').innerHTML = ['Todas', ...ESTADOS].map(f => {
      const cantidad = f === 'Todas' ? db.ordenes.length : db.ordenes.filter(o => o.estado === f).length;
      const activo = f === filtro;
      return `<button type="button" class="chip ${activo ? 'activo' : ''}" data-filtro="${f}" aria-pressed="${activo}">
        ${f} <span>${cantidad}</span></button>`;
    }).join('');
  }

  function pintarLista() {
    const texto = $('f-buscar').value.trim().toLowerCase();
    const ordenes = db.ordenes
      .filter(o => filtro === 'Todas' || o.estado === filtro)
      .filter(o => {
        if (!texto) return true;
        const cliente = clienteDeOrden(o);
        return `${o.id_orden} ${nombreCompleto(cliente)} ${o.id_bicicleta}`.toLowerCase().includes(texto);
      })
      .sort((a, b) => b.id_orden - a.id_orden);

    if (!ordenes.length) {
      $('f-lista').innerHTML = '<li class="vacio">No hay órdenes con ese filtro.</li>';
      return;
    }

    $('f-lista').innerHTML = ordenes.map(o => `
      <li>
        <button type="button" class="orden-item ${o.id_orden === seleccion ? 'activa' : ''}" data-orden="${o.id_orden}">
          <span class="orden-fila"><strong>N.º ${o.id_orden}</strong>${insignia(o.estado)}</span>
          <span class="orden-fila suave">
            <span>${esc(nombreCompleto(clienteDeOrden(o)))} · ${esc(o.id_bicicleta)}</span>
            <span class="num">${dinero(totalOrden(o.id_orden))}</span>
          </span>
        </button>
      </li>`).join('');
  }

  // ---------- Factura ----------
  function pintarDetalle() {
    const caja = $('f-detalle');
    const orden = buscar.orden(seleccion);
    if (!orden) {
      caja.innerHTML = `<div class="estado-vacio">
        <p><strong>${seleccion ? `La orden N.º ${esc(seleccion)} no existe.` : 'Elige una orden de la lista.'}</strong></p>
        <p>Verás su presupuesto o su factura con los precios cobrados.</p>
      </div>`;
      return;
    }

    const bici = buscar.bicicleta(orden.id_bicicleta) || { id_bicicleta: orden.id_bicicleta };
    const cliente = clienteDeOrden(orden);
    const mecanico = buscar.mecanico(orden.id_mecanico);
    const titulo = {
      'En diagnóstico': 'Presupuesto',
      'En reparación': 'Orden de servicio',
      'Entregada': 'Factura'
    }[orden.estado];

    // Si el precio de hoy es distinto al cobrado, se avisa: es el histórico
    const cambios = [];
    const filas = detallesDe(orden.id_orden).map(d => {
      const item = buscar.item(d.id_item);
      if (item && item.precio_unitario !== d.precio_cobrado) {
        cambios.push(`${item.nombre} se cobró a ${dinero(d.precio_cobrado)} y hoy vale ${dinero(item.precio_unitario)}`);
      }
      return `<tr>
        <td>${esc(item ? item.nombre : `Ítem ${d.id_item}`)}<span class="ref">Ref. ${esc(item ? item.referencia : '')}</span></td>
        <td>${esc(item ? item.tipo : '')}</td>
        <td class="num">${d.cantidad}</td>
        <td class="num">${dinero(d.precio_cobrado)}</td>
        <td class="num">${dinero(subtotal(d))}</td>
      </tr>`;
    }).join('');

    let acciones = '';
    if (orden.estado === 'En diagnóstico') {
      acciones = `<p class="ayuda">No se repara nada hasta que el cliente apruebe.</p>
        <button type="button" class="btn primario" data-accion="aprobar">El cliente aprobó</button>`;
    } else if (orden.estado === 'En reparación') {
      acciones = '<button type="button" class="btn primario" data-accion="entregar">Marcar como entregada</button>';
    }

    caja.innerHTML = `
      <div class="factura-cabecera">
        <div>
          <p class="factura-taller">Pedal Libre</p>
          <p class="suave">Taller de bicicletas</p>
        </div>
        <div class="derecha">
          <h2>${titulo}</h2>
          <p class="factura-numero">N.º ${orden.id_orden}</p>
          ${insignia(orden.estado)}
        </div>
      </div>

      <dl class="factura-datos">
        <div><dt>Cliente</dt><dd>${esc(nombreCompleto(cliente))}</dd></div>
        <div><dt>Celular</dt><dd>${esc(cliente ? cliente.celular : '—')}</dd></div>
        <div><dt>Correo</dt><dd>${esc(cliente && cliente.correo ? cliente.correo : '—')}</dd></div>
        <div><dt>Bicicleta</dt><dd>${esc([bici.marca, bici.modelo, bici.color].filter(Boolean).join(' · ') || '—')}
          <span class="ref">Serial ${esc(bici.id_bicicleta)}</span></dd></div>
        <div><dt>Mecánico</dt><dd>${esc(nombreCompleto(mecanico))}
          ${orden.registrada_por_nombre ? `<span class="ref">Registró: ${esc(orden.registrada_por_nombre)}</span>` : ''}</dd></div>
        <div><dt>Fechas</dt><dd>Ingreso: ${fechaCorta(orden.fecha_ingreso)}<br>
          Aprobación: ${fechaCorta(orden.fecha_aprobacion)}<br>
          Entrega: ${fechaCorta(orden.fecha_entrega)}</dd></div>
      </dl>

      <table class="tabla">
        <thead><tr><th>Ítem</th><th>Tipo</th><th class="num">Cant.</th><th class="num">Precio cobrado</th><th class="num">Subtotal</th></tr></thead>
        <tbody>${filas || '<tr class="vacio"><td colspan="5">Esta orden no tiene ítems.</td></tr>'}</tbody>
        <tfoot><tr><th colspan="4" class="num">Total</th><td class="num total">${dinero(totalOrden(orden.id_orden))}</td></tr></tfoot>
      </table>

      ${cambios.length ? `<p class="nota"><strong>Precio histórico:</strong> ${cambios.map(esc).join('; ')}. Se respeta lo del presupuesto.</p>` : ''}

      <div class="acciones no-imprimir">
        ${acciones}
        <button type="button" class="btn secundario" data-accion="imprimir">Imprimir</button>
      </div>`;
  }

  // PATCH /api/ordenes/:id/aprobar  o  /entregar
  async function cambiarEstado(boton, accion) {
    const orden = buscar.orden(seleccion);
    const pregunta = accion === 'aprobar'
      ? `¿El cliente aprobó el presupuesto de ${dinero(totalOrden(orden.id_orden))}?`
      : '¿El cliente ya se llevó la bici?';
    if (!confirm(pregunta)) return;

    boton.disabled = true;
    try {
      if (accion === 'aprobar') await Api.aprobarOrden(orden.id_orden);
      else await Api.entregarOrden(orden.id_orden);
      await recargarDatos();
      avisar(accion === 'aprobar' ? 'Orden aprobada: pasa a reparación.' : 'Orden entregada.');
      mostrar();
    } catch (error) {
      avisar(error.message || 'No se pudo conectar con la API.', 'error');
      boton.disabled = false;
    }
  }

  return { iniciar, mostrar };
})();
