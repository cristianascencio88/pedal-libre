// Pruebas de integración: base temporal en SQL Server + API real.
// Requiere SQL Server accesible con la configuración de server/.env (o variables DB_*).
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const E = require('./entorno');

const CLAVE_TEMPORAL = /\[admin-temporal\] usuario=admin clave=([A-Za-z0-9]+)/;

// El mismo comando sed que usa scripts/deploy.sh para mostrar la clave
function sedDeDeploy() {
  const deploy = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'deploy.sh'), 'utf8');
  const m = deploy.match(/sed -n '([^']*admin-temporal[^']*)'/);
  assert.ok(m, 'deploy.sh debe tener el sed que lee la clave temporal');
  return m[1];
}

// Un bash que funcione. En Windows, el bash.exe de WSL puede ir primero en el
// PATH sin ninguna distribución instalada: se prefiere el de Git.
function encontrarBash() {
  const candidatos = [process.env.BASH, 'C:\\Program Files\\Git\\bin\\bash.exe', 'bash'].filter(Boolean);
  return candidatos.find(b =>
    spawnSync(b, ['-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok') || null;
}
const BASH = encontrarBash();

const estado = {};          // valores que comparten las pruebas, en orden
const admin = E.cliente();
const tecnico = E.cliente();

before(async () => {
  estado.salida1 = E.ejecutarPreparacion();   // instalación nueva
  estado.salida2 = E.ejecutarPreparacion();   // segundo despliegue sobre la misma base
  await E.cargarCatalogo();
  await E.iniciarServidor();
});

after(() => E.finalizar());

describe('Despliegue: contraseña aleatoria del admin', () => {
  test('una instalación nueva crea admin con una contraseña temporal aleatoria', () => {
    const m = estado.salida1.match(CLAVE_TEMPORAL);
    assert.ok(m, `falta la línea [admin-temporal] en la salida:\n${estado.salida1}`);
    estado.claveTemporal = m[1];
    assert.match(estado.claveTemporal, /^[A-Za-z0-9]{12}$/);
  });

  test('deploy.sh extrae exactamente esa contraseña del registro', { skip: !BASH && 'bash no disponible' }, () => {
    const r = spawnSync(BASH, ['-c', `sed -n '${sedDeDeploy()}' | tail -n 1`], {
      input: estado.salida1, encoding: 'utf8'
    });
    assert.equal(r.stdout.trim(), estado.claveTemporal);
  });

  test('un segundo despliegue NO cambia ni vuelve a mostrar la contraseña', () => {
    assert.doesNotMatch(estado.salida2, CLAVE_TEMPORAL);
    assert.match(estado.salida2, /Ya existe un administrador/);
  });

  test('la base queda vacía: solo el usuario admin y ningún dato del taller', async () => {
    const { recordset: usuarios } = await E.db.consultar(
      'SELECT usuario, rol, debe_cambiar_clave FROM usuarios');
    assert.deepEqual(usuarios, [{ usuario: 'admin', rol: 'administrador', debe_cambiar_clave: true }]);
    const { recordset } = await E.db.consultar(`SELECT
      (SELECT COUNT(*) FROM clientes) + (SELECT COUNT(*) FROM bicicletas) +
      (SELECT COUNT(*) FROM ordenes)  + (SELECT COUNT(*) FROM detalle_ordenes) AS filas`);
    assert.equal(recordset[0].filas, 0);
  });

  test('cada instalación genera una contraseña distinta', () => {
    const otra = require('../src/seguridad').generarClaveTemporal();
    assert.notEqual(otra, estado.claveTemporal);
  });
});

describe('Primer login del admin: cambio obligatorio', () => {
  test('entra con la temporal, pero sin módulos y marcado para cambiarla', async () => {
    const r = await admin('POST', '/api/auth/login', { usuario: 'admin', clave: estado.claveTemporal });
    assert.equal(r.status, 200);
    assert.equal(r.json.debe_cambiar_clave, true);
    assert.deepEqual(r.json.modulos, []);
  });

  test('con la temporal, toda la API responde 403 DEBE_CAMBIAR_CLAVE', async () => {
    for (const [metodo, ruta] of [['GET', '/api/datos'], ['GET', '/api/usuarios'], ['POST', '/api/ordenes']]) {
      const r = await admin(metodo, ruta, metodo === 'POST' ? {} : undefined);
      assert.equal(r.status, 403, `${metodo} ${ruta}`);
      assert.equal(r.json.codigo, 'DEBE_CAMBIAR_CLAVE', `${metodo} ${ruta}`);
    }
  });

  test('sí puede consultar quién es (para mostrar la pantalla de cambio)', async () => {
    const r = await admin('GET', '/api/auth/yo');
    assert.equal(r.status, 200);
    assert.equal(r.json.debe_cambiar_clave, true);
  });

  test('rechaza: contraseña actual incorrecta, débil, corta o igual a la actual', async () => {
    const casos = [
      [{ clave_actual: 'NoEsEsta123', clave_nueva: 'Valida2026' }, /actual no es correcta/],
      [{ clave_actual: estado.claveTemporal, clave_nueva: 'sololetras' }, /letras y números/],
      [{ clave_actual: estado.claveTemporal, clave_nueva: 'ab1' }, /al menos 8/],
      [{ clave_actual: estado.claveTemporal, clave_nueva: estado.claveTemporal }, /distinta de la actual/]
    ];
    for (const [cuerpo, mensaje] of casos) {
      const r = await admin('POST', '/api/auth/cambiar-clave', cuerpo);
      assert.equal(r.status, 400);
      assert.match(r.json.errores[0], mensaje);
    }
  });

  test('cambia la contraseña y recupera todos sus módulos', async () => {
    estado.claveAdmin = 'AdminTaller2026';
    const r = await admin('POST', '/api/auth/cambiar-clave',
      { clave_actual: estado.claveTemporal, clave_nueva: estado.claveAdmin });
    assert.equal(r.status, 200);
    assert.equal(r.json.debe_cambiar_clave, false);
    assert.deepEqual(r.json.modulos, ['registro', 'facturas', 'reportes', 'mecanicos', 'items', 'usuarios']);
    assert.equal((await admin('GET', '/api/datos')).status, 200);
  });

  test('la temporal deja de servir y la nueva entra sin pedir cambio', async () => {
    const vieja = await E.cliente()('POST', '/api/auth/login', { usuario: 'admin', clave: estado.claveTemporal });
    assert.equal(vieja.status, 401);
    const nueva = await E.cliente()('POST', '/api/auth/login', { usuario: 'admin', clave: estado.claveAdmin });
    assert.equal(nueva.status, 200);
    assert.equal(nueva.json.debe_cambiar_clave, false);
  });
});

describe('Gestión de contraseñas de los mecánicos (técnicos)', () => {
  test('el admin crea un técnico: su contraseña inicial queda temporal', async () => {
    const r = await admin('POST', '/api/usuarios',
      { usuario: 'mecanico1', nombre: 'Pedro Mecánico', rol: 'tecnico', clave: 'Inicial2026' });
    assert.equal(r.status, 201);
    assert.equal(r.json.debe_cambiar_clave, true);
    estado.idTecnico = r.json.id_usuario;
  });

  test('el técnico debe cambiarla en su primer login antes de registrar órdenes', async () => {
    const login = await tecnico('POST', '/api/auth/login', { usuario: 'mecanico1', clave: 'Inicial2026' });
    assert.equal(login.json.debe_cambiar_clave, true);
    assert.equal((await tecnico('GET', '/api/datos')).json.codigo, 'DEBE_CAMBIAR_CLAVE');

    const cambio = await tecnico('POST', '/api/auth/cambiar-clave',
      { clave_actual: 'Inicial2026', clave_nueva: 'Mecanico2026' });
    assert.equal(cambio.status, 200);
    assert.deepEqual(cambio.json.modulos, ['registro']);
    assert.equal((await tecnico('GET', '/api/datos')).status, 200);
  });

  test('el admin restablece la contraseña: el sistema genera una temporal', async () => {
    const r = await admin('POST', `/api/usuarios/${estado.idTecnico}/restablecer-clave`);
    assert.equal(r.status, 200);
    assert.equal(r.json.usuario, 'mecanico1');
    assert.match(r.json.clave_temporal, /^[A-Za-z0-9]{12}$/);
    estado.claveTecnicoTemporal = r.json.clave_temporal;

    const lista = await admin('GET', '/api/usuarios');
    assert.equal(lista.json.find(u => u.usuario === 'mecanico1').debe_cambiar_clave, true);
  });

  test('la sesión que el técnico ya tenía abierta queda bloqueada', async () => {
    const r = await tecnico('GET', '/api/datos');
    assert.equal(r.status, 403);
    assert.equal(r.json.codigo, 'DEBE_CAMBIAR_CLAVE');
  });

  test('la contraseña anterior ya no sirve; la temporal sí, y obliga a cambiarla', async () => {
    const vieja = await E.cliente()('POST', '/api/auth/login', { usuario: 'mecanico1', clave: 'Mecanico2026' });
    assert.equal(vieja.status, 401);

    const nuevo = E.cliente();
    const login = await nuevo('POST', '/api/auth/login', { usuario: 'mecanico1', clave: estado.claveTecnicoTemporal });
    assert.equal(login.status, 200);
    assert.equal(login.json.debe_cambiar_clave, true);
    const cambio = await nuevo('POST', '/api/auth/cambiar-clave',
      { clave_actual: estado.claveTecnicoTemporal, clave_nueva: 'Mecanico2027' });
    assert.equal(cambio.status, 200);
  });

  test('una contraseña puesta a mano por el admin también queda temporal', async () => {
    const r = await admin('PATCH', `/api/usuarios/${estado.idTecnico}`, { clave: 'Manual2026x' });
    assert.equal(r.status, 200);
    assert.equal(r.json.debe_cambiar_clave, true);
  });

  test('el admin no puede restablecer ni fijar su propia contraseña por esta vía', async () => {
    const yo = (await admin('GET', '/api/auth/yo')).json.id_usuario;
    assert.equal((await admin('POST', `/api/usuarios/${yo}/restablecer-clave`)).status, 400);
    assert.equal((await admin('PATCH', `/api/usuarios/${yo}`, { clave: 'OtraClave2026' })).status, 400);
  });

  test('restablecer un usuario que no existe responde 404', async () => {
    assert.equal((await admin('POST', '/api/usuarios/999999/restablecer-clave')).status, 404);
  });

  test('un técnico no puede gestionar contraseñas de otros', async () => {
    const t = E.cliente();
    await t('POST', '/api/auth/login', { usuario: 'mecanico1', clave: 'Manual2026x' });
    await t('POST', '/api/auth/cambiar-clave', { clave_actual: 'Manual2026x', clave_nueva: 'Mecanico2028' });
    estado.tecnicoAlDia = t;

    const adminId = (await admin('GET', '/api/auth/yo')).json.id_usuario;
    assert.equal((await t('POST', `/api/usuarios/${adminId}/restablecer-clave`)).status, 403);
    assert.equal((await t('GET', '/api/usuarios')).status, 403);
  });
});

describe('Roles en el registro de órdenes', () => {
  test('el técnico registra una orden; el precio sale del catálogo', async () => {
    const t = estado.tecnicoAlDia;
    const datos = await t('GET', '/api/datos');
    assert.equal(datos.json.detalle_ordenes.length, 0, 'el técnico no recibe el detalle');

    const r = await t('POST', '/api/ordenes', {
      bicicleta: { id_bicicleta: 'TEST-001', marca: 'Trek' },
      cliente_nuevo: { nombre: 'Ana', apellidos: 'Prueba', celular: '3001234567', correo: '' },
      id_mecanico: 1,
      fecha_ingreso: new Date().toLocaleDateString('en-CA'),
      lineas: [{ id_item: 1, cantidad: 1 }, { id_item: 2, cantidad: 2 }]
    });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.total, 25000 + 2 * 18000);
    estado.idOrden = r.json.id_orden;
  });

  test('el técnico no puede aprobar; el administrador sí', async () => {
    assert.equal((await estado.tecnicoAlDia('PATCH', `/api/ordenes/${estado.idOrden}/aprobar`)).status, 403);
    const r = await admin('PATCH', `/api/ordenes/${estado.idOrden}/aprobar`);
    assert.equal(r.status, 200);
    assert.equal(r.json.estado, 'En reparación');
  });

  test('el trigger descontó el stock del repuesto', async () => {
    const { recordset } = await E.db.consultar('SELECT cantidad_stock FROM items_servicio WHERE id_item = 2');
    assert.equal(recordset[0].cantidad_stock, 3);
  });
});

describe('Identidad del taller (tabla de una sola fila)', () => {
  const GUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
  const idEnBase = async () =>
    (await E.db.consultar('SELECT CAST(id_taller AS VARCHAR(36)) AS id FROM dbo.taller')).recordset;

  test('la instalación crea una sola fila con un GUID válido', async () => {
    const filas = await idEnBase();
    assert.equal(filas.length, 1);
    assert.match(filas[0].id, GUID);
    estado.idTaller = filas[0].id;
  });

  test('cualquier usuario con sesión lee el taller', async () => {
    const r = await estado.tecnicoAlDia('GET', '/api/taller');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { id_taller: estado.idTaller, nombre: 'Pedal Libre', ciudad: null });
    assert.equal((await E.cliente()('GET', '/api/taller')).status, 401, 'sin sesión no');
  });

  test('correr la preparación otra vez NO cambia el id ni agrega filas', async () => {
    E.ejecutarPreparacion();
    const filas = await idEnBase();
    assert.equal(filas.length, 1);
    assert.equal(filas[0].id, estado.idTaller);
  });

  test('la base impide una segunda fila', async () => {
    await assert.rejects(E.db.consultar("INSERT INTO dbo.taller (nombre) VALUES ('Otro')"), /PK_taller/);
    await assert.rejects(E.db.consultar("INSERT INTO dbo.taller (fila, nombre) VALUES (2, 'Otro')"), /CK_taller_una_fila/);
  });

  test('un mecánico no puede editar el taller', async () => {
    const r = await estado.tecnicoAlDia('PATCH', '/api/taller', { nombre: 'Hackeado' });
    assert.equal(r.status, 403);
    assert.equal((await admin('GET', '/api/taller')).json.nombre, 'Pedal Libre');
  });

  test('el admin cambia nombre y ciudad, pero no el id', async () => {
    const r = await admin('PATCH', '/api/taller', { nombre: '  Bicis del Sur  ', ciudad: 'Medellín' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { id_taller: estado.idTaller, nombre: 'Bicis del Sur', ciudad: 'Medellín' });

    const conId = await admin('PATCH', '/api/taller', { id_taller: '00000000-0000-0000-0000-000000000000' });
    assert.equal(conId.status, 400);
    assert.match(conId.json.errores[0], /no se puede cambiar/);
    const mezclado = await admin('PATCH', '/api/taller', { nombre: 'Otro', id_taller: '00000000-0000-0000-0000-000000000000' });
    assert.equal(mezclado.status, 400, 'tampoco colado junto a un cambio válido');
    assert.equal((await idEnBase())[0].id, estado.idTaller);
  });

  test('valida los datos y una ciudad vacía vuelve a quedar sin dato', async () => {
    assert.equal((await admin('PATCH', '/api/taller', { nombre: '   ' })).status, 400);
    assert.equal((await admin('PATCH', '/api/taller', { nombre: 'x'.repeat(101) })).status, 400);
    assert.equal((await admin('PATCH', '/api/taller', { ciudad: 'x'.repeat(61) })).status, 400);
    assert.equal((await admin('PATCH', '/api/taller', { telefono: '123' })).status, 400);
    assert.equal((await admin('PATCH', '/api/taller', {})).status, 400);
    const r = await admin('PATCH', '/api/taller', { ciudad: '' });
    assert.equal(r.status, 200);
    assert.equal(r.json.ciudad, null);
    assert.equal(r.json.nombre, 'Bicis del Sur', 'lo que no se envía no cambia');
  });
});

describe('Páginas y protección', () => {
  test('sirve la pantalla de cambio de contraseña y no expone el .env', async () => {
    const r = await E.cliente()('GET', '/cambiar-clave.html');
    assert.equal(r.status, 200);
    assert.equal((await E.cliente()('GET', '/server/.env')).status, 404);
    assert.equal((await E.cliente()('GET', '/.env')).status, 404);
  });

  test('la versión es pública y coincide con package.json', async () => {
    const r = await E.cliente()('GET', '/api/version');
    assert.equal(r.status, 200);
    assert.equal(r.json.numero, require('../package.json').version);
    assert.match(r.json.numero, /^\d+\.\d+\.\d+$/, 'formato MAYOR.MENOR.PARCHE');
    assert.ok(r.json.commit === null || /^[0-9a-f]{7}$/.test(r.json.commit), `commit: ${r.json.commit}`);
    for (const pagina of ['/', '/login.html', '/cambiar-clave.html']) {
      const html = await E.cliente()('GET', pagina);
      assert.match(html.json, /js\/version\.js/, `${pagina} debe cargar js/version.js`);
    }
  });

  test('sin sesión no se puede cambiar contraseña', async () => {
    const r = await E.cliente()('POST', '/api/auth/cambiar-clave', { clave_actual: 'x', clave_nueva: 'Valida2026' });
    assert.equal(r.status, 401);
  });
});
