# Centro de Control · Panadería

Un solo lugar para abrir las apps de trabajo de la panadería. Cada app se abre
embebida dentro del centro y sigue abierta mientras se cambia de una a otra.
Funciona en laptop, tablet y celular, y se puede instalar como app. Estilo Rinze Studio.

## Apps

| App | Dónde vive |
|---|---|
| Pedidos | https://pedidospana.vercel.app (en el centro: `/apps/pedidos/`) |
| Control Producción | https://calculoproduccion.vercel.app (en el centro: `/apps/produccion/`) |
| Entregas a CEDI | https://kurtbrinze.github.io/CD/ (en el centro: `/apps/cd/`) |
| Agenda | https://agenda-chi-wheat.vercel.app/ |
| Desviaciones | https://kurtbrinze.github.io/Desviaciones/ (en el centro: `/apps/desviaciones/`) |
| Resumen Rutas Supermercados | https://rutaspana.vercel.app (en el centro: `/apps/rutas/`) |

## Agregar una app

Edita `apps.json` y copia un bloque:

```json
{
  "id": "inventario",
  "nombre": "Inventario",
  "corto": "Inventario",
  "descripcion": "Existencias de insumos.",
  "url": "https://...",
  "icono": "inventario",
  "dispositivos": ["Laptop"],
  "hosting": "Vercel",
  "modo": "embebida"
}
```

- `corto`: nombre breve para la barra del celular.
- `icono`: produccion, entregas, desviaciones, agenda, rutas, inventario, documento, camara, grafica o caja.
- `modo`: `embebida` (dentro del centro) o `pestana` (se abre aparte, para apps que no funcionan dentro de un marco).

Al guardar en GitHub, Vercel publica el cambio solo.

## Apps que eligen carpetas

Chrome no deja que una app embebida desde otro sitio abra el selector de
carpetas (`showDirectoryPicker`). Por eso Control Producción, Entregas a CEDI,
Desviaciones y Resumen Rutas se sirven desde el mismo sitio del centro: `vercel.json` reenvía
`/apps/produccion/` a Vercel y `/apps/cd/` y `/apps/desviaciones/` a GitHub
Pages. Siguen publicándose como siempre; el centro sólo las muestra desde su
propia dirección.

Para estas apps, los vínculos a carpetas y archivos se guardan en el
navegador por sitio: los que hagas dentro del centro son distintos de los de
la app abierta en github.io. Si Entregas usa Gmail, en Google Cloud hay que
agregar `https://centrocontrolpana.vercel.app` como origen autorizado.

## Sincronización de las apps embebidas

Dentro del centro, el navegador guarda los datos de cada app aparte de la app
abierta sola. Por eso, la primera vez en cada equipo, Producción y Agenda
muestran un aviso para poner la clave de sincronización. Después de eso, cada
vez que el centro vuelve a mostrar una app le manda el mensaje
`{ tipo: 'cc:mostrar' }`, y la app trae lo último de Vercel Blob.

## Tarjetas del inicio (resumen del día)

Cada tarjeta muestra el resumen que deja su app, con la hora en que se
actualizó. Las apps lo dejan como `{ v, app, actualizado, datos }`:

| App | Cómo llega | Qué trae |
|---|---|---|
| Control Producción | `localStorage` `cc.insight.produccion` | QQ del día por planta y por turno, con claves |
| Pedidos | `localStorage` `cc.insight.pedidos` | Hoy y mañana: pedidos, clientes, bolsas, lo que más se pide, lo que suma y vencidos |
| Entregas a CEDI | `localStorage` `cc.insight.entregas` | Próximas entregas: proveedor, OC, cita y estado |
| Agenda | `postMessage` (`cc:insight`), se guarda en `cc.insight.agenda` | Hoy y el próximo día: rutas, empaques, personal, ausencias, reuniones y notas |
| Desviaciones | `localStorage` `cc.insight.desviaciones` | Fill Rate vs objetivo, alertas (top 3), OC manuales, venta vs FCST y próximo evento |

Las tres primeras se sirven desde el sitio del centro, así que escriben
directo; la Agenda vive en otro sitio y manda su resumen sólo a la dirección
del centro. Con `"precargar": true` en `apps.json` la app se abre escondida al
arrancar, para que su tarjeta tenga datos frescos (hoy: Agenda).

## Organizar el inicio

«Organizar» activa el modo de edición del tablero: el asa de puntos mueve una
tarjeta (toma el lugar de la que está debajo) y la esquina inferior derecha
cambia su tamaño en columnas y filas. La cuadrícula acomoda las demás, así que
nunca se enciman. En el mismo modo, los botones de apps de la barra izquierda
se arrastran para cambiar su orden. El orden y los tamaños se guardan en el equipo
(`cc.tablero`); «Restablecer» vuelve a lo de fábrica.

## Calendario

Botón **Calendario** abajo a la izquierda (o Alt+C; en el celular, el ícono de
la barra superior). Abre una ventana encima de cualquier app que se mueve
arrastrando su barra y recuerda dónde quedó. Muestra el año con dos vistas:

- **Semana normal**: ISO 8601, de lunes a domingo.
- **Semana Walmart**: de sábado a viernes; el año fiscal arranca el sábado más
  cercano al 1 de febrero y la semana se escribe año + número (202643), igual
  que en la Agenda.

Al tocar un día, abajo aparecen las dos semanas con sus fechas. En el inicio,
una línea muestra las semanas de hoy.

## Versión

La versión visible está en `index.html` (`VERSION`). Cada actualización la sube.

- **V.21** — Tarjeta de Producción: los turnos por planta en tabla de 4 columnas (turno · QQ · turno · QQ).
- **V.22** — El icono del app instalada vuelve a ser el del Centro (Envíos ya no publica su manifest dentro del Centro; iconos con versión nueva).
- **V.23** — Nueva app **Documentos** (/documentos/): carga de crudos que los reconoce y guarda en su carpeta de Crudos, «Qué falta», devoluciones contra venta Walmart y la tabla Items Walmart → clave. Tarjeta en el Inicio.
- **V.24** — Documentos guarda el precio promedio a Walmart por clave (crudo semanal de bodega) y deja copia del OH y las Devoluciones en la carpeta de Desviaciones; tarjeta de Desviaciones con la devolución de la semana.
- **V.25** — Tabla única **Item NBR** (Walmart → clave) en Documentos: se carga subiendo Item_NBR.xlsx en Cargar (reemplaza la tabla), se guarda en Crudos/Tablas/Item_NBR.xlsx y .json, y Desviaciones la usa en lugar del ITEM_Data del Excel YF.
- **V.2026.27** — Nuevo formato de versión V.AAAA.N. La versión de cada app se muestra junto a su nombre en la barra de arriba (la app la manda con postMessage `cc:version`).
- **V.2026.28** — Barra lateral más angosta (92 → 74 px, íconos de 24 a 20 px) para que las tablas quepan en la tablet.
- **V.20** — Interruptor de tema claro/oscuro en la barra izquierda (y en la barra superior en celular). Cambia el Centro y todas las apps abiertas al instante (mensaje `cc:tema`) y se recuerda en `rz.tema`.
- **V.19** — Tema global Rinze en `tema/rinze-tema.css` (oscuro «Grafito & Plata», por defecto; claro «Ámbar & Cobre» con `data-tema="claro"`). El Centro y todas las apps lo cargan; dentro del Centro las apps ocultan su logo y versión (`rz-en-centro`).
- **V.18** — Tarjetas de Agenda y Pedidos ordenadas en tablas: rutas (ruta · camión · equipo · parrillas), empaques, datos del día; pedidos con indicadores y claves (clave · unidades · bolsas).
- **V.17** — La tarjeta de Pedidos muestra hoy y mañana por clave con sus unidades, el valor en quetzales y cuántos van preparados o despachados.
- **V.16** — Agrega Pedidos (app separada de Control Producción) servida en `/apps/pedidos/`, con su tarjeta.
- **V.15** — En «Organizar» también se ordenan los botones de apps de la barra izquierda (y la barra de abajo del celular sigue ese orden).
- **V.14** — Tarjetas más compactas sobre una cuadrícula. Con «Organizar» se mueven (asa de puntos) y se les cambia el tamaño (esquina inferior derecha) sin encimarse; «Restablecer» vuelve al orden y tamaño de fábrica. Se guarda por equipo.
- **V.13** — Agrega Resumen Rutas Supermercados.
- **V.12** — Arreglo: la capa de las apps embebidas tapaba el inicio y los clics en las tarjetas no llegaban.
- **V.11** — Tarjetas con el resumen del día de cada app (Producción por turno, próximas entregas, Agenda, Desviaciones); ícono y título abren la app; «Agregar aplicación» como botón abajo a la derecha y la nota al pie a la izquierda.
- **V.10** — El centro siempre abre en Inicio (Chrome podía reabrirlo en la última app usada). Los accesos directos del ícono usan ?app=. La luz de Calendario e Instalar ya no se enciende en Inicio.
- **V.9** — Control Producción también se sirve desde el sitio del centro, para elegir la carpeta de archivos.
- **V.8** — La luz verde del menú se enciende sólo en la app que está en pantalla.
- **V.7** — Calendario flotante con semanas normales y Walmart; línea «Hoy» en el inicio; logo completo de Rinze Studio arriba a la izquierda (se quita el del pie del inicio).
- **V.6** — Entregas a CEDI y Desviaciones se sirven desde el mismo sitio del centro para que puedan elegir carpetas.
- **V.5** — Ícono de la app instalada: rodaja de pan naranja sobre fondo oscuro. El logo de Rinze Studio sigue dentro del centro.
- **V.4** — Logo oficial de Rinze Studio. Barra lateral compacta: cada app es un ícono con su nombre en letra pequeña. Orden: Producción, Entregas, Agenda, Desviaciones.
- **V.3** — Instalable como app (PWA): ícono, pantalla completa, accesos directos a cada app y funciona sin conexión para abrir el centro.
- **V.2** — Avisa a la app que se vuelve a mostrar para que traiga lo último de su nube.
- **V.1** — Centro con barra lateral, íconos en tablet y navegación inferior en celular; registro en `apps.json`.

## Tema global

`tema/rinze-tema.css` define los tokens `--rz-*` de los dos temas y las píldoras `.rz-badge` (ok, warn, crit). Cada app lo enlaza desde
`https://centrocontrolpana.vercel.app/tema/rinze-tema.css` antes de su propio CSS, y su CSS usa esos tokens con los mismos valores de respaldo
(si no hay conexión se ve igual). Para cambiar de tema: `localStorage['rz.tema'] = 'claro' | 'oscuro'` (las apps dentro del Centro toman el del Centro).
