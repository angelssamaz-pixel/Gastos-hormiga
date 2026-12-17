# 🐜 Gastos Hormiga

App sencilla para registrar tus compras y separarlas por tipo de gasto:

| Tipo | Ejemplos |
|---|---|
| 🏠 **Necesario** | Arriendo, súper, cuentas, transporte, medicinas |
| 💼 **Principal** | Compras grandes o planeadas: laptop, muebles, viajes |
| 🐜 **Hormiga** | Pequeños y frecuentes: café, snacks, refrescos, propinas |
| 🎉 **Gusto** | Ocio y caprichos: cine, restaurantes, ropa |

## Qué hace

- **Registrar gastos** con descripción, monto y fecha.
- **Sugiere el tipo automáticamente**: si ya registraste ese concepto antes, por palabras clave (ej. "café" → hormiga) o si el monto es menor a tu umbral de gasto hormiga. Siempre puedes cambiarlo.
- **Historial** filtrable por mes, tipo y búsqueda.
- **Resumen mensual** con totales y porcentaje por tipo, cuánto te costarían tus gastos hormiga en un año, en qué se van (top de conceptos) y comparación de los últimos 6 meses.
- **Límite mensual** opcional para gastos hormiga con aviso al acercarte.
- **Exportar a Excel (CSV)** y respaldo/restauración en JSON.
- **Conexión con tus bancos (Santander y BancoEstado, Chile):** lee automáticamente las notificaciones
  del celular (vía MacroDroid) y los correos de Gmail, los deja en una bandeja **📥 Por clasificar**,
  aprende reglas por comercio y detecta solas las **transferencias entre tus propias cuentas**.
- **PC y celular sincronizados:** las clasificaciones, notas y reglas se guardan en tu Google Sheet.
  Instalación paso a paso: [docs/INSTALACION.md](docs/INSTALACION.md).

## Cómo usarla

Es un solo archivo (`index.html`), no necesita instalación ni servidor:

1. **En tu computadora:** descarga `index.html` y ábrelo con tu navegador.
2. **En tu celular (recomendado):** activa GitHub Pages en el repositorio
   (*Settings → Pages → Branch: main / root*) y abre el enlace que te da.
   Luego ábrelo en Chrome del celular y elige **⋮ → Instalar app** (o *Agregar a pantalla principal*):
   queda con su propio ícono, se abre en su propia ventana y funciona sin internet para anotar gastos.

## Estructura

| Archivo | Qué es |
|---|---|
| `index.html` | La app (todo en un archivo) |
| `apps-script/Codigo.gs` | Programa para Google Sheets que recibe notificaciones y lee correos de los bancos |
| `docs/INSTALACION.md` | Guía para conectar tus bancos |
| `tests/parser.test.js` | Pruebas del lector de mensajes bancarios (`node tests/parser.test.js`) |
| `tests/apps-script.test.js` | Pruebas del programa de Google con una simulación (`node tests/apps-script.test.js`) |

> Los datos se guardan solo en el navegador del dispositivo donde la uses. Descarga un respaldo de vez en cuando desde **Ajustes**.
