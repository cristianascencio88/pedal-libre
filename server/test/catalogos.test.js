// Pruebas de integración de los catálogos: mecánicos e ítems de servicio.
// Base temporal propia (instalación nueva y vacía, como en un despliegue).
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const E = require('./entorno');

const admin = E.cliente();
const tecnico = E.cliente();
const estado = {};

const hoy = () => new Date().toLocaleDateString('en-CA');

before(async () => {
  // Instalación nueva: admin con clave temporal → se cambia, y un técnico listo
  const salida = E.ejecutarPreparacion();
  const temporal = salida.match(/\[admin-temporal\] usuario=admin clave=(\S+)/)[1];
  await E.iniciarServidor();

  await admin('POST', '/api/auth/login', { usuario: 'admin', clave: temporal });
  await admin('POST', '/api/auth/cambiar-clave', { clave_actual: temporal, clave_nueva: 'AdminTaller2026' });
  await admin('POST', '/api/usuarios', { usuario: 'tecnico1', nombre: 'Técnico', rol: 'tecnico', clave: 'Inicial2026' });
  await tecnico('POST', '/api/auth/login', { usuario: 'tecnico1', clave: 'Inicial2026' });
  await tecnico('POST', '/api/auth/cambiar-clave', { clave_actual: 'Inicial2026', clave_nueva: 'Tecnico2026' });
});

after(() => E.finalizar());

describe('Solo el administrador ve y usa los catálogos', () => {
  test('el administrador tiene los módulos mecanicos e items; el técnico no', async () => {
    assert.ok((await admin('GET', '/api/auth/yo')).json.modulos.includes('mecanicos'));
    assert.ok((await admin('GET', '/api/auth/yo')).json.modulos.includes('items'));
    assert.deepEqual((await tecnico('GET', '/api/auth/yo')).json.modulos, ['registro']);
  });

  test('el técnico recibe 403 en todas las rutas de catálogos', async () => {
    const rutas = [
      ['GET', '/api/mecanicos'], ['POST', '/api/mecanicos', { nombre: 'X', apellido: 'Y' }],
      ['PATCH', '/api/mecanicos/1', { nombre: 'X' }], ['DELETE', '/api/mecanicos/1'],
      ['GET', '/api/items'], ['POST', '/api/items', { nombre: 'X', tipo: 'Repuestos', precio_unitario: 1, cantidad_stock: 1 }],
      ['PATCH', '/api/items/1', { nombre: 'X' }], ['DELETE', '/api/items/1'],
      ['POST', '/api/items/importar', { csv: 'nombre;tipo;precio_unitario\nX;Mano de Obra;1' }]
    ];
    for (const [metodo, ruta, cuerpo] of rutas) {
      assert.equal((await tecnico(metodo, ruta, cuerpo)).status, 403, `${metodo} ${ruta}`);
    }
  });

  test('sin sesión responde 401', async () => {
    assert.equal((await E.cliente()('GET', '/api/mecanicos')).status, 401);
    assert.equal((await E.cliente()('GET', '/api/items')).status, 401);
  });

  test('la instalación nueva empieza sin mecánicos ni ítems', async () => {
    assert.deepEqual((await admin('GET', '/api/mecanicos')).json, []);
    assert.deepEqual((await admin('GET', '/api/items')).json, []);
  });
});

describe('Mecánicos', () => {
  test('agrega mecánicos con id consecutivo', async () => {
    const a = await admin('POST', '/api/mecanicos', { nombre: ' Pedro ', apellido: 'López' });
    assert.equal(a.status, 201);
    assert.deepEqual(a.json, { id_mecanico: 1, nombre: 'Pedro', apellido: 'López', ordenes: 0 });
    const b = await admin('POST', '/api/mecanicos', { nombre: 'Diana', apellido: 'Castro' });
    assert.equal(b.json.id_mecanico, 2);
    estado.pedro = 1;
    estado.diana = 2;
  });

  test('valida nombre y apellido, y no repite el mismo mecánico', async () => {
    const vacio = await admin('POST', '/api/mecanicos', { nombre: '', apellido: '' });
    assert.equal(vacio.status, 400);
    assert.equal(vacio.json.errores.length, 2);
    assert.equal((await admin('POST', '/api/mecanicos', { nombre: 'x'.repeat(51), apellido: 'Y' })).status, 400);
    const repetido = await admin('POST', '/api/mecanicos', { nombre: 'pedro', apellido: 'LÓPEZ' });
    assert.equal(repetido.status, 409, 'la comparación ignora mayúsculas');
  });

  test('edita un mecánico', async () => {
    const r = await admin('PATCH', `/api/mecanicos/${estado.diana}`, { apellido: 'Castro Ruiz' });
    assert.equal(r.status, 200);
    assert.equal(r.json.apellido, 'Castro Ruiz');
    assert.equal((await admin('PATCH', '/api/mecanicos/999', { nombre: 'X' })).status, 404);
  });

  test('el técnico ve los mecánicos nuevos en la lista del registro', async () => {
    const datos = await tecnico('GET', '/api/datos');
    assert.deepEqual(datos.json.mecanicos.map(m => m.nombre).sort(), ['Diana', 'Pedro']);
  });
});

describe('Ítems de servicio', () => {
  test('agrega un repuesto y una mano de obra', async () => {
    const r = await admin('POST', '/api/items', {
      nombre: 'Neumático rin 29', referencia: 'R-01', descripcion: 'Neumático', tipo: 'Repuestos',
      precio_unitario: 18000, cantidad_stock: 5
    });
    assert.equal(r.status, 201);
    assert.equal(r.json.cantidad_stock, 5);
    estado.neumatico = r.json.id_item;

    const m = await admin('POST', '/api/items',
      { nombre: 'Lavado', referencia: 'MO-01', tipo: 'Mano de Obra', precio_unitario: '35.000', cantidad_stock: null });
    assert.equal(m.status, 201);
    assert.equal(m.json.cantidad_stock, null, 'la mano de obra queda con stock NULL');
    assert.equal(m.json.precio_unitario, 35000, 'acepta 35.000 como 35000');
    estado.lavado = m.json.id_item;
  });

  test('respeta las reglas de la base', async () => {
    const casos = [
      [{ nombre: 'X', tipo: 'Otro', precio_unitario: 1 }, /Repuestos" o "Mano de Obra/],
      [{ nombre: 'X', tipo: 'Repuestos', precio_unitario: 1 }, /necesita cantidad en stock/],
      [{ nombre: 'X', tipo: 'Repuestos', precio_unitario: 1, cantidad_stock: -1 }, /de 0 en adelante/],
      [{ nombre: 'X', tipo: 'Mano de Obra', precio_unitario: 1, cantidad_stock: 3 }, /no lleva cantidad/],
      [{ nombre: 'X', tipo: 'Mano de Obra', precio_unitario: 0 }, /mayor que cero/],
      [{ nombre: 'X', tipo: 'Mano de Obra', precio_unitario: 10.5 }, /sin decimales/],
      [{ tipo: 'Mano de Obra', precio_unitario: 1 }, /Falta el nombre/]
    ];
    for (const [cuerpo, mensaje] of casos) {
      const r = await admin('POST', '/api/items', cuerpo);
      assert.equal(r.status, 400, JSON.stringify(cuerpo));
      assert.match(r.json.errores.join(' '), mensaje);
    }
  });

  test('no permite repetir una referencia', async () => {
    const r = await admin('POST', '/api/items',
      { nombre: 'Otro', referencia: 'r-01', tipo: 'Repuestos', precio_unitario: 1, cantidad_stock: 1 });
    assert.equal(r.status, 409);
  });

  test('edita precio y stock; pasar a mano de obra borra el stock', async () => {
    const r = await admin('PATCH', `/api/items/${estado.neumatico}`, { precio_unitario: 20000, cantidad_stock: 8 });
    assert.equal(r.status, 200);
    assert.equal(r.json.precio_unitario, 20000);
    assert.equal(r.json.cantidad_stock, 8);

    const nuevo = await admin('POST', '/api/items', { nombre: 'Temporal', tipo: 'Repuestos', precio_unitario: 1000, cantidad_stock: 2 });
    const cambio = await admin('PATCH', `/api/items/${nuevo.json.id_item}`, { tipo: 'Mano de Obra' });
    assert.equal(cambio.status, 200);
    assert.equal(cambio.json.cantidad_stock, null);
    estado.temporal = nuevo.json.id_item;
  });

  test('el técnico ve los ítems nuevos para el presupuesto', async () => {
    const datos = await tecnico('GET', '/api/datos');
    assert.ok(datos.json.items_servicio.some(i => i.nombre === 'Neumático rin 29' && i.precio_unitario === 20000));
  });
});

describe('Relaciones con las órdenes', () => {
  test('el técnico registra una orden con el mecánico y los ítems nuevos', async () => {
    const r = await tecnico('POST', '/api/ordenes', {
      bicicleta: { id_bicicleta: 'CAT-001', marca: 'Trek' },
      cliente_nuevo: { nombre: 'Ana', apellidos: 'Prueba', celular: '3001112233', correo: '' },
      id_mecanico: estado.pedro,
      fecha_ingreso: hoy(),
      lineas: [{ id_item: estado.neumatico, cantidad: 2 }, { id_item: estado.lavado, cantidad: 1 }]
    });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.total, 2 * 20000 + 35000);
  });

  test('la lista cuenta las órdenes de cada mecánico e ítem', async () => {
    const mecanicos = (await admin('GET', '/api/mecanicos')).json;
    assert.equal(mecanicos.find(m => m.id_mecanico === estado.pedro).ordenes, 1);
    assert.equal(mecanicos.find(m => m.id_mecanico === estado.diana).ordenes, 0);
    const items = (await admin('GET', '/api/items')).json;
    const neumatico = items.find(i => i.id_item === estado.neumatico);
    assert.equal(neumatico.ordenes, 1);
    assert.equal(neumatico.cantidad_stock, 6, 'el trigger descontó 2 del stock');
  });

  test('no se elimina un mecánico con órdenes; sí uno sin órdenes', async () => {
    const con = await admin('DELETE', `/api/mecanicos/${estado.pedro}`);
    assert.equal(con.status, 409);
    assert.match(con.json.errores[0], /tiene 1 orden/);
    assert.equal((await admin('DELETE', `/api/mecanicos/${estado.diana}`)).status, 204);
    assert.equal((await admin('DELETE', `/api/mecanicos/${estado.diana}`)).status, 404);
  });

  test('no se elimina un ítem usado en órdenes; sí uno sin usar', async () => {
    assert.equal((await admin('DELETE', `/api/items/${estado.neumatico}`)).status, 409);
    assert.equal((await admin('DELETE', `/api/items/${estado.temporal}`)).status, 204);
  });

  test('no se cambia el tipo de un ítem ya usado en órdenes', async () => {
    const r = await admin('PATCH', `/api/items/${estado.neumatico}`, { tipo: 'Mano de Obra' });
    assert.equal(r.status, 409);
  });

  test('cambiar el precio no altera el precio cobrado en la orden', async () => {
    await admin('PATCH', `/api/items/${estado.neumatico}`, { precio_unitario: 99000 });
    const { recordset } = await E.db.consultar(
      'SELECT precio_cobrado FROM detalle_ordenes WHERE id_item = @id', { id: [E.db.sql.Int, estado.neumatico] });
    assert.equal(recordset[0].precio_cobrado, 20000);
  });
});

describe('Carga de ítems por CSV', () => {
  const ENCABEZADO = 'nombre;referencia;descripcion;tipo;precio_unitario;cantidad_stock';

  test('carga un CSV de Excel (punto y coma, BOM, CRLF, comillas y tildes)', async () => {
    const csv = '﻿' + [
      ENCABEZADO,
      'Cadena 9 velocidades;R-10;"Cadena; 9 vel.";Repuestos;38.000;4',
      'Pastillas de freno;R-11;Par de pastillas;repuesto;12000;0',
      'Ajuste de freno;MO-10;;Mano de Obra;$ 25.000;',
      ''
    ].join('\r\n');
    const r = await admin('POST', '/api/items/importar', { csv });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.importados, 3);

    const items = (await admin('GET', '/api/items')).json;
    const cadena = items.find(i => i.referencia === 'R-10');
    assert.equal(cadena.descripcion, 'Cadena; 9 vel.');
    assert.equal(cadena.precio_unitario, 38000);
    assert.equal(items.find(i => i.referencia === 'R-11').tipo, 'Repuestos');
    assert.equal(items.find(i => i.referencia === 'MO-10').cantidad_stock, null);
  });

  test('acepta coma como separador y columnas en otro orden; las opcionales pueden faltar', async () => {
    const csv = 'tipo,precio_unitario,nombre,cantidad_stock\nRepuestos,8000,Cable de freno,3\nMano de Obra,15000,Revisión,';
    const r = await admin('POST', '/api/items/importar', { csv });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.importados, 2);
  });

  test('con un solo error no carga nada y dice en qué línea está', async () => {
    const antes = (await admin('GET', '/api/items')).json.length;
    const csv = [
      ENCABEZADO,
      'Sillín;R-20;;Repuestos;70000;2',
      'Manubrio;R-21;;Repuestos;55000;',
      'Disco;R-22;;Otro;40000;1',
      'Lavado premium;R-10;;Mano de Obra;50000;'
    ].join('\n');
    const r = await admin('POST', '/api/items/importar', { csv });
    assert.equal(r.status, 400);
    const texto = r.json.errores.join('\n');
    assert.match(texto, /No se cargó ningún ítem/);
    assert.match(texto, /Línea 3: un repuesto necesita cantidad en stock/);
    assert.match(texto, /Línea 4: el tipo debe ser/);
    assert.match(texto, /Línea 5: la referencia R-10 ya existe en el catálogo/);
    assert.equal((await admin('GET', '/api/items')).json.length, antes, 'no se guardó ninguna fila');
  });

  test('detecta referencias repetidas dentro del mismo archivo', async () => {
    const csv = `${ENCABEZADO}\nA;X-1;;Mano de Obra;1000;\nB;x-1;;Mano de Obra;1000;`;
    const r = await admin('POST', '/api/items/importar', { csv });
    assert.equal(r.status, 400);
    assert.match(r.json.errores.join(' '), /Línea 3: la referencia x-1 se repite \(ya está en la línea 2\)/);
  });

  test('rechaza encabezados incorrectos explicando el formato', async () => {
    const r = await admin('POST', '/api/items/importar', { csv: 'nombre;precio\nX;1' });
    assert.equal(r.status, 400);
    const texto = r.json.errores.join(' ');
    assert.match(texto, /Columnas desconocidas: precio/);
    assert.match(texto, /Faltan columnas obligatorias: tipo, precio_unitario/);
    assert.match(texto, /La primera fila debe ser: nombre;referencia;descripcion;tipo;precio_unitario;cantidad_stock/);
  });

  test('rechaza archivos vacíos, solo encabezado o con demasiadas filas', async () => {
    assert.equal((await admin('POST', '/api/items/importar', { csv: '' })).status, 400);
    assert.match((await admin('POST', '/api/items/importar', { csv: ENCABEZADO })).json.errores[0], /solo tiene el encabezado/);
    const muchas = [ENCABEZADO, ...Array.from({ length: 1001 }, (_, i) => `I${i};;;Mano de Obra;1000;`)].join('\n');
    assert.match((await admin('POST', '/api/items/importar', { csv: muchas })).json.errores[0], /Máximo 1000/);
  });

  test('los ítems importados quedan disponibles para el técnico', async () => {
    const datos = await tecnico('GET', '/api/datos');
    assert.ok(datos.json.items_servicio.some(i => i.referencia === 'R-10'));
  });
});
