// Pruebas del programa de Google con una simulación de Apps Script. Ejecutar: node tests/apps-script.test.js
const assert = require('assert');
const { instalar } = require('./google-falso');
const { hojas, props } = instalar();
const gs = require('../apps-script/Codigo.gs');

gs.configurar();
const clave = props.CLAVE;
const get = p => JSON.parse(gs.doGet({ parameter: p }).texto);
const post = (parametros, cuerpo) => JSON.parse(gs.doPost({
  parameter: parametros || {},
  postData: cuerpo ? { type: 'text/plain', contents: JSON.stringify(cuerpo) } : undefined,
}).texto);

// Clave incorrecta
assert.strictEqual(get({ clave: 'mala' }).ok, false);
assert.strictEqual(post({ clave: 'mala', texto: 'x' }).ok, false);

// Nombre de parámetro con espacio o mayúscula: se acepta
assert.strictEqual(post({ 'Clave ': clave, app: 'Santander', texto: 'hola' }).guardado, 'descartado');

// Clave con espacios accidentales: se acepta
assert.strictEqual(get({ clave: ' ' + clave + ' \n' }).ok, true);

// Notificación de MacroDroid (parámetros en la URL)
const notif = { clave, app: 'Santander', titulo: 'Santander', texto: 'El 27-11-2026 19:17 se realizó una compra con tu Tarjeta de Débito terminada en 1234 en MERPAGO*MITERRUNO Las Condes CL por $3.400.' };
assert.strictEqual(post(notif).guardado, 'nuevo');
assert.strictEqual(post(notif).guardado, 'repetido');
// Publicidad: se ignora
assert.strictEqual(post({ clave, app: 'Santander', titulo: 'Tips', texto: 'Tips para tu salud financiera: ahorra $40.000' }).guardado, 'descartado');
assert.strictEqual(hojas.Descartados.filas.length, 3);
assert.match(hojas.Descartados.filas[2][3], /salud financiera/);

let r = get({ clave });
assert.strictEqual(r.movimientos.length, 1);
assert.strictEqual(r.movimientos[0].monto, 3400);
assert.deepStrictEqual(r.clasificaciones, []);
const idMov = 'b' + r.movimientos[0].id;
console.log('✔ Notificaciones, repetidos y publicidad');

// Clasificaciones: guardar (JSON enviado como texto, como lo hace la app)
r = post(null, { clave, accion: 'guardar', registros: [
  { id: idMov, actualizado: 1000, datos: { cat: 'hormiga', tipo: 'gasto', nota: 'Pan' } },
  { id: '__reglas__', actualizado: 1000, datos: { reglas: [{ texto: 'miterruno', cat: 'hormiga' }] } },
] });
assert.strictEqual(r.guardados, 2);
// Un cambio más antiguo no pisa uno más nuevo
assert.strictEqual(post(null, { clave, accion: 'guardar', registros: [{ id: idMov, actualizado: 500, datos: { cat: 'gusto' } }] }).guardados, 0);
// Un cambio más nuevo sí lo reemplaza; duplicados en el mismo envío se quedan con el más nuevo
assert.strictEqual(post(null, { clave, accion: 'guardar', registros: [
  { id: idMov, actualizado: 2000, datos: { cat: 'necesario', tipo: 'gasto' } },
  { id: idMov, actualizado: 3000, datos: { cat: 'gusto', tipo: 'gasto', nota: 'Torta' } },
] }).guardados, 1);

r = get({ clave });
const c = Object.fromEntries(r.clasificaciones.map(x => [x.id, x]));
assert.strictEqual(c[idMov].actualizado, 3000);
assert.deepStrictEqual(c[idMov].datos, { cat: 'gusto', tipo: 'gasto', nota: 'Torta' });
assert.strictEqual(c.__reglas__.datos.reglas[0].texto, 'miterruno');
assert.strictEqual(hojas.Clasificaciones.filas.length, 3);
console.log('✔ Clasificaciones: guardar, gana el más reciente, sin duplicar filas');
// Función de prueba desde el editor
const antes = hojas.Movimientos.filas.length;
gs.probar();
assert.strictEqual(hojas.Movimientos.filas.length, antes + 1);
assert.match(hojas.Movimientos.filas.at(-1).join(' '), /PRUEBA GASTOS HORMIGA/);
console.log('✔ Función probar() agrega una compra de prueba');

// La notificación (sin nombre) se completa con el nombre del correo que llega después
post({ clave, app: 'Santander CL', titulo: 'Santander', texto: 'El 16-12-2026 10:00:00 se realizó una Transferencia desde tu cuenta 000012345678 por $ 154.000.' });
const correo = 'Comprobante de transferencia. Te enviamos el detalle de la transferencia realizada el 16/12/2026. Monto transferido $ 154.000 Datos de destino Nombre Academia de Ingles RUT 76.543.210-K Banco Banco de Chile Tipo de cuenta Cuenta Corriente Nº de cuenta 0-000-98-76543-2 Infórmese sobre la garantía estatal de los depósitos en su banco';
global.GmailApp = {
  getUserLabelByName: () => null, createLabel: () => ({}),
  search: () => [{ addLabel() {}, getMessages: () => [{ getSubject: () => 'Comprobante', getPlainBody: () => correo, getFrom: () => 'mensajeria@santander.cl', getId: () => 'm1', getDate: () => new Date() }] }],
};
gs.revisarCorreos();
const visibles = get({ clave }).movimientos.filter(m => m.monto === 154000);
assert.strictEqual(visibles.length, 1, 'el pago debe aparecer una sola vez');
assert.strictEqual(visibles[0].tipo, 'transferencia_salida');
assert.strictEqual(visibles[0].descripcion, 'Transferencia a Academia de Ingles');
assert.strictEqual(visibles[0].destino_nombre, 'Academia de Ingles');
console.log('✔ Notificación + correo del mismo pago: una sola vez, con el nombre del destinatario');
console.log('\nTodo correcto');
