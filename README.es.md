# Audio Stickers (Android)

*[Read in English](README.md)* · La app está en **español e inglés** (mira *Idioma* más abajo).

Una app de Android para hacer **stickers de WhatsApp con sonido** en tu móvil. Elige una foto, un GIF o un vídeo, añade un sonido (el del propio vídeo, un archivo de audio o una grabación) y envíalo como sticker con sonido. El sonido es opcional: sin él tienes un sticker normal (mudo), que también puede moverse. No necesitas el creador de stickers con sonido de WhatsApp.

> No oficial. Funciona abriendo WhatsApp Web dentro de la app, así que puede dejar de funcionar cuando WhatsApp cambie WhatsApp Web.

## Instalar (en el móvil)

1. En tu móvil, abre **<https://github.com/Xuplus/StickerMaker/releases/latest/download/AudioStickers.apk>**. Si el repositorio es privado, inicia sesión antes en GitHub en el navegador.
2. Abre el archivo descargado. Si Android lo pide, permite que tu navegador *instale apps desconocidas* y toca **Instalar**.
3. Actualizaciones: la app busca versiones nuevas por sí sola (como mucho dos veces al día) y te ofrece instalarlas, con unas breves *Novedades*. También puedes buscarlas en la página **Ajustes** del panel (el engranaje de arriba) o en el menú de pulsación larga (**Buscar actualizaciones**). Tu vínculo con WhatsApp y tus stickers se conservan.

(Si el repositorio es privado, la app no ve las versiones nuevas por sí sola: la sección *Updates while the repository is private* del [README en inglés](README.md) explica cómo arreglarlo.)

## La primera vez: vincular WhatsApp

La app abre WhatsApp Web, que hay que vincular como uno de tus dispositivos. Una **guía** en la parte de abajo de la pantalla te lleva paso a paso y avanza sola a medida que lo haces (se tarda un minuto):

1. **Paso 1:** toca **Iniciar sesión con número de teléfono** en la página de inicio de sesión (la guía lo rodea en verde; **Tócalo por mí** lo toca por ti).
2. **Paso 2:** elige tu país, escribe el número de teléfono de tu WhatsApp y toca **Siguiente**.
3. **Paso 3:** la guía muestra el código de 8 caracteres en grande, con **Copiar código** y **Abrir WhatsApp**. En WhatsApp, toca **⋮ → Dispositivos vinculados → Vincular un dispositivo → Vincular con el número de teléfono** y escribe el código. (WhatsApp también puede mostrar una notificación para introducir el código: tocarla también sirve.) Tu WhatsApp también puede estar en otro móvil: haz lo mismo allí.
4. Vuelve a la app: tus chats se cargan y la guía dice **WhatsApp está vinculado**.

Mientras escribes el código en WhatsApp, una notificación **Vinculando WhatsApp…** mantiene esta app activa en segundo plano (si no, Android la congela y WhatsApp Web se queda en *Iniciando sesión…*). Mientras tanto, no cierres la app desde las apps recientes. La notificación desaparece cuando está vinculado, o a los 5 minutos. Si WhatsApp sigue en *Iniciando sesión…*, la guía lo dice tras unos 40 segundos: mira *⋮ → Dispositivos vinculados* en WhatsApp y toca **Recargar WhatsApp** (si el dispositivo aparece, normalmente termina entonces; si no, vuelve a intentarlo o usa el código QR).

**¿No funciona el código? Usa el código QR** (al final de la guía) explica la otra forma. Si tu WhatsApp está en otro móvil, escanea con él el código QR de esta pantalla. Si está en este mismo móvil, WhatsApp no puede escanear su propia pantalla: haz una foto del código QR con un segundo móvil o una tableta y, en WhatsApp en este móvil, toca **⋮ → Dispositivos vinculados → Vincular un dispositivo** y apunta la cámara a esa foto. Date prisa: el código QR cambia cada pocos segundos. **Mostrar el código QR** vuelve a él desde las pantallas del número de teléfono.

Puedes hacer pequeña la guía (**˅**) y volver a abrirla con el botón de abajo; también se hace pequeña sola mientras escribes en la página de WhatsApp. La página de WhatsApp se puede usar con normalidad debajo de ella. Si abres el panel antes de vincular, te lo avisa, y **Enséñame cómo** vuelve a mostrar la guía. Puedes hacer stickers antes de vincular; para enviarlos hace falta. Pellizca para ampliar si la página de WhatsApp se ve pequeña, o cambia el ancho en Ajustes. El zoom es solo para la página de WhatsApp: el panel de stickers siempre se abre a su tamaño normal y no se amplía (pellizcar dentro del cuadrado sigue encuadrando tu imagen).

## Hacer un sticker

1. Toca el **botón verde** (un sticker con ondas de sonido). El panel sube desde abajo (para cerrarlo, toca ×, usa el botón Atrás de Android o tira hacia abajo de su barra de arriba). Empieza con una bienvenida: **Elegir foto, GIF o vídeo**, **Remezclar un sticker de este chat** (si tienes un chat abierto en WhatsApp) y *Tus últimos stickers*. Los siguientes pasos aparecen cuando llegas a ellos: *Sonido* y *Crear* cuando tienes una imagen, *Enviar* cuando el sticker está hecho.
2. **Imagen:** elige una foto, un GIF o un vídeo. Elige **varias fotos a la vez** para una presentación. El cuadrado es tu sticker: pellizca para ampliar y arrastra para mover la imagen; doble toque, o *Imagen entera* / *Llenar el cuadrado*, para alternar entre verla entera y llenar el cuadrado. En un vídeo, elige la parte que quieres en la tira de fotogramas.

   **Efectos** (las herramientas bajo el cuadrado, todas a la vista: toca una para ver sus opciones; un punto marca las que usas. El cuadrado los muestra en directo y se queda arriba mientras recorres las opciones; ▶ reproduce la vista previa y *Quitar efectos* lo deshace todo):
   - **Encuadre:** *Espejo* y *Boca abajo*.
   - **Recorte:** **Quitar el fondo** deja la persona, mascota o cosa del primer plano y hace transparente el resto, como un sticker de verdad. Funciona en el móvil (ML Kit de Google, con los servicios de Google Play); la foto no se sube. Después elige un **Contorno blanco** y una **Sombra**. **Quitar o recuperar partes** ajusta el resultado: toca a una persona o cosa para quitarla, *Dejar solo* deja únicamente lo que toques y *Recuperar* trae de vuelta algo difuminado, así que de una foto de dos personas puedes hacer el sticker de una sola. Si se tocan, la **Selección inteligente** (descarga opcional de 20 MB) las distingue. *Borrar* y *Restaurar* son pinceles; pellizca para acercarte. *Empezar de nuevo* vuelve al recorte automático y *Listo* aplica los cambios. En GIF y vídeos se hace fotograma a fotograma, con el progreso y *Cancelar*.
   - **Partes** (fotos): haz que se mueva *una parte* de la imagen: una barriga que tiembla, una mandíbula que habla, un brazo que saluda, una cabeza que sigue el ritmo. Toca lo que debe moverse, elige el movimiento (Gelatina, Rebotar, Balancear, Latir, Estirar, Temblar, Onda) y cuándo (Constante, Al ritmo, Con el sonido, Con los sonidos extra). La **Selección inteligente** (una descarga de 20 MB, solo una vez) toma la forma exacta de lo que tocas.
   - **Filtros**, **Animar** (temblar, latir con el sonido, girar, bambolear, rebotar, zoom lento, y fundidos), **Texto** (subtítulos de meme) y **Velocidad** (vídeos y GIF: de ½× a 3×, adelante, al revés o bumerán).
3. **Sonido:** *Vídeo* (el sonido del clip), *Archivo*, *Grabar*, *Buscar* (sonidos de memes de myinstants.com, o vídeos de **YouTube**: busca o pega un enlace, escúchalo ahí mismo, desliza hasta el momento que quieras y toca **Usar desde 0:42**; después eliges la parte exacta) o *Ninguno*. YouTube cambia a menudo, así que puede dejar de funcionar hasta que haya una actualización.

   **Efectos de sonido:** *Cortar*, *Velocidad* (con *Mantener el tono de voz*), *Bucle* (*Repetir* o *Bucle perfecto*), *Tono*, *Efectos* (graves potentes, catedral, eco, robot, 8 bits…), *Superponer* y *Volumen*.

   **Sonidos extra:** pon sonidos cortos encima, cada uno en su momento (un golpe en el remate, una risa al final).
4. **Crear:** la app elige el tamaño y los fotogramas por segundo que caben en el límite de 1 MB de WhatsApp. **Detalles del sticker** guarda el nombre del paquete, el autor y *Fotogramas de vídeo exactos*.
5. **Enviar** (aparece cuando el sticker está hecho): **Enviar al chat abierto**, **Enviar a «Tú» y elegir chats…**, **Solo guardar en el chat «Tú»**, **Guardar archivos en Descargas** o **Añadir a un paquete de WhatsApp** (mira *Paquetes* más abajo; no necesita WhatsApp Web).

**Deshacer / Rehacer** (las flechas de arriba) recorren tus cambios. Los mensajes de algo que quitaste o restableciste tienen su propio botón **Deshacer**. El móvil da un toque suave al elegir una opción y una vibración corta cuando un sticker está listo o enviado.

**Mis stickers** (el botón de cuadrícula de arriba): cada sticker que creas se guarda en el móvil. Tócalo para reproducirlo, enviarlo otra vez, guardar sus archivos o **Editar de nuevo** tal como lo dejaste. **Mantén pulsado** un sticker para acciones rápidas. Borrar pregunta antes.

**Paquetes: tus stickers en la bandeja de stickers de WhatsApp.** Con WhatsApp 2.26.48.10 o más nuevo, la app puede añadir paquetes de tus stickers directamente a WhatsApp, con sus sonidos, de la forma oficial que usan las apps de stickers. Salen en la bandeja de stickers de todos los chats, listos para enviar, y no necesitan WhatsApp Web. Están en la pestaña **Paquetes** de Mis stickers:
- **Paquete nuevo**: ponle nombre, luego **Añadir stickers** y toca los que quieras. Un paquete lleva de 3 a 30 stickers, de hasta 10 segundos cada uno (los más largos salen en gris y dicen por qué).
- **Añadir a WhatsApp** prepara cada sticker como lo quiere WhatsApp y abre la ventana de WhatsApp para añadir el paquete: toca **Añadir** allí. Los stickers grandes se aligeran (WhatsApp acepta 500 KB como mucho) y las fotos fijas reciben una animación corta para caber en un paquete de stickers animados. Tarda unos segundos por sticker; la página del paquete muestra el progreso, con **Parar**.
- Para enviar uno, abre un chat en WhatsApp, toca el botón de stickers, elige el paquete y toca un sticker. En el chat se oye su sonido.
- Toca un sticker del paquete para cambiar su emoji, hacerlo el icono del paquete, moverlo o sacarlo (con **Deshacer**). Luego **Actualizar en WhatsApp** envía los cambios. Si WhatsApp sigue mostrando el paquete antiguo, cierra su bandeja de stickers y ábrela otra vez.
- La página de un sticker, su menú de pulsación larga y el paso *Enviar* tienen **Añadir a un paquete de WhatsApp**.
- Hasta 10 paquetes. **Borrar paquete** lo quita de aquí; WhatsApp lo quita la próxima vez que mire. Los stickers se quedan en Mis stickers. Con un WhatsApp antiguo, la pestaña dice qué versión hace falta y **Actualizar WhatsApp** abre su página en la tienda.

**Remezclar:** la pestaña **En este chat** de Mis stickers muestra los stickers del chat abierto; **Remezclar** abre su imagen y su sonido en el panel.

También puedes compartir una foto, un vídeo o un audio desde tu galería y elegir **Hacer sticker con sonido**.

## Ajustes

**Idioma:** Auto (sigue el idioma del móvil), English o Español. Cámbialo en la página **Ajustes** del panel o en el menú de pulsación larga (**Idioma…**). El panel, los menús y mensajes de la app y las *Novedades* de las actualizaciones lo siguen. Al cambiarlo, WhatsApp se recarga (unos segundos); si estás haciendo un sticker, el panel pregunta antes, porque lo que aún no está creado se pierde.

**Tema:** Auto (sigue el modo oscuro del móvil), Claro u Oscuro. Se aplica al panel, a las barras del sistema y al propio WhatsApp.

**Mantén pulsado** el botón verde para un menú con: **Tema…**, **Ancho de la página…**, **Recargar WhatsApp**, **Buscar actualizaciones**, **Compartir registro de depuración** (envíalo a quien te ayude si algo falla), **Acerca de** e **Idioma…**. La página **Ajustes** del panel tiene lo mismo.

## Conviene saber

- **Quien no tenga stickers con sonido** ve «Este mensaje no es compatible con tu versión de WhatsApp» hasta que actualice WhatsApp.
- **La función se activa localmente.** La app activa los interruptores de stickers con sonido de WhatsApp Web en su propia sesión y envía con el código interno de WhatsApp Web. No es una API oficial: una actualización de WhatsApp puede romperlo, y puede ir en contra de las condiciones de WhatsApp. Úsala bajo tu responsabilidad.
- **Todo se queda en el móvil.** La conversión, el recorte, la selección inteligente y Mis stickers funcionan en el móvil. La app solo habla con WhatsApp, con myinstants.com al buscar sonidos, con YouTube si usas un sonido de allí, con GitHub para las actualizaciones y con Hugging Face una vez si descargas el modelo de la selección inteligente.
- **Mis stickers vive en el almacenamiento de la app**, igual que tus paquetes. Desinstalar la app (o borrar sus datos) los borra, y WhatsApp quita también los paquetes. Actualizar los conserva.
- **Los paquetes son la forma oficial de WhatsApp** para que las apps añadan stickers, así que siguen funcionando cuando WhatsApp Web cambia. Si WhatsApp rechaza un paquete, la página del paquete dice por qué; comparte el registro de depuración si no está claro.

## Créditos y licencia

La fuente de los subtítulos es [Anton](https://fonts.google.com/specimen/Anton) de Vernon Adams (SIL Open Font License). La selección inteligente usa [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT) con [EdgeTAM](https://github.com/facebookresearch/EdgeTAM) de Meta (Apache 2.0).

La conversión y la integración con WhatsApp Web están adaptadas de [WA-audio-stickers](https://github.com/Shirtep/WA-audio-stickers) de **Shirtep** y su [versión en inglés](https://github.com/vish-4-1/WA-audio-stickers-en) de **vish-4-1**. Ambos tienen la licencia [PolyForm Noncommercial 1.0.0](LICENSE.md), igual que este proyecto: **solo para uso no comercial**.

La parte técnica (cómo funciona, compilar y probar) está en el [README en inglés](README.md).
