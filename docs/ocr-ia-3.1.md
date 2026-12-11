# OCR e IA — 3.1.0-beta.3

## Uso en la extensión

1. Cargar la beta como extensión sin comprimir, recargar la pestaña del video y
   activar SubtitleReader con Alt+Shift+K.
2. Abrir el panel con Alt+Shift+O. En **Fuente de subtítulos**, elegir
   **OCR local** o **IA con mi API key**. Automática mantiene pistas y DOM.
3. **Configurar OCR e IA** abre una página propia de la extensión. La búsqueda
   automática examina toda la imagen del video: no hay que saber dónde aparecen
   los subtítulos ni indicar coordenadas. Se incluyen OCR en español e inglés.
4. Para IA, elegir Gemini u OpenAI e ingresar su API key. Habilitar el envío de
   imágenes del video. Se elige automáticamente un modelo rápido compatible con
   la cuenta. La misma clave sirve al cambiar de modelo si la cuenta lo permite.
5. **Comprobar clave y opciones disponibles** consulta el catálogo del proveedor
   sin enviar imágenes ni hacer una inferencia. Las opciones avanzadas de IA
   permiten elegir un modelo por su nombre en una lista, cambiar el intervalo y
   el límite de consultas. No es necesario escribir identificadores. El límite
   inicial es 120 consultas por sesión de esa pestaña y el intervalo, 2000 ms.

Las opciones avanzadas de detección conservan una zona fija manual para quien
quiera usarla. La opción inicial es **Buscar automáticamente en todo el video**.
Las preferencias de modelo escritas en la primera beta se migran a Automático.
La selección automática de Gemini prioriza Flash-Lite y la de OpenAI, Sol; no
pasa por sí sola a un modelo de mayor costo cuando falta el rápido compatible.

El OCR usa Tesseract.js 7.0.0, sus núcleos y datos de idiomas empaquetados. No
descarga código de un CDN ni envía las imágenes al exterior. En la extensión
se captura la pestaña activa y se recorta al área del video, incluyendo
subtítulos gráficos superpuestos por el reproductor. En automático se examina
toda esa imagen; en manual, sólo la zona elegida. Los píxeles de botones,
menús y de nuestra interfaz se enmascaran en el recorte, sin ocultar los
controles ni mover el foco. Sólo esa imagen del área del video se envía
al proveedor de IA elegido. No se capturan pestañas en segundo plano; un cambio
de pestaña invalida la captura. El contenido protegido puede producir una
imagen negra, incluso cuando se vea durante la reproducción.

Las API keys se guardan en `storage.session`, restringido a los contextos de la
extensión. Se eliminan al cerrar el navegador y pueden borrarse desde la
configuración. No se entregan a los scripts del sitio, logs o informes. El envío
a Gemini/OpenAI usa sus endpoints oficiales y autenticación en encabezados.
No se usa una clave de KathWare ni se retransmite por un servidor propio.

La IA recibe una instrucción para buscar subtítulos en cualquier posición,
incluso si se desplazan, devolver sólo su texto en el idioma original y descartar
carteles, logos, botones y créditos. Una respuesta que no clasifique explícitamente
un subtítulo no se lee. OCR filtra confianza y texto de controles, agrupa líneas
por sus cajas y compara posiciones y cambios entre capturas para seguirlas. Un
logo aislado y fijo no acredita por sí solo un subtítulo. Estas reglas no
entienden el significado de la escena: pueden confundir rótulos o perder texto
breve, estilizado o de poco contraste. No se promete clasificación perfecta.

Los errores de IA muestran el estado HTTP y el detalle del proveedor con claves
ocultadas. Se distinguen parámetros rechazados (400), autenticación, permisos,
cuota y facturación. Un 400 por sí solo no identifica una clave incorrecta. Los
errores permanentes suspenden los reintentos hasta cambiar la configuración o
reiniciar la lectura; los temporales conservan una espera entre intentos.

La captura se detiene al pausar, buscar, apagar la lectura o abandonar la
pestaña. No se solapan solicitudes. Se descartan resultados tras cambiar de
fuente, video o tiempo y los que llegan con más de 4,5 segundos de antigüedad.
La inicialización del OCR puede tardar más; se vuelve a capturar antes de leer.
La detección sigue funcionando en pantalla completa del contenedor. La pantalla
completa nativa del elemento video conserva las limitaciones documentadas.

## Accessibility Player

El HTML autónomo se abre desde un archivo local. Incluye OCR y datos ES/EN y
funciona sin conexión para OCR. Conserva carga de audio/video y SRT/VTT, voces,
velocidad, navegación, volumen y pantalla completa. Comparte voz y reconocimiento
con la extensión. En este reproductor, OCR examina los píxeles del propio archivo
de video, por lo que reconoce subtítulos incrustados. La pista SRT/VTT tiene su
fuente separada y no se lee simultáneamente con OCR/IA.

La API key del Player vive sólo en el campo de esta página; no se persiste.
En sitios que incrusten el Player, el código de ese sitio puede acceder a sus
campos: usar el HTML local para claves personales. IA requiere conexión y puede
consumir cuota o generar cargos según la cuenta y el modelo elegido.

## Reproducir la compilación

```sh
npm ci --prefix tooling/ocr --ignore-scripts
python3 scripts/vendor_ocr.py
python3 scripts/build_player.py
python3 scripts/build_player.py --standalone --output dist/kathware-accessibility-player-3.1.0-beta.3.html
python3 scripts/package_extension.py --target chrome
```

`SOURCES.json` registra versiones y hashes originales y empaquetados. El script
de vendorización sustituye los fallbacks antiguos basados en `Function` por
`globalThis`, disponible en los navegadores admitidos, para respetar CSP de MV3.
El HTML autónomo incorpora un núcleo portable sin SIMD y los idiomas en su
worker local; la extensión elige entre los núcleos empaquetados según el equipo.

## Alcance de las pruebas

Pruebas automáticas cubren lectura incremental, fuentes excluyentes, cancelación,
pausa, saltos, deduplicación, límite de consultas, consentimiento y formatos de
las solicitudes Gemini/OpenAI usando respuestas simuladas, selección automática
de modelos, conservación de la clave y errores detallados sin exponerla. Las pruebas de
navegador cubren perfiles sin datos de plataforma, controles, foco, OCR real de
píxeles sin conexión, frases superiores y en movimiento junto con un logo fijo,
la configuración básica y avanzada por teclado y pantalla completa en Chromium
y Firefox. También se comprueba OCR de un gráfico con la extensión instalada en
Firefox como complemento temporal.

Pendientes: NVDA en Windows con esta beta; cuentas y contenidos reales en cada
plataforma; llamadas reales a Gemini/OpenAI con una clave; Stremio web y de
escritorio; comportamiento frente a DRM, CORS, anuncios y latencias variables.
Las pruebas de páginas de ejemplo no acreditan esos servicios. La beta no se
presentó en tiendas. La estable de Firefox se prepara por separado desde main.

Fuentes técnicas: [Tesseract.js](https://github.com/naptha/tesseract.js),
[Gemini: imágenes](https://ai.google.dev/gemini-api/docs/image-understanding),
[Gemini: catálogo de modelos](https://ai.google.dev/api/models),
[OpenAI: visión](https://developers.openai.com/api/docs/guides/images-vision).
