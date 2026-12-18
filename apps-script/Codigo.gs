/**
 * Gastos Hormiga — receptor de movimientos bancarios
 * ---------------------------------------------------
 * Este programa vive en TU cuenta de Google, dentro de una hoja de cálculo.
 *  - Recibe las notificaciones de tus bancos que le envía MacroDroid desde tu Android.
 *  - (Opcional) Revisa cada 15 minutos los correos de tus bancos en Gmail.
 *  - Entiende el texto, saca fecha, monto, comercio, etc. y lo guarda en la hoja "Movimientos".
 *  - Entrega esos movimientos a la app Gastos Hormiga cuando le das "Sincronizar".
 *  - Guarda tus clasificaciones (hoja "Clasificaciones") para que el PC y el celular vean lo mismo.
 *
 * Instrucciones de instalación: docs/INSTALACION.md
 */

const CONFIG = {
  HOJA: 'Movimientos',
  HOJA_CLASIFICACIONES: 'Clasificaciones',
  HOJA_DESCARTADOS: 'Descartados',
  REVISAR_CORREOS: true,          // pon false si solo quieres usar las notificaciones
  REMITENTES: ['mensajeria@santander.cl', 'notificaciones@correo.bancoestado.cl'],
  ETIQUETA: 'gastos-hormiga-procesado',
  DIAS_HACIA_ATRAS: 30,           // la primera vez lee los correos del último mes
};

const COLUMNAS = ['id', 'recibido', 'fuente', 'banco', 'tipo', 'fecha', 'hora', 'monto', 'descripcion',
  'medio', 'intermediario', 'destino_nombre', 'destino_rut', 'destino_banco', 'destino_cuenta',
  'reconocido', 'duplicado_de', 'texto'];

/* =================== 1. Configuración inicial (ejecutar una vez) =================== */

function configurar() {
  const props = PropertiesService.getScriptProperties();
  let clave = props.getProperty('CLAVE');
  if (!clave) {
    clave = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('CLAVE', clave);
  }
  hoja_();
  if (CONFIG.REVISAR_CORREOS &&
      !ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'revisarCorreos')) {
    ScriptApp.newTrigger('revisarCorreos').timeBased().everyMinutes(15).create();
  }
  Logger.log('✅ Listo. Tu CLAVE SECRETA es:  ' + clave);
  Logger.log('Cópiala: la necesitarás en MacroDroid y en la app.');
}

/* =================== 1b. Prueba (ejecutar desde el editor) =================== *
 * Simula una notificación de compra de $1.234, como si la enviara MacroDroid.
 * Si aparece una fila nueva al final de "Movimientos", la hoja y el programa funcionan bien.
 */
function probar() {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave) { Logger.log('❌ No hay clave: ejecuta primero la función configurar.'); return; }
  const ahora = Utilities.formatDate(new Date(), 'America/Santiago', 'dd-MM-yyyy HH:mm:ss');
  const salida = doPost({ parameter: {
    clave, app: 'Santander CL', titulo: 'Santander',
    texto: 'El ' + ahora + ' se realizó una compra con tu Tarjeta de Débito terminada en 0000 en PRUEBA GASTOS HORMIGA por $1.234.',
  } });
  Logger.log('Respuesta: ' + salida.getContent());
  Logger.log('Hoja usada: ' + SpreadsheetApp.getActiveSpreadsheet().getName() + ' → pestaña "' + CONFIG.HOJA + '"');
  Logger.log('Clave (primeros 4 caracteres, para compararla con MacroDroid): ' + clave.slice(0, 4) + '…');
}

/* =================== 2. Recibir notificaciones (MacroDroid) =================== */

function doPost(e) {
  const p = leerParametros_(e);
  if (!claveValida_(p.clave)) {
    console.log('Envío rechazado: clave incorrecta o vacía. Parámetros recibidos: ' + Object.keys(p).join(', '));
    return json_({ ok: false, error: 'Clave incorrecta' });
  }
  if (p.accion === 'guardar') return json_({ ok: true, guardados: guardarClasificaciones_(p.registros || []) });

  const texto = [p.titulo, p.texto].filter(Boolean).join('. ');
  console.log('Notificación recibida. app="' + (p.app || '') + '", título="' + (p.titulo || '') + '", largo del texto=' + String(p.texto || '').length);
  try {
    const banco = detectarBanco(p.app || texto);
    const mov = parsearMovimiento(texto, banco, 'notificacion');
    if (!mov) {
      anotarDescartado_('notificacion', p.app, texto);
      console.log('Resultado: descartado (no parece un movimiento). Ver pestaña Descartados.');
      return json_({ ok: true, guardado: 'descartado' });
    }
    const resultado = guardar_(mov);
    console.log('Resultado: ' + resultado + ' — ' + mov.tipo + ' $' + mov.monto + ' (' + mov.banco + ')');
    return json_({ ok: true, guardado: resultado, movimiento: mov });
  } catch (err) {
    console.error('Error al guardar: ' + err);
    anotarDescartado_('error', p.app, 'ERROR: ' + err + ' | ' + texto);
    return json_({ ok: false, error: String(err) });
  }
}

/* =================== 3. Entregar movimientos a la app =================== */

function doGet(e) {
  const p = leerParametros_(e);
  if (!claveValida_(p.clave)) return json_({ ok: false, error: 'Clave incorrecta' });
  const filas = hoja_().getDataRange().getValues();
  const cab = filas.shift();
  const movimientos = filas
    .map(f => Object.fromEntries(cab.map((c, i) => [c, f[i]])))
    .filter(m => !m.duplicado_de)
    .map(m => Object.assign(m, {
      fecha: textoFecha_(m.fecha),
      hora: textoHora_(m.hora),
      recibido: m.recibido instanceof Date ? m.recibido.toISOString() : String(m.recibido),
      monto: Number(m.monto),
      destino_cuenta: String(m.destino_cuenta || ''),
      reconocido: m.reconocido === true || m.reconocido === 'TRUE',
    }));
  return json_({ ok: true, movimientos, clasificaciones: leerClasificaciones_() });
}

/* =================== 3b. Clasificaciones compartidas entre dispositivos =================== *
 * Cada fila: id del movimiento, cuándo se cambió (milisegundos) y los datos en JSON.
 * Si dos dispositivos cambian lo mismo, gana el cambio más reciente.
 */

function hojaClasificaciones_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let h = ss.getSheetByName(CONFIG.HOJA_CLASIFICACIONES);
  if (!h) {
    h = ss.insertSheet(CONFIG.HOJA_CLASIFICACIONES);
    h.getRange('A:A').setNumberFormat('@');
    h.appendRow(['id', 'actualizado', 'datos']);
    h.setFrozenRows(1);
  }
  return h;
}

function leerClasificaciones_() {
  const filas = hojaClasificaciones_().getDataRange().getValues();
  filas.shift();
  return filas.filter(f => f[0] !== '').map(f => {
    let datos = {};
    try { datos = JSON.parse(f[2] || '{}'); } catch (_) { /* fila dañada: se ignora */ }
    return { id: String(f[0]), actualizado: Number(f[1]) || 0, datos };
  });
}

function guardarClasificaciones_(registros) {
  // Si llegan varias versiones del mismo id, se queda la más reciente.
  const unicos = new Map();
  (Array.isArray(registros) ? registros : []).forEach(r => {
    if (!r || !r.id) return;
    const id = String(r.id), act = Number(r.actualizado) || 0;
    if (!unicos.has(id) || unicos.get(id).actualizado < act) unicos.set(id, { id, actualizado: act, datos: r.datos || {} });
  });
  if (!unicos.size) return 0;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const h = hojaClasificaciones_();
    const filas = h.getDataRange().getValues();
    const fila = new Map();
    filas.forEach((f, i) => { if (i > 0) fila.set(String(f[0]), { n: i + 1, act: Number(f[1]) || 0 }); });
    const nuevas = [];
    let guardados = 0;
    unicos.forEach(r => {
      const valores = [r.id, r.actualizado, JSON.stringify(r.datos)];
      const existe = fila.get(r.id);
      if (!existe) { nuevas.push(valores); guardados++; }
      else if (r.actualizado > existe.act) { h.getRange(existe.n, 1, 1, 3).setValues([valores]); guardados++; }
    });
    if (nuevas.length) h.getRange(h.getLastRow() + 1, 1, nuevas.length, 3).setValues(nuevas);
    return guardados;
  } finally {
    lock.releaseLock();
  }
}

/* =================== 4. Revisar correos de Gmail =================== */

function revisarCorreos() {
  const etiqueta = GmailApp.getUserLabelByName(CONFIG.ETIQUETA) || GmailApp.createLabel(CONFIG.ETIQUETA);
  const consulta = '(' + CONFIG.REMITENTES.map(r => 'from:' + r).join(' OR ') + ')' +
    ' -label:' + CONFIG.ETIQUETA + ' newer_than:' + CONFIG.DIAS_HACIA_ATRAS + 'd';
  GmailApp.search(consulta, 0, 50).forEach(hilo => {
    hilo.getMessages().forEach(msg => {
      const texto = msg.getSubject() + '. ' + msg.getPlainBody();
      const mov = parsearMovimiento(texto, detectarBanco(msg.getFrom()), 'correo');
      if (!mov) { if (/\$/.test(texto)) anotarDescartado_('correo', msg.getFrom(), msg.getSubject()); return; }
      if (!mov.fecha) mov.fecha = Utilities.formatDate(msg.getDate(), 'America/Santiago', 'yyyy-MM-dd');
      mov.clave += '|' + msg.getId();
      guardar_(mov);
    });
    hilo.addLabel(etiqueta);
  });
}

/* =================== Guardado y utilidades =================== */

function guardar_(mov) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const h = hoja_();
    const filas = h.getDataRange().getValues();
    const cab = filas.shift();
    const col = n => cab.indexOf(n);
    const id = hash_(mov.clave);
    if (filas.some(f => f[col('id')] === id)) return 'repetido';

    // El mismo movimiento puede llegar por notificación Y por correo: se guarda, pero marcado como duplicado.
    const yaUsados = new Set(filas.map(f => f[col('duplicado_de')]).filter(Boolean));
    const gemelo = filas.find(f =>
      f[col('fuente')] !== mov.fuente && !f[col('duplicado_de')] && !yaUsados.has(f[col('id')]) &&
      f[col('banco')] === mov.banco && f[col('tipo')] === mov.tipo &&
      textoFecha_(f[col('fecha')]) === mov.fecha && Number(f[col('monto')]) === mov.monto);

    const d = mov.destino || {};
    // Si el gemelo (p. ej. la notificación) no sabía a quién fue y este (el correo) sí, se completa el gemelo.
    if (gemelo && d.nombre && !gemelo[col('destino_nombre')]) {
      const fila = filas.indexOf(gemelo) + 2;
      const poner = (c, v) => { if (v) h.getRange(fila, col(c) + 1, 1, 1).setValues([[/^[\d\-:/.]+$/.test(v) ? "'" + v : v]]); };
      poner('descripcion', mov.descripcion); poner('destino_nombre', d.nombre); poner('destino_rut', d.rut);
      poner('destino_banco', d.banco); poner('destino_cuenta', d.cuenta);
    }
    const valores = {
      id, recibido: new Date(), fuente: mov.fuente, banco: mov.banco, tipo: mov.tipo,
      fecha: mov.fecha, hora: mov.hora, monto: mov.monto, descripcion: mov.descripcion,
      medio: mov.medio, intermediario: mov.intermediario,
      destino_nombre: d.nombre, destino_rut: d.rut, destino_banco: d.banco, destino_cuenta: d.cuenta,
      reconocido: mov.reconocido, duplicado_de: gemelo ? gemelo[col('id')] : '', texto: mov.texto,
    };
    // Se guarda todo como texto (con ' al inicio) para que Sheets no cambie fechas ni números de cuenta.
    h.appendRow(cab.map(c => {
      const v = valores[c];
      if (v === undefined || v === null) return '';
      return typeof v === 'string' && /^[\d\-:/.]+$/.test(v) ? "'" + v : v;
    }));
    return gemelo ? 'duplicado' : 'nuevo';
  } finally {
    lock.releaseLock();
  }
}

// Mensajes que no se guardaron como movimiento (publicidad, avisos sin monto…), para poder revisarlos.
function anotarDescartado_(fuente, origen, texto) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let h = ss.getSheetByName(CONFIG.HOJA_DESCARTADOS);
    if (!h) { h = ss.insertSheet(CONFIG.HOJA_DESCARTADOS); h.appendRow(['recibido', 'fuente', 'origen', 'texto']); h.setFrozenRows(1); }
    h.appendRow([new Date(), fuente, String(origen || ''), String(texto || '').slice(0, 500)]);
  } catch (_) { /* nunca debe impedir lo demás */ }
}

function hoja_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let h = ss.getSheetByName(CONFIG.HOJA);
  if (!h) {
    h = ss.insertSheet(CONFIG.HOJA);
    h.appendRow(COLUMNAS);
    h.setFrozenRows(1);
  }
  return h;
}

function leerParametros_(e) {
  // Nombres de parámetros sin espacios ni mayúsculas (por si en MacroDroid quedó "Clave " en vez de "clave").
  const p = {};
  Object.entries((e && e.parameter) || {}).forEach(([k, v]) => { p[String(k).trim().toLowerCase()] = v; });
  if (e && e.postData && (/json/.test(e.postData.type) || /^\s*\{/.test(e.postData.contents || ''))) {
    try { Object.assign(p, JSON.parse(e.postData.contents)); } catch (_) { /* ignorar */ }
  }
  return p;
}

function claveValida_(c) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  // Se ignoran espacios o saltos de línea accidentales al copiar y pegar la clave.
  return !!clave && String(c || '').trim() === clave;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)
    .slice(0, 8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function textoFecha_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'America/Santiago', 'yyyy-MM-dd') : String(v || '');
}
function textoHora_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'America/Santiago', 'HH:mm:ss') : String(v || '');
}

/* =================== LECTOR DE TEXTOS DE LOS BANCOS =================== *
 * Cada formato conocido tiene su "molde". Si llega un texto que no calza con
 * ninguno, se guarda igual (si tiene monto) marcado como no reconocido, para
 * que la app te pregunte qué es.
 */

function detectarBanco(s) {
  s = String(s || '').toLowerCase();
  if (s.includes('santander')) return 'Santander';
  if (/banco ?estado/.test(s)) return 'BancoEstado';
  return 'Otro';
}

const INTERMEDIARIOS = {
  MERPAGO: 'Mercado Pago', MERCADOPAGO: 'Mercado Pago', MP: 'Mercado Pago',
  SUMUP: 'SumUp', TUU: 'Tuu', PAYU: 'PayU', FLOW: 'Flow', KHIPU: 'Khipu',
  GETNET: 'Getnet', DLO: 'dLocal', PAYPAL: 'PayPal', WEBPAY: 'Webpay',
};

function limpiarComercio(s) {
  let nombre = String(s || '').trim().replace(/\s+CL$/i, '').trim();
  let intermediario = '';
  const m = nombre.match(/^([A-Z]+)\s*\*\s*(.+)$/i);
  if (m && INTERMEDIARIOS[m[1].toUpperCase()]) {
    intermediario = INTERMEDIARIOS[m[1].toUpperCase()];
    nombre = m[2].trim();
  }
  return { nombre, intermediario };
}

const MOLDES = [
  { // BancoEstado — compra con tarjeta (correo). Ej: "Se ha realizado compra e-commerce por $ 13.180 en COMERCIO asociado a su tarjeta de Débito terminada en **** 1234 el día 20/11/2026 a las 08:50 hrs."
    re: /compra( [\w-]+)? por \$ ?([\d.]+) en (.+?) asociad[oa] a su tarjeta de (\S+)(?: terminada en [*\s]*(\d{4})?)?.*?el d[ií]a (\d{2})\/(\d{2})\/(\d{4})(?: a las (\d{1,2}:\d{2}(?::\d{2})?))?/i,
    armar: m => {
      const c = limpiarComercio(m[3]);
      return {
        tipo: 'compra', monto: monto_(m[2]), descripcion: c.nombre, intermediario: c.intermediario,
        medio: 'Tarjeta de ' + m[4] + (m[1] ? ' (' + m[1].trim() + ')' : ''),
        fecha: fecha_(m[6], m[7], m[8]), hora: m[9] || '',
      };
    },
  },
  { // BancoEstado — transferencia enviada (notificación). Ej: "con fecha 27/11/2026 18:52:12 has realizado una transferencia a NOMBRE por $300.000 a su Cuenta Corriente 12345678 de Banco Santander."
    re: /con fecha (\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}:\d{2}(?::\d{2})?) has realizado una transferencia a (.+?) por \$ ?([\d.]+)(?: a su (.+?) (\d+) de (.+?))?\.?$/i,
    armar: m => ({
      tipo: 'transferencia_salida', monto: monto_(m[6]), descripcion: 'Transferencia a ' + m[5],
      fecha: fecha_(m[1], m[2], m[3]), hora: m[4], medio: 'Transferencia',
      destino: { nombre: m[5], cuenta: m[8] || '', banco: m[9] || '', tipoCuenta: m[7] || '' },
    }),
  },
  { // Santander — transferencia recibida (notificación). Ej: "El 27-11-2026 18:52:12 se realizó una Transferencia hacia tu cuenta 000012345678 por $ 300.000."
    re: /El (\d{2})-(\d{2})-(\d{4}) (\d{1,2}:\d{2}(?::\d{2})?) se realiz[oó] una Transferencia hacia tu cuenta (\d+) por \$ ?([\d.]+)/i,
    armar: m => ({
      tipo: 'transferencia_entrada', monto: monto_(m[6]), descripcion: 'Transferencia recibida',
      fecha: fecha_(m[1], m[2], m[3]), hora: m[4], medio: 'Transferencia',
      destino: { cuenta: m[5], banco: 'Santander' },
    }),
  },
  { // Santander — transferencia enviada (notificación). Ej: "El 17-12-2026 14:18:39 se realizó una Transferencia desde tu cuenta 000012345678 por $ 11.426."
    // Santander no dice a quién: puede ser un pago (cuentas, botón de pago) o una transferencia a otra persona.
    re: /El (\d{2})-(\d{2})-(\d{4}) (\d{1,2}:\d{2}(?::\d{2})?) se realiz[oó] una Transferencia desde tu cuenta (\d+) por \$ ?([\d.]+)/i,
    armar: m => ({
      tipo: 'transferencia_salida', monto: monto_(m[6]), descripcion: 'Transferencia enviada (Santander no indica a quién)',
      fecha: fecha_(m[1], m[2], m[3]), hora: m[4], medio: 'Transferencia', origenCuenta: m[5],
    }),
  },
  { // Santander — compra con tarjeta (notificación). Ej: "El 27-11-2026 19:17 se realizó una compra con tu Tarjeta de Débito terminada en 1234 en MERPAGO*COMERCIO Las Condes CL por $3.400."
    re: /El (\d{2})-(\d{2})-(\d{4}) (\d{1,2}:\d{2}(?::\d{2})?) se realiz[oó] una compra con tu Tarjeta de (\S+)(?: terminada en (\d{4}))? en (.+?) por \$ ?([\d.]+)/i,
    armar: m => {
      const c = limpiarComercio(m[7]);
      return {
        tipo: 'compra', monto: monto_(m[8]), descripcion: c.nombre, intermediario: c.intermediario,
        medio: 'Tarjeta de ' + m[5], fecha: fecha_(m[1], m[2], m[3]), hora: m[4],
      };
    },
  },
  { // Santander — comprobante de transferencia (correo). Tolera etiquetas con o sin ":" y en distinto orden.
    re: /transferencia realizada el (\d{2})\/(\d{2})\/(\d{4}).*?Monto transferido:? \$ ?([\d.]+)/i,
    armar: m => {
      const destino = (m.input.split(/Datos de destino:?/i)[1] || '');
      const campo = re => { const x = destino.match(re); return x ? x[1].trim() : ''; };
      const FIN = '(?= RUT\\b| Banco\\b| Tipo de cuenta| N\\S* de cuenta| E-?mail|$)';
      const nombre = campo(new RegExp('Nombre:? (.+?)' + FIN, 'i'));
      return {
        tipo: 'transferencia_salida', monto: monto_(m[4]),
        descripcion: nombre ? 'Transferencia a ' + nombre : 'Transferencia enviada',
        fecha: fecha_(m[1], m[2], m[3]), hora: '', medio: 'Transferencia',
        destino: {
          nombre, rut: campo(/RUT:? ([\dkK.\-]+)/i),
          banco: campo(new RegExp('Banco:? (.+?)' + FIN, 'i')),
          tipoCuenta: campo(new RegExp('Tipo de cuenta:? (.+?)' + FIN, 'i')),
          cuenta: campo(/N\S* de cuenta:? ([\d\-]+)/i),
        },
      };
    },
  },
];

/** Convierte el texto de una notificación o correo en un movimiento. Devuelve null si no hay monto. */
function parsearMovimiento(textoOriginal, banco, fuente) {
  // Se quita el texto legal del final de los correos (habla de "depósitos" y confundía al lector).
  const texto = normalizar_(textoOriginal)
    .replace(/Inf[oó]rmese sobre (la garant[ií]a estatal|las entidades autorizadas).*$/i, '')
    .replace(/Antes de imprimir este correo.*$/i, '').trim();
  let mov = null;
  for (const molde of MOLDES) {
    const m = texto.match(molde.re);
    if (m) { mov = Object.assign({ reconocido: true }, molde.armar(m)); break; }
  }
  if (!mov) mov = generico_(texto);
  if (!mov || !mov.monto) return null;

  mov.banco = banco;
  mov.fuente = fuente;
  mov.texto = texto.slice(0, 1000);
  mov.destino = mov.destino || {};
  mov.clave = [fuente, banco, mov.tipo, mov.fecha, mov.hora, mov.monto, mov.descripcion].join('|');
  if (!mov.reconocido) mov.clave += '|' + texto.slice(0, 200);
  return mov;
}

// Frases que indican un movimiento real (compra, transferencia, cargo, abono…).
const FRASES_MOVIMIENTO = /(se ha realizado|se realiz[oó]|has realizado|realizaste|has recibido|recibiste|te transfiri|compra (aprobada|realizada)|transferencia (realizada|recibida|exitosa)|comprobante de|cargo (en|a) tu|abono (en|a) tu|giro (en|de)|pago (realizado|exitoso|aprobado))/i;
// Palabras típicas de publicidad y boletines del banco.
const FRASES_PUBLICIDAD = /(tips?\b|consejos?|salud financiera|promoci[oó]n|oferta|descuento|beneficio|sorteo|concurso|gana\b|participa|cyber|black friday|cuotas sin inter[eé]s|aprovecha|newsletter|bolet[ií]n|desuscrib|dejar de recibir)/i;

function generico_(texto) {
  // Un mensaje desconocido solo se guarda si parece un movimiento real y no una publicidad.
  if (!FRASES_MOVIMIENTO.test(texto) || FRASES_PUBLICIDAD.test(texto)) return null;
  const montoM = texto.match(/\$ ?(\d{1,3}(?:\.\d{3})+|\d+)/);
  if (!montoM) return null;
  const f = texto.match(/(\d{2})[\/-](\d{2})[\/-](\d{4})/);
  const h = texto.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
  let tipo = 'otro';
  if (/transferencia/i.test(texto)) {
    // Ante la duda, salida (queda como gasto por clasificar, nunca como ingreso falso).
    const salida = /desde tu cuenta|has realizado|realizaste|transferiste|enviaste|transferencia realizada|monto transferido|datos de destino/i.test(texto);
    const entrada = /hacia tu cuenta|has recibido|recibiste|te transfiri|transferencia recibida|abono en tu cuenta/i.test(texto);
    tipo = entrada && !salida ? 'transferencia_entrada' : 'transferencia_salida';
  } else if (/compra|pago|cargo|giro/i.test(texto)) {
    tipo = 'compra';
  }
  const comercio = texto.match(/ en (.+?)(?: asociad| con | el (?:d[ií]a )?\d| el d[ií]a| a las|\. |\.$|$)/i);
  const c = limpiarComercio(comercio ? comercio[1] : '');
  return {
    reconocido: false, tipo, monto: monto_(montoM[1]),
    fecha: f ? fecha_(f[1], f[2], f[3]) : '', hora: h ? h[1] : '',
    descripcion: c.nombre || texto.slice(0, 60), intermediario: c.intermediario, medio: '',
  };
}

function normalizar_(t) {
  return String(t || '').replace(/[ ​]/g, ' ').replace(/\s+/g, ' ').trim();
}
function monto_(s) { return parseInt(String(s).replace(/\D/g, ''), 10) || 0; }
function fecha_(d, m, y) { return y + '-' + m + '-' + d; }

/* Exportar para pruebas en Node (no afecta a Google Apps Script). */
if (typeof module !== 'undefined') module.exports = { parsearMovimiento, detectarBanco, limpiarComercio, doGet, doPost, configurar, probar, revisarCorreos };
