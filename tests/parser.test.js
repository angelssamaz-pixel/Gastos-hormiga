// Pruebas del lector de mensajes bancarios. Ejecutar: node tests/parser.test.js
// Todos los datos personales de estos ejemplos son inventados.
const assert = require('assert');
const { parsearMovimiento, detectarBanco } = require('../apps-script/Codigo.gs');

const casos = [
  {
    nombre: 'BancoEstado — compra e-commerce (correo)',
    texto: `Notificación de compra - BancoEstado. NOMBRE APELLIDO
Se ha realizado compra e-commerce por $ 13.180 en MERPAGO*MERCADOLIBRE Las Condes CL asociado a su tarjeta de Débito terminada en **** 1234 el día 20/11/2026 a las 08:50 hrs.
Este es un correo electrónico generado automáticamente.`,
    banco: 'BancoEstado', fuente: 'correo',
    esperado: { tipo: 'compra', monto: 13180, fecha: '2026-11-20', hora: '08:50', descripcion: 'MERCADOLIBRE Las Condes', intermediario: 'Mercado Pago', reconocido: true },
  },
  {
    nombre: 'BancoEstado — transferencia enviada (notificación)',
    texto: 'Transferencia. Estimado(a) NOMBRE APELLIDO, te informamos que con fecha 27/11/2026 18:52:12 has realizado una transferencia a Nombre Apellido por $300.000 a su Cuenta Corriente 12345678 de Banco Santander.',
    banco: 'BancoEstado', fuente: 'notificacion',
    esperado: { tipo: 'transferencia_salida', monto: 300000, fecha: '2026-11-27', hora: '18:52:12', destino: { nombre: 'Nombre Apellido', cuenta: '12345678', banco: 'Banco Santander', tipoCuenta: 'Cuenta Corriente' } },
  },
  {
    nombre: 'Santander — transferencia recibida (notificación)',
    texto: 'Santander. El 27-11-2026 18:52:12 se realizó una Transferencia hacia tu cuenta 000012345678 por $ 300.000. Saludos',
    banco: 'Santander', fuente: 'notificacion',
    esperado: { tipo: 'transferencia_entrada', monto: 300000, fecha: '2026-11-27', hora: '18:52:12', destino: { cuenta: '000012345678', banco: 'Santander' } },
  },
  {
    nombre: 'Santander — comprobante de transferencia (correo)',
    texto: `Comprobante
Transferencia de fondos
Estimado(a) NOMBRE APELLIDO:
Te enviamos el detalle de la transferencia realizada el 20/11/2026.
Monto transferido
$ 154.000
Datos de origen
Tipo de cuenta
Cuenta Corriente
Nº de cuenta
0-000-12-34567-8
RUT
11.111.111-1
Nombre	NOMBRE APELLIDO
Comentario	
Datos de destino
Nombre
Academia de Ingles
RUT
76.543.210-K
Banco
Banco de Chile / Edwards-Citi
Tipo de cuenta	Cuenta Corriente
Nº de cuenta	0-000-98-76543-2
E-mail	
Nota: este e-mail es generado de manera automática.`,
    banco: 'Santander', fuente: 'correo',
    esperado: { tipo: 'transferencia_salida', monto: 154000, fecha: '2026-11-20', descripcion: 'Transferencia a Academia de Ingles', destino: { nombre: 'Academia de Ingles', rut: '76.543.210-K', banco: 'Banco de Chile / Edwards-Citi', tipoCuenta: 'Cuenta Corriente', cuenta: '0-000-98-76543-2' } },
  },
  {
    nombre: 'Santander — compra con tarjeta de débito (notificación)',
    texto: 'El 27-11-2026 19:17 se realizó una compra con tu Tarjeta de Débito terminada en 1234 en MERPAGO*MITERRUNO Las Condes CL por $3.400.',
    banco: 'Santander', fuente: 'notificacion',
    esperado: { tipo: 'compra', monto: 3400, fecha: '2026-11-27', hora: '19:17', descripcion: 'MITERRUNO Las Condes', intermediario: 'Mercado Pago', medio: 'Tarjeta de Débito', reconocido: true },
  },
  {
    nombre: 'Santander — transferencia enviada (notificación)',
    texto: 'Santander. El 17-12-2026 14:18:39 se realizó una Transferencia desde tu cuenta 000012345678 por $ 11.426.',
    banco: 'Santander', fuente: 'notificacion',
    esperado: { tipo: 'transferencia_salida', monto: 11426, fecha: '2026-12-17', hora: '14:18:39', reconocido: true },
  },
  {
    nombre: 'Santander — comprobante con dos puntos y texto legal (correo)',
    texto: 'Comprobante de transferencia. Comprobante Transferencia de fondos Estimado(a) NOMBRE: Te enviamos el detalle de la transferencia realizada el 17/12/2026. Monto transferido: $ 154.000 Datos de origen Tipo de cuenta: Cuenta Corriente Nº de cuenta: 0-000-12-34567-8 Datos de destino Nombre: Academia de Ingles RUT: 76.543.210-K Banco: Banco de Chile Tipo de cuenta: Cuenta Corriente Nº de cuenta: 0-000-98-76543-2 Infórmese sobre la garantía estatal de los depósitos en su banco o en www.cmfchile.cl',
    banco: 'Santander', fuente: 'correo',
    esperado: { tipo: 'transferencia_salida', monto: 154000, fecha: '2026-12-17', descripcion: 'Transferencia a Academia de Ingles', reconocido: true, destino: { nombre: 'Academia de Ingles', rut: '76.543.210-K', banco: 'Banco de Chile', cuenta: '0-000-98-76543-2' } },
  },
  {
    nombre: 'Genérico: "depósito" en texto legal no la vuelve entrada',
    texto: 'Se realizó una transferencia por $ 20.000 el 15/12/2026. Infórmese sobre la garantía estatal de los depósitos en su banco',
    banco: 'Santander', fuente: 'correo',
    esperado: { tipo: 'transferencia_salida', monto: 20000, reconocido: false },
  },
  {
    nombre: 'Formato desconocido con monto (queda para revisar)',
    texto: 'Compra aprobada por $4.500 en CAFETERIA EL GRANO el 26/11/2026',
    banco: 'Santander', fuente: 'notificacion',
    esperado: { tipo: 'compra', monto: 4500, fecha: '2026-11-26', descripcion: 'CAFETERIA EL GRANO', reconocido: false },
  },
];

let ok = 0;
for (const c of casos) {
  const m = parsearMovimiento(c.texto, c.banco, c.fuente);
  try {
    for (const [k, v] of Object.entries(c.esperado)) {
      if (k === 'destino') for (const [dk, dv] of Object.entries(v)) assert.strictEqual(m.destino[dk], dv, `destino.${dk}`);
      else assert.strictEqual(m[k], v, k);
    }
    ok++; console.log('✔', c.nombre);
  } catch (e) { console.log('✘', c.nombre, '→', e.message); console.log(m); }
}
assert.strictEqual(parsearMovimiento('Aprovecha nuestras ofertas de verano', 'Santander', 'notificacion'), null);
// Publicidad con montos: no debe guardarse
assert.strictEqual(parsearMovimiento('Tips para tu salud financiera. Cuenta Corriente Persona Banco Santander. Ahorra hasta $40.000 al año revisando tus suscripciones.', 'Santander', 'correo'), null);
assert.strictEqual(parsearMovimiento('Cyber: compra en 6 cuotas sin interés y ahorra $40.000. Participa en el sorteo.', 'Santander', 'correo'), null);
// Formato desconocido pero con frase de movimiento real: sí se guarda
assert.ok(parsearMovimiento('Se ha realizado un cargo en tu cuenta por $12.000 el 05/12/2026', 'Santander', 'correo'));
console.log('✔ Publicidad descartada y movimientos desconocidos conservados');
assert.strictEqual(detectarBanco('notificaciones@correo.bancoestado.cl'), 'BancoEstado');
assert.strictEqual(detectarBanco('Santander CL'), 'Santander');
console.log(`\n${ok}/${casos.length} casos correctos`);
process.exit(ok === casos.length ? 0 : 1);
