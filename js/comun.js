// Funciones que usan los tres módulos.

const ESTADOS = ['En diagnóstico', 'En reparación', 'Entregada'];

// Copia local de los datos que devolvió la API.
// Se vuelve a pedir después de cada cambio.
let db = null;

// Usuario que inició sesión: { usuario, nombre, rol, modulos }
let sesion = null;

// Identidad del taller: { id_taller, nombre, ciudad } (GET /api/taller)
let taller = null;

function puede(modulo) {
  return Boolean(sesion && sesion.modulos.includes(modulo));
}

async function recargarDatos() {
  db = await Api.obtenerTodo();
}

// ---------- Búsquedas (equivalen a los JOIN) ----------
const buscar = {
  cliente:   id => db.clientes.find(c => c.id_cliente === id),
  mecanico:  id => db.mecanicos.find(m => m.id_mecanico === id),
  bicicleta: id => db.bicicletas.find(b => b.id_bicicleta === id),
  item:      id => db.items_servicio.find(i => i.id_item === id),
  orden:     id => db.ordenes.find(o => o.id_orden === id)
};

function detallesDe(idOrden) {
  return db.detalle_ordenes.filter(d => d.id_orden === idOrden);
}

// subtotal = cantidad * precio_cobrado (como la columna calculada)
function subtotal(detalle) {
  return detalle.cantidad * detalle.precio_cobrado;
}

function totalOrden(idOrden) {
  return detallesDe(idOrden).reduce((suma, d) => suma + subtotal(d), 0);
}

// El cliente se obtiene por la bicicleta, igual que en la base
function clienteDeOrden(orden) {
  const bici = buscar.bicicleta(orden.id_bicicleta);
  return bici ? buscar.cliente(bici.id_cliente) : null;
}

function ordenAbierta(idBicicleta) {
  return db.ordenes.find(o => o.id_bicicleta === idBicicleta && o.estado !== 'Entregada');
}

function nombreCompleto(persona) {
  if (!persona) return '—';
  return `${persona.nombre} ${persona.apellidos ?? persona.apellido ?? ''}`.trim();
}

// ---------- Formato ----------
function dinero(valor) {
  return '$ ' + Math.round(valor).toLocaleString('es-CO');
}

function hoyISO() {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function fechaCorta(iso) {
  if (!iso) return '—';
  const [anio, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${anio}`;
}

function diasEntre(desdeISO, hastaISO) {
  const [a1, m1, d1] = desdeISO.split('-').map(Number);
  const [a2, m2, d2] = hastaISO.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

// Evita que un texto escrito por el usuario se interprete como HTML
function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function insignia(estado) {
  const clase = {
    'En diagnóstico': 'diagnostico',
    'En reparación': 'reparacion',
    'Entregada': 'entregada'
  }[estado] || '';
  return `<span class="insignia ${clase}">${esc(estado)}</span>`;
}

function avisar(mensaje, tipo = 'ok') {
  const zona = document.getElementById('avisos');
  const aviso = document.createElement('div');
  aviso.className = `aviso ${tipo}`;
  aviso.textContent = mensaje;
  zona.appendChild(aviso);
  setTimeout(() => aviso.remove(), 3500);
}
