// Simulación mínima de Google Apps Script (hojas, bloqueo, propiedades, respuestas)
// para probar apps-script/Codigo.gs sin una cuenta de Google.
const crypto = require('crypto');

class HojaFalsa {
  constructor() { this.filas = []; }
  limpiar(v) { return typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v; }
  appendRow(fila) { this.filas.push(fila.map(v => this.limpiar(v))); }
  getDataRange() { return { getValues: () => this.filas.map(f => [...f]) }; }
  getLastRow() { return this.filas.length; }
  setFrozenRows() {}
  getRange(fila, col, nFilas, nCols) {
    if (typeof fila === 'string') return { setNumberFormat() {} };
    return {
      setValues: valores => {
        for (let i = 0; i < (nFilas || 1); i++) {
          const destino = this.filas[fila - 1 + i] || (this.filas[fila - 1 + i] = []);
          for (let j = 0; j < (nCols || 1); j++) destino[col - 1 + j] = this.limpiar(valores[i][j]);
        }
      },
      setNumberFormat() {},
    };
  }
}

function instalar(globalObj = global) {
  const hojas = {};
  const props = {};
  globalObj.SpreadsheetApp = {
    getActiveSpreadsheet: () => ({
      getName: () => 'Gastos Hormiga',
      getSheetByName: n => hojas[n] || null,
      insertSheet: n => (hojas[n] = new HojaFalsa()),
    }),
  };
  globalObj.PropertiesService = {
    getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }),
  };
  globalObj.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  globalObj.ContentService = {
    MimeType: { JSON: 'json' },
    createTextOutput: texto => ({ texto, setMimeType() { return this; }, getContent() { return texto; } }),
  };
  globalObj.Utilities = {
    getUuid: () => crypto.randomUUID(),
    DigestAlgorithm: { SHA_256: 'sha256' },
    computeDigest: (_, s) => [...crypto.createHash('sha256').update(s).digest()].map(b => (b > 127 ? b - 256 : b)),
    formatDate: (d, _tz, formato) => formato === 'dd-MM-yyyy HH:mm:ss' ? '17-12-2026 15:00:00' : d.toISOString(),
  };
  globalObj.ScriptApp = { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) };
  globalObj.Logger = { log() {} };
  return { hojas, props };
}

module.exports = { instalar };
