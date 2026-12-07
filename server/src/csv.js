// Lector de CSV sencillo (RFC 4180): comillas, comillas dobles escapadas ("")
// y saltos de línea dentro de comillas. Detecta el separador: ";" (Excel en
// español) o ",". Quita la marca BOM que agrega Excel al guardar en UTF-8.

function detectarSeparador(primeraLinea) {
  const puntoComa = (primeraLinea.match(/;/g) || []).length;
  const comas = (primeraLinea.match(/,/g) || []).length;
  return puntoComa >= comas && puntoComa > 0 ? ';' : ',';
}

// Devuelve { separador, filas: [{ linea, celdas: [...] }] } sin las filas vacías
function leerCsv(texto) {
  const contenido = String(texto ?? '').replace(/^﻿/, '');
  const primeraLinea = contenido.split(/\r?\n/, 1)[0] || '';
  const separador = detectarSeparador(primeraLinea);

  const filas = [];
  let celdas = [];
  let celda = '';
  let entreComillas = false;
  let linea = 1;
  let lineaInicio = 1;

  const cerrarCelda = () => { celdas.push(celda); celda = ''; };
  const cerrarFila = () => {
    cerrarCelda();
    if (celdas.some(c => c.trim() !== '')) filas.push({ linea: lineaInicio, celdas });
    celdas = [];
    lineaInicio = linea;
  };

  for (let i = 0; i < contenido.length; i++) {
    const ch = contenido[i];
    if (entreComillas) {
      if (ch === '"') {
        if (contenido[i + 1] === '"') { celda += '"'; i++; }
        else entreComillas = false;
      } else {
        if (ch === '\n') linea++;
        celda += ch;
      }
    } else if (ch === '"' && celda.trim() === '') {
      celda = '';
      entreComillas = true;
    } else if (ch === separador) {
      cerrarCelda();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && contenido[i + 1] === '\n') i++;
      linea++;
      cerrarFila();
    } else {
      celda += ch;
    }
  }
  if (entreComillas) throw new Error('El archivo tiene unas comillas sin cerrar.');
  if (celda !== '' || celdas.length) cerrarFila();

  return { separador, filas };
}

module.exports = { leerCsv };
