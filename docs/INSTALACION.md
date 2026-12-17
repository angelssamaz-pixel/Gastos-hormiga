# Instalación: conectar tus bancos con Gastos Hormiga

Tiempo estimado: 20–30 minutos, una sola vez. No necesitas saber programar.

```
Notificación del banco (Android) ──► MacroDroid ──┐
                                                  ├──► Tu programa de Google ──► Hoja "Movimientos" ──► App Gastos Hormiga
Correos del banco (Gmail) ────────────────────────┘
```

Todo queda **en tu cuenta de Google**. Nadie más ve tus datos y nunca se usa la clave de tu banco.

---

## Paso 1 — Crear la hoja de cálculo y el programa

1. Entra a [sheets.google.com](https://sheets.google.com) con tu cuenta de Gmail y crea una **hoja en blanco**.
   Ponle de nombre, por ejemplo, **Gastos Hormiga**.
2. En el menú de la hoja: **Extensiones → Apps Script**. Se abre una pestaña nueva con un editor de código.
3. Borra todo lo que aparece en el editor (`function myFunction() {...}`).
4. Abre el archivo [`apps-script/Codigo.gs`](../apps-script/Codigo.gs) de este repositorio, copia **todo** su contenido y pégalo en el editor.
5. Arriba, haz clic en el ícono de **💾 Guardar**.

## Paso 2 — Ejecutar la configuración (obtener tu clave secreta)

1. En la barra de arriba del editor, en el selector de funciones, elige **`configurar`** y haz clic en **▶ Ejecutar**.
2. Google te pedirá permisos:
   - **Revisar permisos** → elige tu cuenta.
   - Aparecerá *"Google no ha verificado esta app"*. Es normal: la app eres tú mismo.
     Haz clic en **Configuración avanzada → Ir a (nombre del proyecto) (no seguro)**.
   - **Permitir**. Le estás dando permiso a *tu propio programa* para usar tu hoja y leer tus correos.
3. Abajo, en el **Registro de ejecución**, aparecerá:
   `✅ Listo. Tu CLAVE SECRETA es: 8f3a...`
   **Copia esa clave** y guárdala (la necesitas en los pasos 4 y 5).

> Esto también activa la revisión automática de correos de Santander y BancoEstado cada 15 minutos,
> y lee los del último mes. Si no quieres usar correos, cambia `REVISAR_CORREOS: true` por `false` antes de ejecutar.

## Paso 3 — Publicar el programa como "aplicación web"

1. Arriba a la derecha: **Implementar → Nueva implementación**.
2. En el engranaje ⚙️ junto a "Seleccionar tipo", elige **Aplicación web**.
3. Configura:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier usuario
     *(Es necesario para que MacroDroid pueda enviar datos. Sin tu clave secreta nadie puede leer ni escribir nada.)*
4. **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).
5. Prueba: abre en el navegador `TU_URL?clave=TU_CLAVE`. Debe mostrar `{"ok":true,"movimientos":[...]}`.

> Si algún día cambias el código: **Implementar → Administrar implementaciones → ✏️ Editar → Versión: Nueva versión → Implementar**. Así la URL no cambia.

## Paso 4 — Configurar MacroDroid en tu Android

1. Instala **MacroDroid** desde Google Play (la versión gratis alcanza).
2. Toca **Añadir macro** y ponle de nombre *Bancos → Gastos Hormiga*.
3. **Disparador (Trigger)**: *Notificación* → **Notificación recibida**.
   - Selecciona las apps: **BancoEstado** y **Santander**.
   - Texto: **Cualquiera**.
   - MacroDroid te pedirá el permiso de **Acceso a notificaciones**: actívalo.
4. **Acción**: *Conectividad* (o *Web*) → **Solicitud HTTP** (HTTP Request).
   - Método: **POST**
   - URL: la **URL de tu programa** (paso 3).
   - En **Parámetros de consulta** (Query parameters) agrega estos 4:

     | Nombre | Valor |
     |---|---|
     | `clave` | tu clave secreta (paso 2) |
     | `app` | *Nombre de la app* de la notificación |
     | `titulo` | *Título* de la notificación |
     | `texto` | *Texto* de la notificación |

     Para los 3 últimos, toca el botón **`...`** (texto mágico / magic text) junto al campo y elige
     la variable de la notificación correspondiente (nombre de app, título, texto).
5. Guarda la macro (✔).
6. **Importante en Xiaomi / Redmi / POCO** (y otros Android): para que MacroDroid funcione siempre,
   - Ajustes → Apps → MacroDroid → **Ahorro de batería: Sin restricciones**
   - Activa **Inicio automático** (Autostart) para MacroDroid.

**Prueba:** haz una transferencia pequeña entre tus cuentas o espera la próxima compra.
En unos segundos debe aparecer una fila nueva en la hoja **Movimientos** de tu Google Sheet.

## Paso 5 — Conectar la app

1. Abre la app **Gastos Hormiga** → pestaña **⚙️ Ajustes**.
2. En **Conexión con tus bancos** pega la **URL** (paso 3) y la **clave secreta** (paso 2).
3. Toca **Conectar y sincronizar**.
4. En **Mis cuentas** escribe tu **RUT** (para reconocer transferencias a tus propias cuentas).

Desde ahora, cada vez que abras la app (o toques 🔄) traerá los movimientos nuevos:

- **📥 Por clasificar:** los gastos que aún no sabe cómo clasificar. Eliges el tipo y, si dejas marcado
  **"Recordar"**, la próxima vez lo clasifica sola.
- **↔️ Entre mis cuentas:** las transferencias entre tus propias cuentas se detectan solas y **no cuentan como gasto**.
- **💰 Ingresos:** las transferencias que recibes de otras personas se muestran aparte.
- **☁️ PC y celular sincronizados:** lo que clasificas se guarda en la hoja **Clasificaciones** de tu Google Sheet.
  Si abres la app en otro dispositivo (con la misma URL y clave), verás lo mismo.

---

## Actualizar el programa de Google (cuando haya una versión nueva)

1. Abre tu hoja → **Extensiones → Apps Script** (si falla, usa una ventana de incógnito con una sola cuenta).
2. Borra todo el código (**Ctrl + A** y suprimir).
3. Copia el código nuevo desde
   [`apps-script/Codigo.gs`](https://raw.githubusercontent.com/angelssamaz-pixel/Gastos-hormiga/main/apps-script/Codigo.gs)
   y pégalo. Haz clic en **💾 Guardar**.
4. **Implementar → Administrar implementaciones → ✏️ → Versión: Nueva versión → Implementar.**

La URL y la clave **no cambian**: no hay que tocar MacroDroid ni la app.

---

## Preguntas frecuentes

**¿Qué pasa si una compra llega por notificación y también por correo?**
El programa la guarda una sola vez (la segunda queda marcada como duplicado en la hoja).

**¿Y si el banco manda una promoción?**
Si no tiene monto, se ignora. Si tiene monto, aparecerá en "Por clasificar" y tocas **🚫 No es gasto**.

**¿Qué pasa si el banco cambia el texto de sus avisos?**
Igual se guarda en la hoja (como "no reconocido") y la app te lo muestra para clasificarlo.
Avísame con un ejemplo y se ajusta el lector.

**¿Dónde quedan mis clasificaciones?**
En tu Google Sheet: los movimientos en la hoja **Movimientos** y lo que organizas en la hoja **Clasificaciones**.
Así el PC y el celular ven lo mismo. Igual conviene descargar un respaldo de vez en cuando desde **Ajustes → Tus datos**.
