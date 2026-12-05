# OCR e IA — 3.1.0-beta

## Uso en la extensión

1. Cargar la beta como extensión sin comprimir, recargar la pestaña del video y
   activar SubtitleReader con Alt+Shift+K.
2. Abrir el panel con Alt+Shift+O. En **Fuente de subtítulos**, elegir
   **OCR local** o **IA con mi API key**. Automática mantiene pistas y DOM.
3. **Configurar OCR e IA** abre una página propia de la extensión. Ajustar el
   recorte si los subtítulos están en otra zona. El valor inicial cubre el 35 %
   inferior del video. Se incluyen OCR en español e inglés.
4. Para IA, elegir Gemini u OpenAI, indicar un modelo con visión habilitado en
   esa cuenta y su API key. Habilitar el envío del recorte al proveedor y definir
   intervalo y límite de consultas. El límite inicial es 120 consultas por
   sesión de esa pestaña y el intervalo inicial, 2000 ms.

El OCR usa Tesseract.js 7.0.0, sus núcleos y datos de idiomas empaquetados. No
descarga código de un CDN ni envía las imágenes al exterior. En la extensión
se captura la pestaña activa y se recorta al área elegida del video, incluyendo
subtítulos gráficos superpuestos por el reproductor. Los píxeles de botones,
menús y de nuestra interfaz se enmascaran en el recorte, sin ocultar los
controles ni mover el foco. Sólo el recorte se envía
al proveedor de IA elegido. No se capturan pestañas en segundo plano; un cambio
de pestaña invalida la captura. El contenido protegido puede producir una
imagen negra, incluso cuando se vea durante la reproducción.

Las API keys se guardan en `storage.session`, restringido a los contextos de la
extensión. Se eliminan al cerrar el navegador y pueden borrarse desde la
configuración. No se entregan a los scripts del sitio, logs o informes. El envío
a Gemini/OpenAI usa sus endpoints oficiales y autenticación en encabezados.
No se usa una clave de KathWare ni se retransmite por un servidor propio.

La IA recibe una instrucción para devolver sólo el subtítulo visible, en su
idioma original, y descartar carteles, botones y créditos. Una respuesta que no
clasifique explícitamente un subtítulo no se lee. OCR filtra confianza, longitud,
bloques excesivos y texto típico de controles, pero no entiende el significado
de la escena: puede confundir un rótulo con un subtítulo. Ajustar el recorte
ayuda; no se promete una clasificación perfecta.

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
python3 scripts/build_player.py --standalone --output dist/kathware-accessibility-player-3.1.0-beta.html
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
las solicitudes Gemini/OpenAI usando respuestas simuladas. Las pruebas de
navegador cubren perfiles sin datos de plataforma, controles, foco, OCR real de
píxeles sin conexión, pantalla completa y OCR de un gráfico con la extensión
instalada en Firefox como complemento temporal.

Pendientes: NVDA en Windows con esta beta; cuentas y contenidos reales en cada
plataforma; llamadas reales a Gemini/OpenAI con una clave; Stremio web y de
escritorio; comportamiento frente a DRM, CORS, anuncios y latencias variables.
Las pruebas de páginas de ejemplo no acreditan esos servicios. La beta no se
presentó en tiendas. La estable de Firefox se prepara por separado desde main.

Fuentes técnicas: [Tesseract.js](https://github.com/naptha/tesseract.js),
[Gemini: imágenes](https://ai.google.dev/gemini-api/docs/image-understanding),
[OpenAI: visión](https://developers.openai.com/api/docs/guides/images-vision).
