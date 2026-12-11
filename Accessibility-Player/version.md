# Historial de KathWare Accessibility Player

## 3.1.0-beta.3 — ronda de validación del 11/12/2026

Preparo una nueva identificación instalable (3.1.0.2) sobre las funciones de beta.2 y sincronizo extensión, reproductor y documentación. La prueba de OCR toma la versión del manifiesto y utiliza el HTML generado en `dist`. Agrego una guía para las pruebas reales, incluido Stremio, que continúa pendiente de verificación. No promuevo la beta a estable ni publico en tiendas.


**Autora:** Katherine Vargas
**Documentación actualizada:** 25/11/2026

Este historial corresponde al reproductor local. El snippet de WPCode Lite
lleva sus propias notas de integración. La versión 3.0.0 de SubtitleReader no
define una versión o publicación del Player.

## 3.1.0-beta.2 — OCR e IA con búsqueda automática

El HTML autónomo incorpora Tesseract.js y datos ES/EN para reconocer subtítulos
incrustados sin conexión. Busca en toda la imagen, agrupa líneas y sigue sus
cambios de posición. La zona fija queda como alternativa avanzada.

La IA optativa usa proveedor y API key, con un modelo rápido automático y un
selector avanzado que conserva la misma clave. Puede comprobar el catálogo sin
enviar imágenes. Los errores distinguen parámetros, permisos, clave y cuota;
los permanentes detienen los reintentos hasta reiniciar o cambiar las opciones.

Se mantienen SRT/VTT, lector de pantalla, voces y controles. Reconocimiento y voz
se comparten con SubtitleReader. Las pruebas en Chromium y Firefox leen píxeles
reales arriba y en movimiento, incluso en pantalla completa. Quedan NVDA en
Windows, claves reales de IA, Stremio y contenidos protegidos.

## 25/11/2026 — documentación por proyecto

Separé el README y el historial del Player de los de la extensión y de los del
snippet. Esta revisión es documental; no cambia la reproducción ni crea una
nueva versión funcional.

## 20/11/2026 — actualización preparada

Incorporé la salida de voz corregida y preparé el reproductor para archivos
locales con HTML, CSS y JavaScript en un solo fragmento:

- La región de anuncios acompaña al contenedor de pantalla completa.
- Los errores de síntesis conservan el modo y la voz elegidos.
- La recuperación espera más tiempo y permite un reintento antes de iniciar.
- La elección de voz respeta al usuario o la predeterminada del navegador.
- Agregué selección de velocidad y conversión local de tiempos SRT a VTT.
- Mantuve controles, progreso y carga local de audio, video y subtítulos.

Reutilicé la salida de SubtitleReader estable del 20/11/2026. Las nueve pruebas
del reproductor generado pasaron con eventos y síntesis simulados. Queda probar
la integración en un navegador real y con las voces que use cada persona.

## Antecedente anterior al 20/11/2026

El archivo local anterior necesitaba los elementos HTML de la página y estaba
preparado para insertarse junto a ellos. Lo conservo en el historial de Git.
La consola experimental de SubtitleReader que también está en `web/` es una
herramienta distinta y conserva su propio identificador de desarrollo.
