// Catálogo de ítems de servicio: repuestos y mano de obra (solo administrador)
// GET    /api/items                → lista con en cuántas órdenes se usó cada ítem
// POST   /api/items                { nombre, referencia?, descripcion?, tipo, precio_unitario, cantidad_stock? }
// PATCH  /api/items/:id            mismos campos, todos opcionales
// DELETE /api/items/:id            solo si no está en ninguna orden (detalle_ordenes.id_item → FK)
// POST   /api/items/importar       { csv }  carga masiva, todo o nada
//
// Reglas de la base que se respetan:
//   tipo  'Repuestos' | 'Mano de Obra'          (CK_items_servicio)
//   cantidad_stock >= 0 en repuestos; NULL en mano de obra   (CK_items_stock)
//   precio_unitario: el precio de HOY. Cambiarlo no altera órdenes viejas,
//   que guardan su propio precio_cobrado.
const express = require('express');
const { sql, consultar, enTransaccion } = require('../db');
const { ErrorApi } = require('../seguridad');
const { leerCsv } = require('../csv');

const router = express.Router();

const INT_MAX = 2147483647;
const MAX_FILAS_CSV = 1000;
const COLUMNAS_CSV = ['nombre', 'referencia', 'descripcion', 'tipo', 'precio_unitario', 'cantidad_stock'];
const OBLIGATORIAS_CSV = ['nombre', 'tipo', 'precio_unitario'];

const LISTA = `
  SELECT i.id_item, i.nombre, i.referencia, i.descripcion, i.cantidad_stock, i.tipo, i.precio_unitario,
         (SELECT COUNT(DISTINCT d.id_orden) FROM detalle_ordenes d WHERE d.id_item = i.id_item) AS ordenes
  FROM items_servicio i`;

// ---------- Validación (formulario y CSV) ----------
const vacio = v => v === undefined || v === null || String(v).trim() === '';

function normalizarTipo(valor) {
  const t = String(valor ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (t === 'repuestos' || t === 'repuesto') return 'Repuestos';
  if (t === 'mano de obra' || t === 'mano_de_obra' || t === 'servicio') return 'Mano de Obra';
  return null;
}

// Acepta 18000, "18.000", "18,000" o "$ 18.000" (pesos enteros)
function leerEntero(valor) {
  if (typeof valor === 'number') return Number.isInteger(valor) ? valor : NaN;
  const texto = String(valor ?? '').trim().replace(/^\$\s*/, '');
  if (/^\d+$/.test(texto)) return Number(texto);
  if (/^\d{1,3}([.,]\d{3})+$/.test(texto)) return Number(texto.replace(/[.,]/g, ''));
  return NaN;
}

// Recibe un ítem completo y devuelve { datos, errores }
function validarItem(entrada) {
  const errores = [];
  const datos = {
    nombre: String(entrada.nombre ?? '').trim(),
    referencia: String(entrada.referencia ?? '').trim() || null,
    descripcion: String(entrada.descripcion ?? '').trim() || null,
    tipo: normalizarTipo(entrada.tipo),
    precio_unitario: leerEntero(entrada.precio_unitario),
    cantidad_stock: null
  };

  if (!datos.nombre) errores.push('falta el nombre');
  else if (datos.nombre.length > 50) errores.push('el nombre admite máximo 50 caracteres');
  if (datos.referencia && datos.referencia.length > 50) errores.push('la referencia admite máximo 50 caracteres');
  if (datos.descripcion && datos.descripcion.length > 150) errores.push('la descripción admite máximo 150 caracteres');

  if (!datos.tipo) errores.push('el tipo debe ser "Repuestos" o "Mano de Obra"');

  if (vacio(entrada.precio_unitario)) errores.push('falta el precio unitario');
  else if (!Number.isInteger(datos.precio_unitario) || datos.precio_unitario <= 0 || datos.precio_unitario > INT_MAX) {
    errores.push('el precio unitario debe ser un número entero mayor que cero (pesos, sin decimales)');
  }

  if (datos.tipo === 'Repuestos') {
    const stock = leerEntero(entrada.cantidad_stock);
    if (vacio(entrada.cantidad_stock)) errores.push('un repuesto necesita cantidad en stock (puede ser 0)');
    else if (!Number.isInteger(stock) || stock < 0 || stock > INT_MAX) errores.push('la cantidad en stock debe ser un entero de 0 en adelante');
    else datos.cantidad_stock = stock;
  } else if (datos.tipo === 'Mano de Obra' && !vacio(entrada.cantidad_stock)) {
    errores.push('la mano de obra no lleva cantidad en stock: deja la columna vacía');
  }

  return { datos, errores };
}

function primeraMayuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1) + '.';
}

function idValido(valor) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorApi(400, 'Ítem inválido.');
  return id;
}

async function buscar(id) {
  const { recordset } = await consultar(`${LISTA} WHERE i.id_item = @id`, { id: [sql.Int, id] });
  return recordset[0];
}

function parametrosItem(datos) {
  return {
    nombre: [sql.VarChar(50), datos.nombre],
    referencia: [sql.VarChar(50), datos.referencia],
    descripcion: [sql.VarChar(150), datos.descripcion],
    tipo: [sql.VarChar(16), datos.tipo],
    precio: [sql.Int, datos.precio_unitario],
    stock: [sql.Int, datos.cantidad_stock]
  };
}

// Referencias ya usadas por otros ítems (la comparación ignora mayúsculas)
async function referenciaOcupada(referencia, excepto, tx) {
  if (!referencia) return false;
  const { recordset } = await consultar(
    'SELECT 1 FROM items_servicio WHERE referencia = @ref AND id_item <> @excepto',
    { ref: [sql.VarChar(50), referencia], excepto: [sql.Int, excepto || 0] }, tx);
  return recordset.length > 0;
}

async function insertar(tx, datos) {
  const { recordset } = await consultar(
    'SELECT ISNULL(MAX(id_item), 0) + 1 AS id FROM items_servicio WITH (UPDLOCK, HOLDLOCK)', {}, tx);
  const id = recordset[0].id;
  await consultar(
    `INSERT INTO items_servicio (id_item, nombre, referencia, descripcion, cantidad_stock, tipo, precio_unitario)
     VALUES (@id, @nombre, @referencia, @descripcion, @stock, @tipo, @precio)`,
    { id: [sql.Int, id], ...parametrosItem(datos) }, tx);
  return id;
}

// ---------- Rutas ----------
router.get('/', async (req, res) => {
  const { recordset } = await consultar(`${LISTA} ORDER BY i.tipo, i.nombre`);
  res.json(recordset);
});

router.post('/', async (req, res) => {
  const { datos, errores } = validarItem(req.body ?? {});
  if (errores.length) throw new ErrorApi(400, errores.map(primeraMayuscula));

  const id = await enTransaccion(async tx => {
    if (await referenciaOcupada(datos.referencia, 0, tx)) {
      throw new ErrorApi(409, `La referencia ${datos.referencia} ya pertenece a otro ítem.`);
    }
    return insertar(tx, datos);
  });
  res.status(201).json(await buscar(id));
});

router.patch('/:id', async (req, res) => {
  const id = idValido(req.params.id);
  const actual = await buscar(id);
  if (!actual) throw new ErrorApi(404, 'El ítem no existe.');

  // Se valida el ítem completo: lo actual con los cambios encima
  const cuerpo = req.body ?? {};
  const permitidos = ['nombre', 'referencia', 'descripcion', 'tipo', 'precio_unitario', 'cantidad_stock'];
  if (!permitidos.some(c => cuerpo[c] !== undefined)) throw new ErrorApi(400, 'No hay cambios para guardar.');
  const mezcla = { ...actual };
  permitidos.forEach(c => { if (cuerpo[c] !== undefined) mezcla[c] = cuerpo[c]; });
  // Al pasar a mano de obra el stock se borra solo
  if (cuerpo.tipo !== undefined && normalizarTipo(cuerpo.tipo) === 'Mano de Obra' && cuerpo.cantidad_stock === undefined) {
    mezcla.cantidad_stock = null;
  }

  const { datos, errores } = validarItem(mezcla);
  if (errores.length) throw new ErrorApi(400, errores.map(primeraMayuscula));

  // Cambiar el tipo de un ítem ya usado alteraría cómo se lee su historia (y el stock)
  if (datos.tipo !== actual.tipo && actual.ordenes > 0) {
    throw new ErrorApi(409, `No se puede cambiar el tipo: el ítem ya está en ${actual.ordenes} orden(es).`);
  }

  await enTransaccion(async tx => {
    if (await referenciaOcupada(datos.referencia, id, tx)) {
      throw new ErrorApi(409, `La referencia ${datos.referencia} ya pertenece a otro ítem.`);
    }
    await consultar(
      `UPDATE items_servicio
       SET nombre = @nombre, referencia = @referencia, descripcion = @descripcion,
           tipo = @tipo, precio_unitario = @precio, cantidad_stock = @stock
       WHERE id_item = @id`,
      { id: [sql.Int, id], ...parametrosItem(datos) }, tx);
  });
  res.json(await buscar(id));
});

// Un ítem que aparece en órdenes no se borra: esas facturas lo necesitan
router.delete('/:id', async (req, res) => {
  const id = idValido(req.params.id);
  const item = await buscar(id);
  if (!item) throw new ErrorApi(404, 'El ítem no existe.');
  if (item.ordenes > 0) {
    throw new ErrorApi(409, `No se puede eliminar: ${item.nombre} está en ${item.ordenes} orden(es).`);
  }
  await consultar('DELETE FROM items_servicio WHERE id_item = @id', { id: [sql.Int, id] });
  res.status(204).end();
});

// ---------- Carga masiva por CSV ----------
function normalizarEncabezado(texto) {
  return String(texto).trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '_');
}

router.post('/importar', async (req, res) => {
  const csv = req.body?.csv;
  if (typeof csv !== 'string' || !csv.trim()) throw new ErrorApi(400, 'El archivo CSV está vacío.');

  let lectura;
  try {
    lectura = leerCsv(csv);
  } catch (error) {
    throw new ErrorApi(400, error.message);
  }
  const [encabezado, ...filas] = lectura.filas;
  if (!encabezado) throw new ErrorApi(400, 'El archivo CSV está vacío.');

  // Encabezado: columnas conocidas, en cualquier orden
  const columnas = encabezado.celdas.map(normalizarEncabezado);
  const desconocidas = columnas.filter(c => !COLUMNAS_CSV.includes(c));
  const faltan = OBLIGATORIAS_CSV.filter(c => !columnas.includes(c));
  const repetidas = columnas.filter((c, i) => columnas.indexOf(c) !== i);
  const erroresEncabezado = [];
  if (desconocidas.length) erroresEncabezado.push(`Columnas desconocidas: ${desconocidas.join(', ')}.`);
  if (faltan.length) erroresEncabezado.push(`Faltan columnas obligatorias: ${faltan.join(', ')}.`);
  if (repetidas.length) erroresEncabezado.push(`Columnas repetidas: ${[...new Set(repetidas)].join(', ')}.`);
  if (erroresEncabezado.length) {
    throw new ErrorApi(400, [...erroresEncabezado, `La primera fila debe ser: ${COLUMNAS_CSV.join(lectura.separador)}`]);
  }

  if (!filas.length) throw new ErrorApi(400, 'El archivo solo tiene el encabezado: no hay ítems para cargar.');
  if (filas.length > MAX_FILAS_CSV) throw new ErrorApi(400, `Máximo ${MAX_FILAS_CSV} ítems por archivo (tiene ${filas.length}).`);

  // Validar todas las filas antes de guardar nada
  const errores = [];
  const validos = [];
  const referenciasArchivo = new Map();
  for (const fila of filas) {
    if (fila.celdas.length > columnas.length) {
      errores.push(`Línea ${fila.linea}: tiene más celdas que columnas (¿un separador de más?).`);
      continue;
    }
    const entrada = {};
    columnas.forEach((c, i) => { entrada[c] = fila.celdas[i]; });
    const { datos, errores: propios } = validarItem(entrada);
    propios.forEach(e => errores.push(`Línea ${fila.linea}: ${e}.`));

    if (datos.referencia) {
      const clave = datos.referencia.toUpperCase();
      if (referenciasArchivo.has(clave)) {
        errores.push(`Línea ${fila.linea}: la referencia ${datos.referencia} se repite (ya está en la línea ${referenciasArchivo.get(clave)}).`);
      } else referenciasArchivo.set(clave, fila.linea);
    }
    if (!propios.length) validos.push({ linea: fila.linea, datos });
  }

  const resultado = await enTransaccion(async tx => {
    for (const { linea, datos } of validos) {
      if (await referenciaOcupada(datos.referencia, 0, tx)) {
        errores.push(`Línea ${linea}: la referencia ${datos.referencia} ya existe en el catálogo.`);
      }
    }
    // Todo o nada: con un solo error no se guarda ninguna fila
    if (errores.length) {
      const mostrados = errores.slice(0, 50);
      if (errores.length > 50) mostrados.push(`…y ${errores.length - 50} error(es) más.`);
      throw new ErrorApi(400, ['No se cargó ningún ítem. Corrige el archivo y vuelve a subirlo:', ...mostrados]);
    }
    const ids = [];
    for (const { datos } of validos) ids.push(await insertar(tx, datos));
    return ids;
  });

  res.status(201).json({ importados: resultado.length, ids: resultado });
});

module.exports = router;
