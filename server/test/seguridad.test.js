// Pruebas unitarias de contraseñas (no necesitan base de datos)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const seg = require('../src/seguridad');

test('generarClaveTemporal: 12 caracteres, letras y números, sin caracteres confusos', () => {
  const vistas = new Set();
  for (let i = 0; i < 300; i++) {
    const clave = seg.generarClaveTemporal();
    assert.match(clave, /^[A-Za-z0-9]{12}$/);
    assert.match(clave, /[A-Za-z]/);
    assert.match(clave, /\d/);
    assert.doesNotMatch(clave, /[0O1lI]/);
    assert.equal(seg.validarClaveNueva(clave), null, 'la temporal debe cumplir las reglas');
    vistas.add(clave);
  }
  assert.equal(vistas.size, 300, 'no deben repetirse');
});

test('validarClaveNueva: exige 8+ caracteres con letras y números', () => {
  assert.ok(seg.validarClaveNueva('corta1'));
  assert.ok(seg.validarClaveNueva('sololetras'));
  assert.ok(seg.validarClaveNueva('1234567890'));
  assert.ok(seg.validarClaveNueva(undefined));
  assert.ok(seg.validarClaveNueva('a1'.repeat(51)));
  assert.equal(seg.validarClaveNueva('Taller2026'), null);
});

test('hashClave / verificarClave: verifica la correcta y rechaza las demás', async () => {
  const hash = await seg.hashClave('Taller2026');
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await seg.verificarClave('Taller2026', hash), true);
  assert.equal(await seg.verificarClave('taller2026', hash), false);
  assert.equal(await seg.verificarClave('Taller2026', 'basura'), false);
  assert.notEqual(await seg.hashClave('Taller2026'), hash, 'cada hash lleva su propia sal');
});

test('datosPublicos: con clave temporal no expone módulos', () => {
  const base = { id_usuario: 1, usuario: 'admin', nombre: 'A', rol: 'administrador' };
  assert.deepEqual(seg.datosPublicos({ ...base, debe_cambiar_clave: true }).modulos, []);
  assert.equal(seg.datosPublicos({ ...base, debe_cambiar_clave: 1 }).debe_cambiar_clave, true);
  assert.deepEqual(seg.datosPublicos({ ...base, debe_cambiar_clave: false }).modulos,
    ['registro', 'facturas', 'reportes', 'mecanicos', 'items', 'usuarios']);
});
