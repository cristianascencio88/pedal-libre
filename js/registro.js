// Módulo 1: registro de servicios.
// Recibe la bici, arma el presupuesto y lo envía a la API (POST /api/ordenes).

const Registro = (() => {
  const $ = id => document.getElementById(id);
  let lineas = [];          // { id_item, cantidad } del presupuesto
  let biciExistente = null; // la bici, si el serial ya está registrado

  function iniciar() {
    $('r-serial').addEventListener('input', revisarSerial);
    $('r-cliente').addEventListener('change', () => {
      $('r-nuevo-cliente').hidden = $('r-cliente').value !== 'nuevo';
    });
    $('r-item').addEventListener('change', mostrarInfoItem);
    $('r-agregar').addEventListener('click', agregarLinea);
    $('r-lineas').addEventListener('click', e => {
      const boton = e.target.closest('[data-quitar]');
      if (!boton) return;
      lineas = lineas.filter(l => l.id_item !== Number(boton.dataset.quitar));
      pintarLineas();
      llenarItems();
    });
    $('r-limpiar').addEventListener('click', limpiar);
    $('form-registro').addEventListener('submit', registrar);
    limpiar();
  }

  function mostrar() {
    llenarClientes();
    llenarMecanicos();
    llenarItems();
  }

  // ---------- Listas desplegables ----------
  function ordenarPorNombre(a, b) {
    return a.nombre.localeCompare(b.nombre, 'es');
  }

  function llenarClientes() {
    const lista = $('r-cliente');
    const valor = lista.value;
    lista.innerHTML =
      '<option value="">Elige un cliente…</option>' +
      db.clientes.slice().sort(ordenarPorNombre).map(c =>
        `<option value="${c.id_cliente}">${esc(nombreCompleto(c))} · ${esc(c.celular)}</option>`
      ).join('') +
      '<option value="nuevo">+ Cliente nuevo</option>';
    lista.value = valor;
    if (lista.value !== valor) lista.value = '';
  }

  // Solo los mecánicos activos. Si quien inició sesión es mecánico, queda elegido.
  function llenarMecanicos() {
    const lista = $('r-mecanico');
    const valor = lista.value || String(sesion.id_mecanico ?? '');
    lista.innerHTML =
      '<option value="">Elige un mecánico…</option>' +
      db.mecanicos.filter(m => m.activo).sort(ordenarPorNombre).map(m =>
        `<option value="${m.id_mecanico}">${esc(nombreCompleto(m))}</option>`
      ).join('');
    lista.value = valor;
    if (lista.value !== valor) lista.value = '';
  }

  // Unidades que quedan, descontando lo que ya está en el presupuesto
  function disponible(item) {
    const enUso = lineas
      .filter(l => l.id_item === item.id_item)
      .reduce((suma, l) => suma + l.cantidad, 0);
    return item.cantidad_stock - enUso;
  }

  function llenarItems() {
    const lista = $('r-item');
    const valor = lista.value;
    const grupos = ['Mano de Obra', 'Repuestos'].map(tipo => {
      const opciones = db.items_servicio
        .filter(i => i.tipo === tipo)
        .sort(ordenarPorNombre)
        .map(i => {
          const esRepuesto = tipo === 'Repuestos';
          const quedan = esRepuesto ? disponible(i) : null;
          const extra = !esRepuesto ? '' : quedan > 0 ? ` · quedan ${quedan}` : ' · agotado';
          const bloqueado = esRepuesto && quedan <= 0 ? 'disabled' : '';
          return `<option value="${i.id_item}" ${bloqueado}>${esc(i.nombre)} — ${dinero(i.precio_unitario)}${extra}</option>`;
        }).join('');
      return `<optgroup label="${tipo}">${opciones}</optgroup>`;
    }).join('');

    lista.innerHTML = '<option value="">Elige un repuesto o servicio…</option>' + grupos;
    lista.value = valor;
    const elegida = lista.selectedOptions[0];
    if (lista.value !== valor || (elegida && elegida.disabled)) lista.value = '';
    mostrarInfoItem();
  }

  function mostrarInfoItem() {
    const item = buscar.item(Number($('r-item').value));
    $('r-item-info').textContent = item
      ? `${item.descripcion || item.nombre} · Ref. ${item.referencia}`
      : 'El precio se toma del catálogo al registrar la orden.';
  }

  // ---------- Serial ----------
  function normalizar(texto) {
    return texto.trim().toUpperCase();
  }

  function bloquearBici(bloquear) {
    ['r-marca', 'r-modelo', 'r-color', 'r-cliente'].forEach(id => { $(id).disabled = bloquear; });
  }

  function revisarSerial() {
    const serial = normalizar($('r-serial').value);
    const bici = db.bicicletas.find(b => b.id_bicicleta.toUpperCase() === serial);
    const mensaje = $('r-serial-estado');

    if (bici) {
      biciExistente = bici;
      $('r-marca').value = bici.marca;
      $('r-modelo').value = bici.modelo || '';
      $('r-color').value = bici.color || '';
      $('r-cliente').value = String(bici.id_cliente);
      $('r-nuevo-cliente').hidden = true;
      bloquearBici(true);

      const abierta = ordenAbierta(bici.id_bicicleta);
      if (abierta) {
        mensaje.className = 'ayuda error';
        mensaje.textContent = `Esta bici ya tiene abierta la orden N.º ${abierta.id_orden} (${abierta.estado}).`;
      } else {
        mensaje.className = 'ayuda ok';
        mensaje.textContent = `Bici registrada · dueño: ${nombreCompleto(buscar.cliente(bici.id_cliente))}`;
      }
      return;
    }

    // Serial nuevo: si antes se había llenado una bici, se limpia
    if (biciExistente) {
      ['r-marca', 'r-modelo', 'r-color'].forEach(id => { $(id).value = ''; });
      $('r-cliente').value = '';
    }
    biciExistente = null;
    bloquearBici(false);
    mensaje.className = 'ayuda';
    mensaje.textContent = serial ? 'Bici nueva: completa sus datos y el cliente.' : 'Sin serial no se recibe la bici.';
  }

  // ---------- Presupuesto ----------
  function agregarLinea() {
    const idItem = Number($('r-item').value);
    const cantidad = Number($('r-cantidad').value);
    if (!idItem) return avisar('Elige un repuesto o servicio.', 'error');
    if (!Number.isInteger(cantidad) || cantidad <= 0) return avisar('La cantidad debe ser un número mayor que cero.', 'error');

    const item = buscar.item(idItem);
    if (item.tipo === 'Repuestos' && cantidad > disponible(item)) {
      return avisar(`Solo quedan ${disponible(item)} de ${item.nombre}.`, 'error');
    }

    const existente = lineas.find(l => l.id_item === idItem);
    if (existente) existente.cantidad += cantidad;
    else lineas.push({ id_item: idItem, cantidad });

    $('r-cantidad').value = 1;
    $('r-item').value = '';
    pintarLineas();
    llenarItems();
  }

  function pintarLineas() {
    const cuerpo = $('r-lineas');
    if (!lineas.length) {
      cuerpo.innerHTML = '<tr class="vacio"><td colspan="6">Aún no hay repuestos ni servicios.</td></tr>';
      $('r-total').textContent = dinero(0);
      return;
    }
    let total = 0;
    cuerpo.innerHTML = lineas.map(l => {
      const item = buscar.item(l.id_item);
      const sub = l.cantidad * item.precio_unitario;
      total += sub;
      return `<tr>
        <td>${esc(item.nombre)}</td>
        <td>${esc(item.tipo)}</td>
        <td class="num">${l.cantidad}</td>
        <td class="num">${dinero(item.precio_unitario)}</td>
        <td class="num">${dinero(sub)}</td>
        <td class="num"><button type="button" class="btn icono" data-quitar="${item.id_item}" aria-label="Quitar ${esc(item.nombre)}">✕</button></td>
      </tr>`;
    }).join('');
    $('r-total').textContent = dinero(total);
  }

  // ---------- Enviar ----------
  function mostrarErrores(errores) {
    const caja = $('r-errores');
    caja.innerHTML = `<strong>Revisa estos datos:</strong><ul>${errores.map(e => `<li>${esc(e)}</li>`).join('')}</ul>`;
    caja.hidden = false;
    caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // Revisa el formulario y arma el cuerpo de la petición POST
  function armarSolicitud() {
    const errores = [];
    const serial = normalizar($('r-serial').value);
    if (!serial) errores.push('Escribe el serial: el taller no recibe bicis sin serial.');
    else if (!/^[A-Z0-9-]{3,30}$/.test(serial)) errores.push('El serial solo admite letras, números y guiones (de 3 a 30).');

    const solicitud = {
      bicicleta: {
        id_bicicleta: serial,
        marca: $('r-marca').value.trim(),
        modelo: $('r-modelo').value.trim(),
        color: $('r-color').value.trim()
      },
      id_mecanico: Number($('r-mecanico').value),
      fecha_ingreso: $('r-fecha').value,
      lineas: lineas.map(l => ({ id_item: l.id_item, cantidad: l.cantidad }))
    };

    if (biciExistente) {
      if (ordenAbierta(biciExistente.id_bicicleta)) errores.push('Esta bici ya tiene una orden abierta. Termínala antes de abrir otra.');
      solicitud.id_cliente = biciExistente.id_cliente;
    } else {
      if (!solicitud.bicicleta.marca) errores.push('Escribe la marca de la bici.');
      const cliente = $('r-cliente').value;
      if (!cliente) {
        errores.push('Elige el cliente o registra uno nuevo.');
      } else if (cliente === 'nuevo') {
        const nuevo = {
          nombre: $('r-nombre').value.trim(),
          apellidos: $('r-apellidos').value.trim(),
          correo: $('r-correo').value.trim().toLowerCase(),
          celular: $('r-celular').value.trim()
        };
        if (!nuevo.nombre || !nuevo.apellidos) errores.push('Escribe el nombre y los apellidos del cliente.');
        if (!/^\d{7,15}$/.test(nuevo.celular)) errores.push('El celular debe tener solo números (de 7 a 15).');
        else if (db.clientes.some(c => c.celular === nuevo.celular)) errores.push('Ese celular ya pertenece a otro cliente.');
        if (nuevo.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevo.correo)) errores.push('El correo no es válido.');
        solicitud.cliente_nuevo = nuevo;
      } else {
        solicitud.id_cliente = Number(cliente);
      }
    }

    if (!solicitud.id_mecanico) errores.push('Elige el mecánico.');
    if (!solicitud.fecha_ingreso) errores.push('Indica la fecha de ingreso.');
    else if (solicitud.fecha_ingreso > hoyISO()) errores.push('La fecha de ingreso no puede ser futura.');
    if (!lineas.length) errores.push('Agrega al menos un repuesto o servicio.');

    return { solicitud, errores };
  }

  async function registrar(e) {
    e.preventDefault();
    $('r-errores').hidden = true;
    const { solicitud, errores } = armarSolicitud();
    if (errores.length) return mostrarErrores(errores);

    const boton = $('r-enviar');
    boton.disabled = true;
    boton.textContent = 'Registrando…';
    try {
      // La API responde { id_orden, total } con los precios del catálogo
      const respuesta = await Api.crearOrden(solicitud);
      await recargarDatos();
      limpiar();
      const resultado = $('r-resultado');
      resultado.innerHTML = `<strong>Orden N.º ${respuesta.id_orden} registrada.</strong>
        Quedó en diagnóstico con un presupuesto de ${dinero(respuesta.total)}.
        ${puede('facturas') ? `<a href="#facturas/${respuesta.id_orden}">Ver presupuesto</a>` : ''}`;
      resultado.hidden = false;
      avisar(`Orden N.º ${respuesta.id_orden} registrada.`);
    } catch (error) {
      mostrarErrores(error.errores || ['No se pudo conectar con la API. Intenta de nuevo.']);
    } finally {
      boton.disabled = false;
      boton.textContent = 'Registrar orden';
    }
  }

  function limpiar() {
    $('form-registro').reset();
    lineas = [];
    biciExistente = null;
    bloquearBici(false);
    $('r-nuevo-cliente').hidden = true;
    $('r-fecha').value = hoyISO();
    $('r-fecha').max = hoyISO();
    $('r-serial-estado').className = 'ayuda';
    $('r-serial-estado').textContent = 'Sin serial no se recibe la bici.';
    $('r-errores').hidden = true;
    $('r-resultado').hidden = true;
    mostrar();
    pintarLineas();
  }

  return { iniciar, mostrar };
})();
