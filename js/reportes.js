// Módulo 3: reportes del cierre del día.
// Responde las preguntas de Yesenia con los datos que devuelve la API.

const Reportes = (() => {
  const $ = id => document.getElementById(id);

  function iniciar() {
    $('rep-mes').value = hoyISO().slice(0, 7); // AAAA-MM del mes actual
    ['rep-mes', 'rep-umbral', 'rep-dias'].forEach(id => $(id).addEventListener('input', mostrar));
  }

  function mostrar() {
    pintarResumen();
    pintarMecanicos();
    pintarRepuestos();
    pintarEsperando();
  }

  // ---------- Órdenes por estado ----------
  function pintarResumen() {
    $('rep-kpis').innerHTML = ESTADOS.map(estado => {
      const ordenes = db.ordenes.filter(o => o.estado === estado);
      const total = ordenes.reduce((suma, o) => suma + totalOrden(o.id_orden), 0);
      return `<div class="kpi tarjeta">
        ${insignia(estado)}
        <p class="kpi-valor">${ordenes.length} <span>${ordenes.length === 1 ? 'orden' : 'órdenes'}</span></p>
        <p class="suave">${dinero(total)}</p>
      </div>`;
    }).join('');
  }

  // ---------- 1. Dinero producido por mecánico ----------
  function pintarMecanicos() {
    const mes = $('rep-mes').value;
    if (!mes) {
      $('rep-mecanicos').innerHTML = '<li class="vacio">Elige un mes.</li>';
      $('rep-mecanicos-total').textContent = '';
      return;
    }

    const filas = db.mecanicos.map(m => {
      const entregadas = db.ordenes.filter(o =>
        o.id_mecanico === m.id_mecanico && o.fecha_entrega && o.fecha_entrega.startsWith(mes));
      return {
        mecanico: m,
        ordenes: entregadas.length,
        total: entregadas.reduce((suma, o) => suma + totalOrden(o.id_orden), 0)
      };
    }).filter(f => f.mecanico.activo || f.ordenes > 0) // los retirados solo si entregaron ese mes
      .sort((a, b) => b.total - a.total);

    const mayor = Math.max(1, ...filas.map(f => f.total));
    const totalMes = filas.reduce((suma, f) => suma + f.total, 0);

    $('rep-mecanicos').innerHTML = filas.map(f => `
      <li class="barra-fila">
        <span class="barra-nombre">${esc(nombreCompleto(f.mecanico))}
          <small>${f.ordenes} ${f.ordenes === 1 ? 'entrega' : 'entregas'}</small></span>
        <span class="barra-pista"><span class="barra-relleno" style="width:${(f.total / mayor) * 100}%"></span></span>
        <span class="num barra-valor">${dinero(f.total)}</span>
      </li>`).join('');
    $('rep-mecanicos-total').textContent = `Total del mes: ${dinero(totalMes)}`;
  }

  // ---------- 2. Repuestos por pedir ----------
  function pintarRepuestos() {
    const umbral = Number($('rep-umbral').value) || 3;
    const repuestos = db.items_servicio
      .filter(i => i.tipo === 'Repuestos' && i.cantidad_stock < umbral)
      .sort((a, b) => a.cantidad_stock - b.cantidad_stock);

    $('rep-repuestos').innerHTML = repuestos.length
      ? repuestos.map(i => `<tr>
          <td>${esc(i.nombre)}</td>
          <td>${esc(i.referencia)}</td>
          <td class="num"><span class="stock ${i.cantidad_stock === 0 ? 'agotado' : ''}">
            ${i.cantidad_stock === 0 ? 'Agotado' : i.cantidad_stock}</span></td>
        </tr>`).join('')
      : `<tr class="vacio"><td colspan="3">Ningún repuesto tiene menos de ${umbral} unidades.</td></tr>`;
  }

  // ---------- 3. Órdenes esperando aprobación ----------
  function pintarEsperando() {
    const limite = Number($('rep-dias').value) || 15;
    const hoy = hoyISO();
    const ordenes = db.ordenes
      .filter(o => !o.fecha_aprobacion && o.fecha_ingreso)
      .map(o => ({ orden: o, dias: diasEntre(o.fecha_ingreso, hoy) }))
      .filter(f => f.dias > limite)
      .sort((a, b) => b.dias - a.dias);

    $('rep-esperando').innerHTML = ordenes.length
      ? ordenes.map(({ orden, dias }) => {
          const cliente = clienteDeOrden(orden);
          return `<tr>
            <td><a href="#facturas/${orden.id_orden}">N.º ${orden.id_orden}</a></td>
            <td>${esc(nombreCompleto(cliente))}</td>
            <td>${esc(cliente ? cliente.celular : '—')}</td>
            <td>${fechaCorta(orden.fecha_ingreso)}</td>
            <td class="num"><strong>${dias}</strong></td>
            <td class="num">${dinero(totalOrden(orden.id_orden))}</td>
          </tr>`;
        }).join('')
      : `<tr class="vacio"><td colspan="6">Ninguna orden lleva más de ${limite} días sin aprobar.</td></tr>`;
  }

  return { iniciar, mostrar };
})();
