// Pruebas unitarias del lector de CSV (no necesitan base de datos)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { leerCsv } = require('../src/csv');

const celdas = texto => leerCsv(texto).filas.map(f => f.celdas);

test('detecta punto y coma (Excel en español) y coma', () => {
  assert.equal(leerCsv('a;b;c\n1;2;3').separador, ';');
  assert.equal(leerCsv('a,b,c\n1,2,3').separador, ',');
  assert.deepEqual(celdas('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('respeta comillas: separadores, comillas dobles y saltos de línea dentro', () => {
  assert.deepEqual(celdas('nombre,desc\n"Cadena, 9 vel.","Dice ""hola"""'),
    [['nombre', 'desc'], ['Cadena, 9 vel.', 'Dice "hola"']]);
  const r = leerCsv('a;b\n"dos\nlíneas";x\nfin;y');
  assert.deepEqual(r.filas.map(f => f.celdas), [['a', 'b'], ['dos\nlíneas', 'x'], ['fin', 'y']]);
  assert.deepEqual(r.filas.map(f => f.linea), [1, 2, 4], 'el número de línea cuenta el salto interno');
});

test('quita el BOM de Excel, acepta CRLF y salta filas vacías', () => {
  assert.deepEqual(celdas('﻿nombre;tipo\r\nLavado;Mano de Obra\r\n\r\n;\r\n'),
    [['nombre', 'tipo'], ['Lavado', 'Mano de Obra']]);
});

test('conserva celdas vacías al final (mano de obra sin stock)', () => {
  assert.deepEqual(celdas('a;b;c\nLavado;35000;'), [['a', 'b', 'c'], ['Lavado', '35000', '']]);
});

test('comillas sin cerrar es un error claro', () => {
  assert.throws(() => leerCsv('a;b\n"abierta;x'), /comillas sin cerrar/);
});
