/* Idiomas de la interfaz: español (base) e inglés. Estilo gettext: el texto en español es la clave.
 *   L("Hola, {name}", { name })  ->  "Hello, Ana" si el idioma activo es inglés.
 * Para agregar un idioma: un diccionario más y su código en LANGS. */
"use strict";

const LANGS = { es: "Español (Ecuador)", en: "English" };
const LOCALES = { es: "es-EC", en: "en" };

const MONTHS = {
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/* Idioma inicial: el elegido antes en este navegador; si no, el del navegador. */
let LANG = (() => {
  const saved = localStorage.getItem("lang");
  if (saved && LANGS[saved]) return saved;
  return (navigator.language || "es").toLowerCase().startsWith("es") ? "es" : "en";
})();
document.documentElement.lang = LOCALES[LANG];

function setLang(lang) {
  if (!LANGS[lang]) return;
  LANG = lang;
  localStorage.setItem("lang", lang);
  document.documentElement.lang = LOCALES[lang];
}

const EN = {
  "Respaldos automáticos desactivados": "Automatic backups are off",
  "Cada 24 horas mientras la app esté encendida. Se conservan los últimos {n} respaldos diarios cifrados.": "Every 24 hours while the app is running. The last {n} encrypted daily backups are kept.",
  "El último respaldo falló. Revisa el espacio libre, la carpeta y la clave de recuperación.": "The last backup failed. Check the available disk space, backup folder and recovery key.",
  "Última copia verificada · {date}": "Last verified backup · {date}",
  "Aún no hay copias. Puedes crear la primera ahora.": "No backups yet. You can create the first one now.",
  "Crear respaldo ahora": "Back up now",
  "Guardar clave de recuperación": "Save recovery key",
  "Descarga una copia y guarda la clave por separado, fuera de este equipo. Para recuperar los datos en otro equipo necesitas ambas.": "Download a backup and store the key separately, off this device. You'll need both to recover your data on another computer.",
  "Respaldos guardados": "Saved backups",
  "Descargar copia cifrada": "Download encrypted backup",
  "Respaldo verificado": "Backup verified",
  "Clave de recuperación": "Recovery key",
  "En el equipo original puedes dejar este campo vacío. Para una copia de otro equipo, elige el archivo de clave que guardaste.": "On the original computer you can leave this field empty. For a backup from another computer, choose the key file you saved.",
  "Archivo de clave (.txt)": "Key file (.txt)",
  "Restaurar copia": "Restore backup",
  "Selecciona el archivo de clave correcto": "Select the correct key file",
  "Sube tu respaldo (.bab, .json o .db) e inicia sesión con tu cuenta de siempre.": "Upload your backup (.bab, .json or .db) and sign in with your usual account.",
  "Respaldos automáticos": "Automatic backups",
  "Consultando respaldos…": "Looking up backups…",
  "Restaurar o exportar datos": "Restore or export data",
  "La exportación JSON contiene datos privados y claves sin cifrar. Guárdala en un lugar seguro.": "The JSON export includes private data and unencrypted keys. Keep it somewhere safe.",
  "Exportar JSON sin cifrar": "Export unencrypted JSON",
  "Restaurar reemplaza todos los datos de este servidor. Puedes usar un archivo .bab, .json o .db.": "Restoring replaces all data on this server. Choose a .bab, .json or .db file.",
  "Para actualizar BienAbasto Local, cierra la app y abre la nueva versión en este mismo equipo y usuario. Tus datos se guardan por separado.": "To update BienAbasto Local, quit the app and open the new version on this computer using the same user account. Your data is stored separately.",
  "Ver versión disponible": "View latest release",
  "Diario": "Daily",
  "Manual": "Manual",
  "Antes de restaurar": "Before restoring",
  "Costo por paquete": "Cost per pack",
  "Escribe el precio del paquete o el costo unitario. La app calcula el otro valor.": "Enter the pack price or the unit cost. The other value is calculated for you.",
  "Al llegar aquí se sugieren tandas.": "At this level, the app suggests how many batches to make.",
  "Ingredientes por tanda": "Ingredient cost per batch",
  "Revisa las unidades y completa el costo de cada ingrediente para ver el costo por tanda.": "Check the units and enter a cost for every ingredient to see the cost per batch.",
  "Acceso suspendido": "Access suspended",
  "Reactivar": "Reactivate",
  "Suspender acceso": "Suspend access",
  "¿Reactivar el acceso de {name}?": "Restore access for {name}?",
  "¿Suspender a {name}? Se cerrarán sus sesiones y cambiará el código de invitación. Se conserva el historial.": "Suspend {name}? All their sessions will close and the invite code will change. Past activity will be kept.",
  "Tandas": "Batches",
  "Compras": "Shop",
  "Revisar {n} tandas": "Review {n} batches",
  "Al desactivar la caducidad perderás las fechas y números de lote. ¿Continuar?": "Turning off expiry tracking will remove lot dates and numbers. Continue?",
  "Código de activación": "Activation code",
  "Lo proporciona quien instaló el servidor. También se usa para restaurar una copia.": "Provided by the person who set up the server. It is also required to restore a backup.",
  "El actualizador no responde. Pide a quien administra el servidor que revise el servicio.": "The updater is not responding. Ask the server administrator to check the service.",
  "Volver a intentar": "Try again",
  "Para reposterías, hogares, restaurantes, tiendas y oficinas": "For bakeries, homes, restaurants, shops and offices",
  "Ej. Panadería Central": "e.g. Central Bakery",
  "Zona horaria del negocio": "Business time zone",
  "Usar la del servidor": "Use the server time zone",
  "Preparar una tanda": "Make one batch",
  "Preparar {n} tandas": "Make {n} batches",
  "Registrar {n} tandas": "Record {n} batches",
  "Registrar venta": "Record sale",
  "Venta": "Sale",
  "Vender o usar": "Sell or use",
  "Se descontará el producto terminado. Sus ingredientes ya se descontaron al producir.": "This deducts the finished product. Ingredients were already deducted during production.",
  "Valor disponible": "Value of usable stock",
  "Total físico de {total} {u}, incluidos {expired} {u} vencidos. El conteo incluye todos los lotes.": "Physical stock is {total} {u}, including {expired} {u} past expiry. Count all lots.",
  "El archivo contiene datos privados y claves sin cifrar. Guárdalo en un lugar seguro.": "This file contains private data and unencrypted keys. Store it securely.",
  "Elige lo que vas a preparar. Si vendes donas, selecciona Donas y agrega la harina como ingrediente de su receta.": "Choose the item you make. For example, select Doughnuts and add flour to the recipe.",
  "Mis recetas": "My recipes",
  "Configurar otra receta": "Set up another recipe",
  "Revisa los lotes vencidos y los que vencen en los próximos {n} días. Solo puedes usar los vigentes.": "Review expired lots and those expiring in the next {n} days. You can only use unexpired lots.",
  "Cuenta también los lotes vencidos. Para retirarlos, usa Desechar.": "Include expired lots in your count. Use Discard to remove them.",
  "Tu primera receta": "Your first recipe",
  "Agrega los ingredientes. Si compras 1 kg de harina y usas gramos, ingresa 1000 g.": "Add your ingredients. If you buy 1 kg of flour and work in grams, enter 1000 g.",
  "Crea el producto terminado, por ejemplo, Donas en unidades.": "Add the finished product, for example, Doughnuts in pieces.",
  "En Producción, elige Donas, guarda su receta y revisa una tanda.": "In Production, select Doughnuts, save the recipe and review a batch.",
  "Usa − para retirar y + para agregar. Toca el nombre para editar.": "Use − to take stock out and + to add stock. Tap the name to edit.",
  // Generales
  " y ": " and ",
  "Cancelar": "Cancel", "Guardar": "Save", "Cerrar": "Close", "Eliminar": "Delete", "Editar": "Edit", "Nuevo": "New",
  "Agregar": "Add", "Agregar…": "Add…", "Quitar": "Remove", "Renombrar": "Rename", "Buscar": "Search", "Buscar…": "Search…",
  "Cargando…": "Loading…", "Nombre": "Name", "Notas": "Notes", "Nota": "Note", "Cantidad": "Quantity", "Unidad": "Unit",
  "Todos": "All", "Estado": "Status", "Tipo": "Type", "Valor": "Value", "Campo": "Field", "Opciones": "Options",
  "General": "General", "Push": "Push", "Correo": "Email", "correo": "email", "Fecha": "Date", "Texto": "Text",
  "Número": "Number", "Sí / No": "Yes / No", "Lista de opciones": "List of options", "Más": "More", "Menos": "Less",
  "Subir": "Move up", "Bajar": "Move down", "Asignar": "Assign", "Desactivar": "Turn off", "Generar otro": "Generate a new one",
  "Revisa los datos: ": "Check the data: ", "Sesión expirada": "Session expired", "Ahora no": "Not now",
  "Navegador": "Browser", "{browser} en {os}": "{browser} on {os}", "App de escritorio": "Desktop app", "Esta sesión": "This session",

  // Estados
  "Bien": "OK", "Por agotarse": "Running low", "Bajo mínimo": "Below minimum", "Agotado": "Out of stock",
  "Agotados": "Out of stock", "Por vencer": "Expiring soon", "Vencido": "Expired", "Por vencer o vencidos": "Expiring or expired",
  "Con control de caducidad": "With expiry tracking", "Requieren atención": "Need attention", "En buen nivel": "Well stocked",
  "Vence {date}": "Expires {date}", "{q} vencido": "{q} expired", "~{n} días restantes": "~{n} days left",
  "vence hoy": "expires today", "vence mañana": "expires tomorrow", "vence en {n} días": "expires in {n} days",
  "venció hace 1 día": "expired 1 day ago", "venció hace {n} días": "expired {n} days ago",
  "sin fecha": "no date", "caduca {date}": "expires {date}", "lote {lot}": "batch {lot}",

  // Acceso
  "Lleva el control de lo que tienes y genera tu lista de compras automáticamente.":
    "Keep track of what you have and get your shopping list made for you.",
  "Entrar": "Sign in", "Crear espacio": "Create workspace", "Unirme": "Join", "Tu nombre": "Your name", "Contraseña": "Password",
  "Mínimo 8 caracteres.": "At least 8 characters.", "Nombre del espacio": "Workspace name",
  "Ej. Casa, Restaurante Centro": "E.g. Home, Downtown Restaurant", "¿Para qué lo usarás?": "What will you use it for?",
  "(ajusta términos y catálogos; podrás cambiarlo)": "(sets terms and catalogs; you can change it later)",
  "Código de invitación": "Invite code", "Ej. A1B2C3": "E.g. A1B2C3",
  "Pídele el código a quien administra el espacio (Ajustes → Miembros).": "Ask the workspace admin for the code (Settings → Members).",
  "Crear y empezar": "Create and start", "¿Olvidaste tu contraseña?": "Forgot your password?",
  "Pide a quien administra el servidor que restablezca tu contraseña": "Ask the server administrator to reset your password",
  "Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva:": "Enter your email and we'll send you a link to choose a new password:",
  "Si el correo está registrado, te llegará un enlace en unos minutos": "If that email is registered, you'll get a link in a few minutes",
  "Elige una contraseña nueva": "Choose a new password", "Contraseña nueva": "New password", "Repítela": "Repeat it",
  "Guardar y entrar": "Save and sign in", "Volver a iniciar sesión": "Back to sign in", "Las contraseñas no coinciden": "The passwords don't match",
  "Repite la contraseña": "Repeat password",
  "Inicia sesión": "Sign in", "Entra con tu correo y contraseña.": "Use your email and password.",
  "Crea tu espacio": "Create your workspace", "Tu cuenta y un espacio nuevo para tu inventario, en un paso.": "Your account and a new workspace for your inventory, in one step.",
  "Únete a un espacio": "Join a workspace", "Usa el código de invitación que te compartieron.": "Use the invite code someone shared with you.",
  "Mostrar contraseña": "Show password", "Mostrar": "Show", "Ocultar": "Hide",
  "Siempre bien abastecido.": "Always well stocked.",
  "Lista de compras automática, con cantidades": "Automatic shopping list, with quantities",
  "Avisos antes de que algo se acabe o venza": "Alerts before anything runs out or expires",
  "Para hogar, restaurante, tienda u oficina": "For homes, restaurants, stores or offices",
  "Código abierto · tus datos en tu servidor": "Open source · your data on your server",
  "tu@correo.com": "you@email.com", "¿Primera vez?": "First time here?", "¿Ya tienes cuenta?": "Already have an account?", "Repite la nueva": "Repeat new password",
  "Abre BienAbasto desde la dirección del servidor (p. ej. http://localhost:8000), no como archivo": "Open BienAbasto from the server address (e.g. http://localhost:8000), not as a file",
  "Sin conexión a internet": "No internet connection",
  "No se pudo conectar con el servidor. Revisa que esté encendido e inténtalo de nuevo.": "Can't reach the server. Make sure it's running and try again.",
  "El servidor no responde ({code}). Inténtalo en un momento.": "The server isn't responding ({code}). Try again in a moment.",
  "Error del servidor ({code})": "Server error ({code})",
  "Contraseña actualizada": "Password updated",

  // Manual
  "Ayuda": "Help", "Manual de uso": "User manual", "Contenido": "Contents",
  "No se pudo cargar el manual": "The manual couldn't be loaded", "Revisa tu conexión e inténtalo de nuevo.": "Check your connection and try again.",
  // Navegación
  "Panel": "Dashboard", "Conteo": "Count", "Historial": "History", "Ajustes": "Settings",
  "Producción": "Production", "Receta": "Recipe", "Producto terminado": "Finished product",
  "Guarda una receta y registra cuántas tandas preparaste.": "Save a recipe and record how many batches you made.",
  "Elige un producto…": "Choose a product…", "Con receta": "Recipe set up",
  "Agrega el producto terminado y sus ingredientes al inventario.": "Add the finished product and its ingredients to inventory.",
  "Receta de {name}": "Recipe for {name}", "Editar receta": "Edit recipe", "Configurar receta": "Set up recipe",
  "Rendimiento por tanda: {q} {u}": "Yield per batch: {q} {u}", "Rendimiento por tanda": "Yield per batch",
  "Ingrediente eliminado": "Removed ingredient", "Número de tandas": "Number of batches", "Revisar tanda": "Review production",
  "Indica cuánto produce una tanda y qué cantidad usa de cada ingrediente.": "Enter the yield and the amount of each ingredient per batch.",
  "Agrega los ingredientes al inventario primero.": "Add the ingredients to inventory first.",
  "Ingrediente": "Ingredient", "Elige un ingrediente…": "Choose an ingredient…",
  "Cantidad por tanda": "Amount per batch", "Quitar ingrediente": "Remove ingredient", "Añadir ingrediente": "Add ingredient",
  "Escribe cada cantidad en la unidad que muestra el ingrediente.": "Enter each amount in the unit shown next to the ingredient.",
  "Guardar receta": "Save recipe", "Receta guardada": "Recipe saved",
  "Usa cantidades mayores que cero, con hasta cuatro decimales.": "Use amounts greater than zero with up to four decimal places.",
  "Cada ingrediente va una sola vez.": "List each ingredient once.",
  "Obtendrás {q} {u} de {name}.": "You'll make {q} {u} of {name}.",
  "Necesitas": "Required", "Disponible": "Available", "Faltante": "Shortage",
  "Registra la entrada de los ingredientes que faltan y vuelve a revisar.": "Restock the missing ingredients and review again.",
  "Caducidad (opcional)": "Expiry date (optional)", "Registrar una tanda": "Record production",
  "Producción registrada. Se actualizaron el inventario y la lista de compras.": "Production recorded. Inventory and the shopping list were updated.",

  // Panel
  "Hola, {name}": "Hi, {name}", "Así está tu inventario de {ws}.": "Here's how {ws} is stocked.",
  "Valor del inventario": "Inventory value", "En {list}": "In {list}", "Con vencidos ({n})": "With expired ({n})", "Por vencer ": "Expiring ",
  "¿Quieres que te avisemos en este dispositivo cuando algo se esté acabando, aunque la app esté cerrada?":
    "Want alerts on this device when something is running out, even with the app closed?",
  "Activar avisos": "Turn on alerts", "Avisos activados en este dispositivo": "Alerts turned on for this device",
  "Avisos desactivados en este dispositivo": "Alerts turned off for this device",
  "Lotes vencidos o que vencen en los próximos {n} días. Úsalos primero o deséchalos.":
    "Batches that expired or expire in the next {n} days. Use them first or discard them.",
  "Ver {list} →": "View {list} →", "Todo en orden ✓": "All good ✓", "No hay nada que {verb} por ahora.": "Nothing to {verb} for now.",
  "Aún no tienes {items}": "You have no {items} yet", "Empieza agregando lo que tienes.": "Start by adding what you have.",
  "Ir a {items}": "Go to {items}", "Avisos": "Alerts", "Registrado": "Recorded", "Desechado": "Discarded",
  "{q} {u} de {name}": "{q} {u} of {name}", "¿Desechar {what}? Se registra como merma.": "Discard {what}? It will be recorded as waste.",
  "{ws}: hay que reabastecer": "{ws}: time to restock",

  // Artículos
  "Usa − / + al consumir o reponer; toca una fila para editarla.": "Use − / + when you use or restock; tap a row to edit it.",
  "📷 Escanear": "📷 Scan", "+ Nuevo": "+ New", "Escanear código de barras": "Scan barcode", "Sin resultados": "No results",
  "Prueba con otros filtros.": "Try other filters.", "Agrega tu primer {item}": "Add your first {item}",
  "Indica cuánto tienes y el mínimo; la app arma la lista de compras por ti.": "Enter how much you have and the minimum; the app builds the shopping list for you.",
  "Importar CSV": "Import CSV", "Escribir cantidad exacta": "Type the exact quantity",
  "Cantidad de {name}: {q} {u} · Toca para cambiar": "Quantity of {name}: {q} {u} · Tap to change",
  "Agregar {name}": "Add {name}", "¿Cuánto {name} hay ahora? ({u})": "How much {name} is there now? ({u})",
  "Cantidad inválida": "Invalid quantity",
  "Agregar {q} {u}": "Add {q} {u}",
  "Guardar existencia": "Save stock",
  "Actualizaciones": "Updates",
  "El actualizador del servidor no está conectado": "The server updater is not connected",
  "El actualizador se está iniciando.": "The updater is starting.",
  "Buscando una versión nueva…": "Checking for a new version…",
  "Guardando una copia y actualizando. La app volverá en unos momentos.": "Backing up and updating. The app will be back shortly.",
  "Actualización completada.": "Update complete.",
  "No se pudo completar la operación. Revisa la conexión e inténtalo de nuevo.": "The operation failed. Check your connection and try again.",
  "La actualización falló y se restauró la versión anterior de la app.": "The update failed. The previous app version was restored.",
  "Esperando conexión con el servidor…": "Waiting for the server…",
  "Hay una actualización disponible.": "An update is available.",
  "Ya tienes la versión más reciente.": "You have the latest version.",
  "Versión instalada: {version}": "Installed version: {version}",
  "Última versión: {version}": "Latest version: {version}",
  "Buscar actualizaciones": "Check for updates",
  "Actualizar BienAbasto": "Update BienAbasto",
  "¿Actualizar BienAbasto? La app dejará de responder brevemente mientras se reinicia.":
    "Update BienAbasto? The app will be briefly unavailable while it restarts.",

  // Ficha del artículo
  "Unidad de medida": "Unit of measure",
  "Usa unidades para contar, g para gramos o kg para kilogramos. Usa la misma medida para todas las cantidades del artículo.":
    "Use pcs to count individual items, g for grams or kg for kilograms. Use the same unit for all quantities of this item.",
  "Ejemplos: 12 unidades por docena, 500 g por bolsa o 0,5 kg por bolsa.": "Examples: 12 pieces per dozen, 500 g per bag or 0.5 kg per bag.",
  "Costo por unidad de medida": "Cost per unit of measure",
  "Escribe una unidad de medida": "Enter a unit of measure",
  "¿Cambiar de {old} a {new}? Las cantidades guardadas conservarán su valor numérico.":
    "Change from {old} to {new}? Saved quantities will keep their numeric values.",
  "Existencia actual": "Current stock", "Mínimo (punto de reorden)": "Minimum (reorder point)",
  "Al llegar aquí se agrega a la lista.": "At this level it's added to the list.", "Nivel ideal": "Target level",
  "Cuánto quieres tener tras {verb}. 0 = el doble del mínimo.": "How much you want after you {verb}. 0 = twice the minimum.",
  "Se compra en múltiplos de": "Bought in multiples of", "Ej. 12 si viene por docena.": "E.g. 12 if sold by the dozen.",
  "Costo unitario": "Unit cost", "Días de entrega": "Lead time (days)", "(general)": "(default)",
  "Código de barras / SKU": "Barcode / SKU", "Escanear": "Scan", "Escanear código": "Scan code",
  "Buscar nombre del producto (Open Food Facts)": "Look up the product name (Open Food Facts)", "Buscar nombre por código": "Look up name by code",
  "Controlar caducidad": "Track expiry", "· por lote; se usa primero lo que vence antes": "· by batch; what expires first is used first",
  "Caducidad de lo que tienes": "Expiry of what you have", "Lote (opcional)": "Batch (optional)", "Cargando lotes…": "Loading batches…",
  "Al activarlo, lo que ya tienes queda como un lote «sin fecha» que puedes fechar después.":
    "When turned on, what you already have becomes a “no date” batch you can date later.",
  "Otros datos": "Other details",
  "(libres, solo para este {item}; los campos fijos se definen en Ajustes)": "(free-form, only for this {item}; fixed fields are set in Settings)",
  "+ Dato": "+ Detail", "Consumo promedio: {r} {u}/día": "Average use: {r} {u}/day",
  " · alcanza para ~{n} días": " · lasts ~{n} days", " · aún sin historial suficiente para pronosticar": " · not enough history to forecast yet",
  "Escribe o escanea un código primero": "Type or scan a code first", "No se encontró en Open Food Facts": "Not found on Open Food Facts",
  "¿Usar el nombre «{name}»?": "Use the name “{name}”?", "Datos del producto cargados": "Product details loaded",
  "Escanear código del artículo": "Scan the item's code", "Guardado": "Saved",
  "¿Eliminar «{name}»? Se conserva su historial.": "Delete “{name}”? Its history is kept.", "Eliminado": "Deleted",
  "Caduca": "Expires", "Lote": "Batch", "Caducidad del lote": "Batch expiry", "Desechar": "Discard",
  "Desechar este lote (merma)": "Discard this batch (waste)", "No hay existencia registrada en lotes.": "No stock recorded in batches.",
  "¿Desechar {q} {u} de {name}? Se registra como merma.": "Discard {q} {u} of {name}? It will be recorded as waste.",
  "Caducidad actualizada": "Expiry updated", "Lote actualizado": "Batch updated", "Lote desechado": "Batch discarded",

  // Escáner y ficha rápida
  "Escanea lo que vas comprando": "Scan items as you shop", "Escanear {item}": "Scan {item}",
  "Cada código escaneado se marca como comprado en la lista.": "Each scanned code is checked off the list.",
  "Hay": "In stock:", " · mínimo {q}": " · minimum {q}", " · el más próximo vence {date}": " · next expiry {date}",
  "Caduca (para «Agregar»)": "Expires (for “Add”)", "Hay esto": "Set to this",
  "La cantidad escrita pasa a ser la existencia": "The typed quantity becomes the stock",
  "Registrar merma": "Record waste", "Se tiró, venció o se echó a perder: no cuenta como consumo": "Thrown away, expired or spoiled: not counted as usage",
  "Seguir escaneando después": "Keep scanning afterwards", "Editar {item}": "Edit {item}",
  "¿Agregar sin fecha de caducidad? Podrás fecharlo después en la ficha.": "Add without an expiry date? You can date it later.",
  "{name}: ahora hay {q} {u}": "{name}: now {q} {u}", "✓ {name} en el carrito": "✓ {name} in the cart",
  "Código no registrado": "Unknown code", "El código {code} no pertenece a ningún {item}.": "The code {code} doesn't belong to any {item}.",
  "+ Crear {item} nuevo con este código": "+ Create a new {item} with this code", "Asignarlo a uno existente…": "Assign it to an existing one…",
  "Elige uno de la lista": "Pick one from the list", "Código asignado a {name}": "Code assigned to {name}",

  // Notificaciones push
  "Este navegador no admite notificaciones push": "This browser doesn't support push notifications",
  "Las notificaciones requieren HTTPS (túnel o dominio)": "Notifications require HTTPS (tunnel or domain)",
  "Permiso de notificaciones denegado": "Notification permission denied",

  // Conteo
  "Conteo rápido": "Quick count",
  "Recorre tus {locations} y anota cuánto hay de cada cosa. Lo que baje se registra como consumo para mejorar el pronóstico.":
    "Walk through your {locations} and note how much of each thing there is. Anything that went down is recorded as usage to improve the forecast.",
  "Sin {x}": "No {x}", "mín. {q} {u}": "min. {q} {u}", "Guardar conteo": "Save count", "1 cambio": "1 change", "{n} cambios": "{n} changes",
  "No hay cambios": "No changes", "Conteo guardado ({n})": "Count saved ({n})", "No hay nada que contar todavía": "Nothing to count yet",
  "Agrega {items}": "Add {items}",

  // Lista de compras
  "Se arma sola con lo que está bajo mínimo o por agotarse. Marca lo que compres y al final pulsa «Terminar».":
    "It builds itself from what's below minimum or running low. Check off what you buy and press “Finish” at the end.",
  "Copiar texto": "Copy text", "Enviar por correo": "Send by email", "Recalcular": "Recalculate",
  "Descarta tus cambios y vuelve a la sugerencia": "Discard your changes and go back to the suggestion",
  "Agregar algo más a la lista…": "Add something else to the list…", "No falta nada 🎉": "Nothing missing 🎉",
  "Cuando algo llegue a su mínimo aparecerá aquí automáticamente.": "When something reaches its minimum it will show up here automatically.",
  "Agregado a mano": "Added manually", " · hay {q}": " · have {q}", "Comprado: {name}": "Bought: {name}",
  "Cantidad de {name}": "Quantity of {name}", "Quitar {name}": "Remove {name}", "En el carrito ({n})": "In the cart ({n})",
  "{a} de {b} listos": "{a} of {b} done", " · estimado {m}": " · estimated {m}", "Terminar y sumar al inventario": "Finish and add to inventory",
  "Compras anteriores": "Past purchases", "Aún no hay compras registradas.": "No purchases recorded yet.",
  "¿Descartar tus cambios en las cantidades sugeridas?": "Discard your changes to the suggested quantities?",
  "¿Enviarla a todos los miembros del espacio? (Cancelar = solo a mí)": "Send it to all workspace members? (Cancel = only me)",
  "Lista enviada a 1 correo": "List sent to 1 email", "Lista enviada a {n} correos": "List sent to {n} emails", "Lista copiada; pégala en WhatsApp, notas, correo…": "List copied; paste it into WhatsApp, notes, email…",
  "¡Listo! Inventario actualizado": "Done! Inventory updated", "Lista de compras": "Shopping list",

  // Historial
  "Todos los movimientos de existencias.": "Every stock movement.", "Ver todos": "View all", "Sin movimientos": "No movements",
  "Entrada": "Stock in", "Ajuste": "Adjustment", "Merma": "Waste", "Merma (vencido)": "Waste (expired)", "Compra": "Purchase",
  "Existencia inicial": "Initial stock", "Edición": "Edited", "Importación": "Imported", "Cambio": "Change", "Queda": "Left", "Quién": "Who",

  // Ajustes
  "Adapta la app a tu forma de trabajar.": "Make the app fit the way you work.", "Moneda": "Currency",
  "Cada cuántos días {verb}": "How often you {verb} (days)", "La lista cubrirá lo que consumes en este periodo.": "The list will cover what you use in this period.",
  "Días de entrega (general)": "Lead time (default, days)", "Tiempo entre pedir y recibir. 0 si compras tú mismo.": "Time between ordering and receiving. 0 if you shop yourself.",
  "Días para calcular consumo": "Days used to calculate usage", "Avisar caducidad con": "Expiry warning (days ahead)",
  "Días de anticipación antes de que venza un lote.": "How many days before a batch expires to warn you.",
  "Unidades disponibles": "Available units", "Separadas por coma.": "Comma-separated.", "Avisos externos": "External alerts",
  "Webhook (opcional)": "Webhook (optional)", "https://…": "https://…",
  "Recibe un POST JSON por cada aviso. Compatible con Slack, Discord, ntfy.sh, n8n, Zapier, Make…":
    "Receives a JSON POST for each alert. Works with Slack, Discord, ntfy.sh, n8n, Zapier, Make…",
  "Terminología": "Terminology", "Cargar plantilla:": "Load template:", "Probar webhook": "Test webhook", "Guardar ajustes": "Save settings",
  "Solo quien administra el espacio puede cambiar los ajustes generales.": "Only the workspace admin can change the general settings.",
  "Nuevo: {item}": "New {item}", "Editar: {item}": "Edit {item}", "Cualquier {x}": "Any {x}",
  "Artículo (singular)": "Item (singular)", "Artículos (plural)": "Items (plural)", "Categoría": "Category", "Categorías": "Categories",
  "Ubicación": "Location", "Ubicaciones": "Locations", "Proveedor": "Supplier", "Palabra para reabastecer": "Word for restocking", "Palabra para consumir": "Word for using",
  "Miembros": "Members", "Para invitar a alguien, comparte este código; lo usará en «Unirme»:": "To invite someone, share this code; they'll use it under “Join”:",
  "Importar / exportar": "Import / export", "CSV con columnas:": "CSV with columns:",
  ", y una por cada campo propio ({list})": ", plus one per custom field ({list})", "Si el nombre ya existe se actualiza.": "Existing names are updated.",
  "Exportar CSV": "Export CSV", "Mi cuenta": "My account", "Contraseña actual": "Current password", "Nueva contraseña": "New password",
  "Cambiar contraseña": "Change password", "Sesiones y dispositivos": "Sessions and devices",
  "Navegadores y apps de escritorio (barra de menú de macOS, bandeja de Windows) conectados a tu cuenta.":
    "Browsers and desktop apps (macOS menu bar, Windows tray) signed in to your account.",
  "Sesión: {email}": "Session: {email}", "Cerrar sesión": "Sign out", "Ajustes guardados": "Settings saved",
  "¿Aplicar la plantilla «{name}»? Actualiza los nombres predeterminados y agrega unidades, categorías, ubicaciones y campos.":
    "Apply the “{name}” template? This updates default terms and adds units, categories, locations and fields.",
  "Plantilla aplicada": "Template applied", "El código anterior dejará de funcionar. ¿Continuar?": "The previous code will stop working. Continue?",
  "Mensaje de prueba enviado": "Test message sent", "¿Eliminar? Los artículos asignados quedarán sin asignar.": "Delete? Assigned items will be left unassigned.",
  "Nuevo nombre": "New name", "Contraseña actualizada; se cerraron tus otras sesiones": "Password updated; your other sessions were signed out",
  "Último uso: {date}": "Last used: {date}", "¿Cerrar esa sesión? Tendrá que volver a iniciar sesión.": "Sign out that session? It will have to sign in again.",
  "Sesión cerrada": "Session signed out", "Idioma": "Language",
  "también para tus correos y notificaciones": "also for your emails and notifications", "Idioma del espacio": "Workspace language",
  "Se usa en el webhook y como idioma inicial de quien se une.": "Used for the webhook and as the default for people who join.",

  // Servidor (avanzado)
  "Administra": "Admin", "Miembro": "Member", "Servidor": "Server", "Importados: {a} nuevos, {b} actualizados": "Imported: {a} new, {b} updated",
  "Definido en el archivo .env del servidor": "Set in the server's .env file", "Avanzado": "Advanced",
  "Correo listo": "Email ready", "Correo sin configurar": "Email not set up",
  "Ajustes de toda la instalación, para todos los espacios. Solo tú los ves porque administras el servidor.":
    "Settings for the whole installation, across all workspaces. Only you can see them because you run the server.",
  "Correo de salida": "Outgoing email",
  "Con él se envían los avisos por correo y los enlaces para recuperar la contraseña.": "Used to send email alerts and password reset links.",
  "Proveedor": "Provider", "Elige tu proveedor…": "Choose your provider…", "Otro (lo escribo yo)": "Other (enter it myself)",
  "Servidor SMTP": "SMTP server", "Puerto": "Port", "Seguridad": "Security", "Ninguna": "None", "Usuario": "Username",
  "Guardada. Déjala vacía para conservarla.": "Saved. Leave it empty to keep it.", "Remitente": "Sender", "(opcional)": "(optional)",
  "Si lo dejas vacío se usa el usuario.": "If empty, the username is used.", "Borrar contraseña": "Delete password",
  "Enviar correo de prueba": "Send test email", "Acceso": "Access", "Dirección pública": "Public address", "Usar esta": "Use this one",
  "La dirección con la que se abre la app (túnel o dominio). Se usa en los enlaces de los correos.":
    "The address people use to open the app (tunnel or domain). Used for links in emails.",
  "Permitir crear espacios nuevos": "Allow creating new workspaces",
  "Desactívalo cuando ya estén todos; los demás pueden unirse con un código de invitación.":
    "Turn it off once everyone is in; others can still join with an invite code.",
  "Guardar ajustes del servidor": "Save server settings", "Ajustes del servidor guardados": "Server settings saved",
  "Abrir": "Open", "Enviando…": "Sending…",
  "Correo de prueba enviado a {email}. Si llegó, guarda los ajustes.": "Test email sent to {email}. If it arrived, save the settings.",
  "¿Borrar la contraseña del correo? Dejarán de enviarse correos hasta que pongas otra.":
    "Delete the email password? No emails will be sent until you add another one.",
  "Contraseña borrada": "Password deleted",
  "Gmail pide una contraseña de aplicación, no la de siempre: Cuenta de Google → Seguridad → Verificación en dos pasos (actívala) → Contraseñas de aplicaciones.":
    "Gmail needs an app password, not your usual one: Google Account → Security → 2-Step Verification (turn it on) → App passwords.",
  "iCloud pide una contraseña específica para apps: Cuenta de Apple → Inicio de sesión y seguridad → Contraseñas específicas para apps.":
    "iCloud needs an app-specific password: Apple Account → Sign-In and Security → App-Specific Passwords.",
  "Yahoo pide una contraseña de aplicación: Seguridad de la cuenta → Generar contraseña de aplicación.":
    "Yahoo needs an app password: Account security → Generate app password.",
  "Si tienes verificación en dos pasos, usa una contraseña específica de aplicación de Zoho.":
    "If you use two-factor authentication, use a Zoho application-specific password.",
  "Usuario: el «login SMTP» de Brevo. Contraseña: una clave SMTP. El remitente debe estar verificado en Brevo.":
    "Username: your Brevo “SMTP login”. Password: an SMTP key. The sender must be verified in Brevo.",

  // Copias de seguridad y migración
  "¿Vienes de otra instalación?": "Coming from another installation?",
  "Sube tu copia (.json) o tu base de datos anterior (.db) y entra con tu cuenta de siempre.": "Upload your backup (.json) or your previous database (.db) and sign in with your usual account.",
  "Restaurar una copia…": "Restore a backup…", "Restaurando…": "Restoring…",
  "Listo: {users} usuario(s) y {items} artículo(s). Entra con tu correo y contraseña de siempre.": "Done: {users} user(s) and {items} item(s). Sign in with your usual email and password.",
  "Copias de seguridad y migración": "Backups and migration",
  "La copia lleva todos los datos del servidor: espacios, cuentas, artículos, historial, lotes, compras y estos ajustes. Sirve de respaldo y para mudarte a otro servidor: descárgala aquí y súbela en el nuevo, en su primera pantalla o en esta tarjeta.":
    "The backup holds all the server's data: workspaces, accounts, items, history, batches, purchases and these settings. Use it as a backup or to move to another server: download it here and upload it on the new one, on its first screen or in this card.",
  "Descargar copia": "Download backup", "Restaurar desde un archivo…": "Restore from a file…",
  "Restaurar reemplaza todos los datos de este servidor. Acepta una copia (.json) o una base de datos de BienAbasto (.db); la de la versión sin Docker está en backend/data/bienabasto.db.":
    "Restoring replaces all data on this server. It accepts a backup (.json) or a BienAbasto database (.db); the one from the version without Docker is in backend/data/bienabasto.db.",
  "Copia descargada": "Backup downloaded", "REEMPLAZAR": "REPLACE", "Restauración cancelada": "Restore cancelled",
  "Esto borra TODOS los datos de este servidor y los reemplaza por los de «{file}». No se puede deshacer; descarga antes una copia si la necesitas.\n\nEscribe {word} para continuar:":
    "This deletes ALL data on this server and replaces it with the data in “{file}”. It can't be undone; download a backup first if you need one.\n\nType {word} to continue:",

  // Campos propios
  "Campos de los {items}": "Fields for {items}",
  "Datos extra que lleva cada {item} en este espacio. Se validan según su tipo, se pueden buscar y salen en el CSV. La caducidad no va aquí: se activa por {item} con «Controlar caducidad» y se lleva por lote.":
    "Extra details every {item} in this workspace has. They're validated by type, searchable and included in the CSV. Expiry doesn't go here: turn on “Track expiry” per {item} and it's tracked by batch.",
  "Aún no hay campos propios.": "No custom fields yet.", "+ Campo": "+ Field", "Guardar campos": "Save fields", "Campos guardados": "Fields saved",
  "Ej. Marca, Talla, Color": "E.g. Brand, Size, Color", "Quitar campo": "Remove field",
  "Separadas por coma: Ambiente, Refrigerado, Congelado": "Comma-separated: Ambient, Refrigerated, Frozen",
  "Mostrar en la lista de {items}": "Show in the {items} list",
  "¿Quitar «{label}»? Los valores ya capturados se conservan como datos libres.": "Remove “{label}”? Values already entered are kept as free-form details.",

  // Mis notificaciones
  "Mis notificaciones": "My notifications",
  "Te avisamos cuando algo llega al mínimo, se agota o se va a acabar antes de tu próxima compra.":
    "We'll let you know when something hits its minimum, runs out or will run out before your next shop.",
  "Llegan al celular o la computadora aunque la app esté cerrada.": "They reach your phone or computer even when the app is closed.",
  "El servidor no tiene habilitadas las notificaciones push.": "Push notifications aren't enabled on the server.",
  "Requieren abrir la app por HTTPS (túnel o dominio).": "They require opening the app over HTTPS (tunnel or domain).",
  "En iPhone/iPad: toca Compartir → «Agregar a pantalla de inicio», abre la app desde ahí y activa los avisos.":
    "On iPhone/iPad: tap Share → “Add to Home Screen”, open the app from there and turn on alerts.",
  "Este navegador no admite notificaciones push.": "This browser doesn't support push notifications.",
  "Bloqueaste las notificaciones para este sitio; actívalas en la configuración del navegador.":
    "You blocked notifications for this site; turn them on in your browser settings.",
  "Activas en este dispositivo": "On for this device", "Activar en este dispositivo": "Turn on for this device",
  "El servidor no tiene correo configurado.": "The server has no email configured.", "Recibir avisos": "Receive alerts",
  "Enviarme una prueba": "Send me a test", "Recibirás avisos por correo": "You'll get alerts by email",
  "Ya no recibirás avisos por correo": "You'll no longer get alerts by email", "push a {a} de 1 dispositivo": "push to {a} of 1 device", "push a {a} de {b} dispositivos": "push to {a} of {b} devices",
  "Prueba enviada: {what}": "Test sent: {what}", "No hay canales activos para probar": "No active channels to test",

  // Escáner (scanner.js)
  "Escanear código": "Scan code", "Iniciando cámara…": "Starting camera…", "Apunta al código": "Point at the code",
  "Cargando lector…": "Loading scanner…", "…o escribe / usa un lector USB": "…or type it / use a USB scanner", "Usar": "Use",
  "La cámara solo funciona con HTTPS o en localhost. Ábrela con el túnel o tu dominio para escanear; mientras, escribe el código.":
    "The camera only works over HTTPS or on localhost. Open the app through your tunnel or domain to scan; meanwhile, type the code.",
  "Permiso de cámara denegado. Actívalo en el navegador o escribe el código.": "Camera permission denied. Allow it in your browser or type the code.",
  "No se encontró una cámara. Escribe el código.": "No camera found. Type the code.", "No se pudo abrir la cámara.": "The camera couldn't be opened.",
  "No se pudo cargar el lector (¿sin internet?)": "The scanner couldn't be loaded (no internet?)",
};

function L(s, vars) {
  let out = (LANG === "en" && EN[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return out;
}
