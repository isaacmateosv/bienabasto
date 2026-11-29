# Manual de uso

BienAbasto lleva la cuenta de lo que tienes, arma la lista de compras por ti y te avisa a tiempo.
Funciona igual para una casa, un restaurante, una tienda o una oficina.

> **En 3 pasos:** agrega lo que tienes con su **mínimo** → réstalo cuando lo uses (botón **−**) →
> compra lo que aparezca en la **lista de compras**.

## Primeros pasos

### Crear tu espacio

Un **espacio** es un inventario compartido: tu casa, tu negocio o tu oficina.

1. Abre la app y elige **Crear espacio**.
2. Escribe tu nombre, correo y una contraseña (dos veces, mínimo 8 caracteres).
3. Ponle nombre al espacio (por ejemplo «Casa») y elige una **plantilla**: Hogar, Restaurante,
   Tienda, Oficina o Genérico.

La plantilla solo precarga palabras, categorías, ubicaciones y unidades típicas de ese giro (por
ejemplo, «Insumos» y «Cámara fría» en un restaurante). Puedes cambiar todo después.

### Unirte a un espacio que ya existe

Pídele el **código de invitación** a quien administra el espacio (lo ve en *Ajustes → Miembros*).
Luego elige **Unirme**, escribe tus datos y el código. Todos los miembros ven el mismo inventario.

### Idioma

El selector **ES / EN** está en la pantalla de acceso, en el menú lateral y en
*Ajustes → Mi cuenta*. Tu elección también se usa para tus correos y notificaciones.

### Instalarla como app

En el celular, abre la app en el navegador y usa **Agregar a pantalla de inicio** (Safari: botón
Compartir; Chrome: menú ⋮). Se abre como una app más y funciona aunque se caiga la conexión por un
momento.

## Tu inventario

### Agregar artículos

En **Artículos** pulsa **+ Nuevo** (o **📷 Escanear** para empezar por el código de barras). Lo
importante:

| Campo | Para qué sirve |
|---|---|
| **Existencia actual** | Cuánto tienes ahora. |
| **Mínimo (punto de reorden)** | Al llegar a esta cantidad, el artículo entra a la lista de compras. |
| **Nivel ideal** | Cuánto quieres tener después de comprar. Si lo dejas en 0, se usa el doble del mínimo. |
| **Se compra en múltiplos de** | Por ejemplo 12 si viene por docena; la lista redondea a paquetes completos. |
| **Días de entrega** | Cuánto tarda en llegar desde que lo pides. 0 si compras tú mismo. |
| **Código de barras / SKU** | Para encontrarlo escaneando. El botón de búsqueda trae el nombre desde Open Food Facts. |
| **Controlar caducidad** | Lleva fechas de vencimiento por lote (ver [Caducidad y lotes](#caducidad-y-lotes)). |

También hay categoría, ubicación, unidad, proveedor, costo unitario, notas y los
[campos propios](#campos-propios) de tu espacio.

### El día a día

- **−** cuando usas algo y **+** cuando repones.
- **Toca la cantidad** para escribirla exacta.
- **Toca un artículo** para editarlo, ver su historial o eliminarlo (el historial se conserva).
- Busca por nombre, código o cualquier campo, y filtra por categoría, ubicación o estado.

Cada cambio queda en el **Historial**, y con él la app aprende cuánto consumes.

### Conteo rápido

En **Conteo** aparecen todos tus artículos agrupados por ubicación. Recorre la alacena, la bodega
o el almacén y escribe cuánto hay de cada cosa. Al pulsar **Guardar conteo**, lo que bajó se
registra como consumo, así el pronóstico mejora aunque solo cuentes de vez en cuando.

### Escanear códigos

El botón **📷 Escanear** abre la cámara. Al reconocer un código:

- **Si ya lo tienes:** aparece una ficha rápida con **−**, **+**, **Hay esto** (fija la cantidad
  escrita) y **Registrar merma**. Con «Seguir escaneando después» puedes pasar varios productos
  seguidos.
- **Si no existe:** puedes crear un artículo nuevo con ese código o asignarlo a uno que ya tienes.

También puedes escribir el código a mano o usar un lector USB o Bluetooth en el mismo campo.

> La cámara solo funciona si abres la app por **HTTPS** (túnel o dominio) o en `localhost`.

## Lista de compras

La lista **se arma sola**. Un artículo entra cuando:

- está en su **mínimo** o por debajo, o
- según tu consumo, **se acabará antes de tu próxima compra**.

La cantidad sugerida lleva cada artículo a su nivel ideal, redondeada a paquetes completos.

Mientras compras:

1. Marca lo que vas metiendo al carrito (o escanéalo: cada código se marca como comprado).
2. Ajusta cantidades o agrega algo más con **Agregar algo más a la lista…**.
3. Al final pulsa **Terminar y sumar al inventario**: lo comprado se suma a tus existencias y queda
   en **Compras anteriores**.

Otros botones: **Copiar texto** (para WhatsApp o notas), **Enviar por correo** (a ti o a todo el
espacio) y **Recalcular** (descarta tus cambios y vuelve a la sugerencia).

## Caducidad y lotes

Activa **Controlar caducidad** en los artículos que vencen (lácteos, carnes, medicinas…). Cada
compra o entrada se guarda como un **lote** con su fecha.

- Se usa primero lo que **vence antes** (al restar con **−** se descuenta de ese lote).
- Lo **vencido no cuenta** como existencia: si todo lo que tienes venció, el artículo aparece como
  agotado y entra a la lista.
- El **Panel** muestra los lotes vencidos o por vencer. Puedes usar 1 o **Desechar** el lote.
- Desechar se registra como **merma**: no cuenta como consumo, así no infla el pronóstico.

Cuántos días antes avisar se ajusta en *Ajustes → General → Avisar caducidad con*.

## Avisos y notificaciones

La app te avisa cuando algo **se agota**, **llega al mínimo**, **se va a acabar** antes de tu
próxima compra o **está por vencer**. Cada persona elige cómo recibirlos en
*Ajustes → Mis notificaciones*:

| Canal | Cómo se activa |
|---|---|
| **Push** | **Activar en este dispositivo**. Llegan al celular o la computadora aunque la app esté cerrada. Se activa en cada dispositivo. |
| **Correo** | Casilla **Recibir avisos**. Necesita que el servidor tenga el correo configurado. |
| **Webhook** | Para todo el espacio, en *Ajustes → Avisos externos* (Slack, Discord, ntfy, n8n…). |

Con **Enviarme una prueba** compruebas que te llegan.

> **iPhone o iPad:** primero agrega la app a la pantalla de inicio (Compartir → «Agregar a pantalla
> de inicio»), ábrela desde ahí y luego activa los avisos.

Si algo mejora (por ejemplo, ya compraste), el aviso se actualiza sin volver a notificarte.

## Panel e historial

- **Panel:** resumen de tu inventario: lo agotado, bajo mínimo y por agotarse, lo que va a la lista,
  el valor del inventario, los lotes por vencer, lo que requiere atención y los avisos recientes.
- **Historial:** todos los movimientos (entradas, consumo, ajustes, merma y compras), con quién y
  cuándo.

## Ajustes del espacio

Quien administra el espacio puede cambiar:

- **General:** nombre, moneda, cada cuántos días compras, días de entrega, días para calcular el
  consumo, aviso de caducidad, unidades e idioma del espacio.
- **Terminología:** cómo se llaman las cosas en tu giro («Artículo», «Insumo», «Producto»…), o
  cargar otra plantilla. No se borra ningún dato.
- **Categorías y ubicaciones:** agregar, renombrar o quitar.
- **Miembros:** el código de invitación y el botón para generar otro (el anterior deja de
  funcionar).
- **Importar / exportar CSV:** para pasar tu inventario desde o hacia una hoja de cálculo.

### Campos propios

Datos extra que lleva cada artículo de tu espacio: marca, talla, precio de venta, alérgenos…
Cada campo tiene un tipo (texto, número, fecha, lista de opciones o sí/no), se valida, se puede
buscar, sale en el CSV y, si quieres, se muestra en la lista de artículos.

## Mi cuenta

En *Ajustes → Mi cuenta*:

- **Idioma** de la app, tus correos y notificaciones.
- **Cambiar contraseña** (cierra tus otras sesiones).
- **Sesiones y dispositivos:** navegadores y apps de escritorio conectados. Puedes cerrar cualquiera.

¿Olvidaste tu contraseña? En la pantalla de acceso pulsa **¿Olvidaste tu contraseña?** y te llega
un enlace por correo. Si el servidor no tiene correo, pídele a quien lo administra que la
restablezca.

## Apps de escritorio

Hay apps para la **barra de menú de macOS** y la **bandeja de Windows**. Se descargan desde la
página de *Releases* del proyecto en GitHub. Muestran lo que requiere atención, los lotes por
vencer y tu lista de compras, y te mandan notificaciones del sistema.

Al abrirlas, escribe la dirección de tu servidor, tu correo y tu contraseña. La contraseña no se
guarda: se crea una sesión de dispositivo que puedes cerrar desde la web. Siguen el idioma de tu
sistema.

> La primera vez, macOS o Windows pueden avisar que la app no está firmada. En macOS: clic derecho
> → **Abrir**. En Windows: **Más información → Ejecutar de todas formas**.

## Administrar el servidor

La primera persona que se registra en la instalación **administra el servidor** y ve la tarjeta
*Ajustes → Servidor*. Ahí configura, para todos los espacios:

- **Correo de salida:** elige tu proveedor (Gmail, iCloud, Yahoo, Zoho, Brevo u otro), escribe el
  usuario y la contraseña, y pulsa **Enviar correo de prueba** antes de guardar.
- **Dirección pública:** la dirección con la que se abre la app desde fuera (túnel o dominio). Se
  usa en los enlaces de los correos.
- **Permitir crear espacios nuevos:** desactívalo cuando ya estén todos; los demás pueden unirse
  con un código.

> **Gmail, iCloud y Yahoo** piden una *contraseña de aplicación*, no la de siempre. Se crea en la
> configuración de seguridad de tu cuenta.

Si algún ajuste está definido en el archivo `.env` del servidor, manda sobre la app y aparece
bloqueado con 🔒.

### Copias de seguridad y mudanza

En *Ajustes → Servidor → Copias de seguridad y migración*:

- **Descargar copia:** baja un archivo con **todos** los datos del servidor (espacios, cuentas,
  artículos, historial, lotes, compras y ajustes). Guárdalo como respaldo.
- **Restaurar desde un archivo:** reemplaza todos los datos de este servidor por los de una copia.
  Pide escribir REEMPLAZAR para confirmar, porque no se puede deshacer.

**Para mudarte a otro servidor** (por ejemplo, de la versión sin Docker a Docker, o a un servidor en
internet):

1. En el servidor de siempre, pulsa **Descargar copia**.
2. Abre el servidor nuevo. Como está vacío, su primera pantalla muestra
   **¿Vienes de otra instalación?** → **Restaurar una copia…**
3. Elige el archivo y entra con tu correo y contraseña de siempre.

También acepta directamente el archivo de base de datos de una instalación anterior (`.db`). En la
versión sin Docker está en `backend/data/bienabasto.db`.

## Problemas frecuentes

**«No se pudo conectar con el servidor».** El servidor está apagado o no lo alcanzas. Revisa que
esté encendido y que abras la dirección correcta (por ejemplo `http://localhost:8000`).

**La cámara no abre.** Necesitas HTTPS (túnel o dominio) o `localhost`, y dar permiso de cámara al
navegador. Mientras, escribe el código a mano.

**No me llegan las notificaciones push.** Actívalas en cada dispositivo y revisa que el navegador
o el sistema no las tenga bloqueadas. En iPhone, la app debe abrirse desde la pantalla de inicio.

**No me llegan los correos.** Pide a quien administra el servidor que pruebe el correo en
*Ajustes → Servidor*, y revisa tu carpeta de spam.

**La lista sugiere cantidades raras.** Al principio la app no conoce tu consumo; necesita al menos
2 días de historial. Ajusta el mínimo, el nivel ideal y los múltiplos de compra de cada artículo.

## Cómo calcula la app

```
existencia   = lo que tienes, sin contar lotes vencidos
consumo/día  = lo que usaste en los últimos N días ÷ días observados
               (necesita ≥ 2 días; la merma no cuenta)
días que alcanza = existencia ÷ consumo/día
horizonte    = días de entrega + cada cuántos días compras
nivel meta   = el mayor entre el nivel ideal (o 2 × mínimo) y consumo/día × horizonte

Entra a la lista si:  existencia ≤ mínimo   o   días que alcanza ≤ horizonte
Cantidad sugerida = nivel meta − existencia, redondeada a paquetes completos
```
