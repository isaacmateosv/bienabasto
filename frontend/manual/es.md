# Manual de uso

BienAbasto lleva la cuenta de lo que tienes, arma la lista de compras por ti y te avisa a tiempo.
Puedes adaptarlo a una repostería, una casa, un restaurante, una tienda o una oficina.

> **En 3 pasos:** agrega lo que tienes con su **mínimo** → réstalo cuando lo uses (botón **−**) →
> compra lo que aparezca en la **lista de compras**.

## Primeros pasos

### Si usas BienAbasto Local

Descomprime el archivo completo y abre **BienAbasto Local**. Puedes minimizar la ventana.
Tu inventario se guarda en esta computadora. Para actualizar, cierra la app y abre la nueva versión
con el mismo usuario de tu computadora. Si te dieron un enlace y un código, entra por el enlace y
elige **Unirme**.

### Crear tu espacio

Un **espacio** es un inventario compartido: tu casa, tu negocio o tu oficina.

1. Abre la app y elige **Crear espacio**.
2. Escribe tu nombre, correo y una contraseña (dos veces, mínimo 8 caracteres).
3. Ponle nombre al espacio y elige una **plantilla**: Hogar, Restaurante, Tienda, Repostería /
   Pastelería, Oficina o Genérico.

La plantilla precarga la terminología, los catálogos y los ajustes iniciales del giro. En
**Repostería / Pastelería** encontrarás categorías como harinas, chocolate y empaques,
ubicaciones como despensa y refrigeradora, y campos para marca, alérgenos y conservación.
Puedes cambiar todo después. En *Ajustes* revisa la zona horaria del negocio. En Ecuador
continental elige **America/Guayaquil** y en Galápagos, **Pacific/Galapagos**.
Si ves **Código de activación**, solicítalo a quien instaló el servidor. Solo se usa en la primera instalación.

### Unirte a un espacio que ya existe

Pídele el **código de invitación** a quien administra el espacio (lo ve en *Ajustes → Miembros*).
Luego elige **Unirme**, escribe tus datos y el código. Todos los miembros ven el mismo inventario.

### Idioma

El selector **ES / EN** está en la pantalla de acceso, en el menú lateral y en
*Ajustes → Mi cuenta*. Tu elección también se usa para tus correos y notificaciones.

### Instalarla como app

En el celular, abre la app en el navegador y usa **Agregar a pantalla de inicio** (Safari: botón
Compartir; Chrome: menú ⋮). Se abre como una app más. Consultar el inventario o guardar cambios
requiere conexión con el servidor.

## Tu inventario

### Agregar artículos

En **Artículos** pulsa **+ Nuevo** (o **📷 Escanear** para empezar por el código de barras). Lo
importante:

| Campo | Para qué sirve |
|---|---|
| **Existencia actual** | Cuánto tienes ahora. |
| **Mínimo (punto de reorden)** | Al llegar a esta cantidad, el artículo entra a la lista de compras. |
| **Nivel ideal** | Cuánto quieres tener después de comprar. Si lo dejas en 0, se usa el doble del mínimo. |
| **Se compra en múltiplos de** | Cantidad por empaque, en la unidad del artículo. La lista sugiere paquetes completos. |
| **Días de entrega** | Cuánto tarda en llegar desde que lo pides. 0 si compras tú mismo. |
| **Código de barras / SKU** | Para encontrarlo escaneando. El botón de búsqueda trae el nombre desde Open Food Facts. |
| **Controlar caducidad** | Lleva fechas de vencimiento por lote (ver [Caducidad y lotes](#caducidad-y-lotes)). |

También hay categoría, ubicación, unidad, proveedor, costo unitario, notas y los
[campos propios](#campos-propios) de tu espacio.

**Por piezas o por peso.** Elige una unidad por artículo y úsala para la existencia, el mínimo,
el nivel ideal, las entradas, las salidas y las compras. Por ejemplo, registra huevos en **pz**
(12 por docena) y harina en **g** (750 de existencia, 300 de mínimo, 1 000 de ideal y 500 por bolsa).
Si registras la harina en **kg**, escribe **0,75**, **0,3**, **1** y **0,5**, respectivamente.
Cambiar de g a kg solo cambia la etiqueta.

**Costo por paquete.** Si una bolsa de 1000 g cuesta $0,90, escribe 1000 en **Se compra en
múltiplos de** y 0,90 en **Costo por paquete**. La app calcula $0,0009 por gramo. Si completas
los costos de todos los ingredientes, la receta muestra el costo de ingredientes por tanda y por
unidad producida. Calcula aparte la mano de obra y otros gastos.

### El día a día

- **−** cuando usas algo y **+** cuando repones. Para gramos o kilos, escribe cuánto moviste.
  En un artículo por piezas, cada toque mueve una pieza. Si la entrada controla caducidad,
  se abre la ficha para registrar el lote.
- **Toca la cantidad** para escribir cuánto queda en total. Si usaste 125 g, usa **−**
  y escribe **125**. Si pesaste lo que quedó y son 625 g, toca el número y escribe **625**.
  En esta ficha puedes escribir decimales con coma o punto.
- **Toca un artículo** para editarlo, ver su historial o eliminarlo (el historial se conserva).
- Busca por nombre, código o cualquier campo, y filtra por categoría, ubicación o estado.

Cada cambio queda en el **Historial**, y con él la app aprende cuánto consumes.

### Conteo rápido

En **Conteo** aparecen todos tus artículos agrupados por ubicación. Recorre la alacena, la bodega
o el almacén y escribe cuánto hay de cada cosa. Al pulsar **Guardar conteo**, lo que bajó se
registra como consumo, así el pronóstico mejora aunque solo cuentes de vez en cuando.

### Escanear códigos

El botón **📷 Escanear** abre la cámara. Al reconocer un código:

- **Si ya lo tienes:** aparece una ficha rápida con **Usar**, **Agregar**, **Hay esto** (fija la cantidad
  escrita) y **Registrar merma**. Con «Seguir escaneando después» puedes pasar varios productos
  seguidos.
- **Si no existe:** puedes crear un artículo nuevo con ese código o asignarlo a uno que ya tienes.

También puedes escribir el código a mano o usar un lector USB o Bluetooth en el mismo campo.

> La cámara solo funciona si abres la app por **HTTPS** (túnel o dominio) o en `localhost`.

## Producción por tandas

1. Crea en el inventario el producto terminado y cada ingrediente.
2. En **Producción**, elige el producto y abre **Configurar receta**. Escribe cuántas unidades
   obtienes en una tanda y cuánto usas de cada ingrediente en su unidad de inventario.
3. Indica el número de tandas y toca **Revisar tanda**. Verás lo necesario, lo disponible y
   lo que falta. Al confirmar, la app descuenta los ingredientes, añade el producto terminado
   y recalcula la lista de compras. Las cantidades vencidas quedan fuera del cálculo.

Si el producto controla caducidad, puedes indicar la fecha y el lote al confirmar.
En el celular puedes abrir Producción desde **Tandas**.

### Registrar una venta

En el inventario, toca **Registrar venta** junto al producto con receta. Escribe cuánto
vendiste y confirma. También puedes escanear su código y elegir **Registrar venta**.
La venta descuenta solo el producto terminado. Revisa la salida en **Historial**, disponible
también en **Ajustes**. Esta función registra cantidades. El cobro y la facturación se hacen aparte.

Por ejemplo, empiezas con 2 donas y 1000 g de harina. Si cada tanda da 6 donas y usa 250 g,
tres tandas dejan 20 donas y 250 g de harina. Al vender 4 quedan **16 donas y 250 g de harina**.

Al llegar al mínimo, un producto con receta sugiere cuántas tandas preparar. Si prefieres
comprarlo, agrégalo manualmente a la lista. Los ingredientes se reponen según su propio mínimo.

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

- Se usa primero el lote vigente que **vence antes**. El panel permite elegir una cantidad del lote.
- Lo vencido queda fuera del saldo disponible y de su valoración. El conteo físico incluye
  los lotes vencidos hasta que los retires con **Desechar**.
- Si pides retirar más de lo disponible, la app avisa y conserva el saldo.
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
  cargar otra plantilla. Al aplicarla, la app actualiza los nombres predeterminados y agrega las
  unidades, categorías, ubicaciones y campos que falten. Los datos compartidos se crean en el
  idioma del espacio y se pueden editar.
- **Categorías y ubicaciones:** agregar, renombrar o quitar.
- En **Miembros**, **Suspender acceso** cierra las sesiones de esa persona, detiene sus avisos
  y renueva el código de invitación. Sus movimientos se conservan. Puedes reactivar el acceso.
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

### Respaldos automáticos y cambio de equipo

En **Ajustes → Servidor → Respaldos automáticos** puedes revisar la fecha de la última copia.
BienAbasto Local y el servidor con Docker hacen una copia cifrada cada 24 horas con la app encendida.
Si estaba apagada, se pone al día al volver a abrirla. Conserva 14 copias diarias, 5 manuales y
3 previas a restauraciones. Todas incluyen los datos de todos los espacios.

1. Usa **Crear respaldo ahora** antes de cambiar de equipo. Selecciona la copia y pulsa **Descargar copia cifrada**.
2. Pulsa **Guardar clave de recuperación**. Guarda el archivo de clave por separado. Si se daña la computadora,
   necesitas tanto la copia .bab como la clave .txt en otro lugar.
3. En el servidor nuevo, elige **Restaurar una copia** antes de crear una cuenta. Selecciona el archivo .bab
   y carga la clave .txt. En el equipo original puedes dejar el campo de clave vacío.
4. Entra con tu cuenta habitual y revisa tus productos y recetas. Las sesiones anteriores se cierran.

**Restaurar desde un archivo** reemplaza todos los espacios del servidor actual. Para confirmar, escribe
REEMPLAZAR. También puedes restaurar una copia anterior .json o .db. La exportación JSON no está cifrada.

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
