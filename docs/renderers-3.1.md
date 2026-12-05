# Lectores reutilizables — 3.1.0-beta

La selección se basa en el DOM del reproductor. `kwsr.renderers.js` no consulta
el dominio. `kwsr.platforms.js` conserva nombres para diagnóstico y reglas de
accesibilidad de los controles, y delega sus antiguos bancos de selectores al
registro compartido.

| Renderizador | Tratamiento |
| --- | --- |
| `segmented` | Texto que crece por segmentos; conserva puntuación y palabras repetidas. |
| `rolling` | Líneas desplazables y palabras en formación; agrupa frases y conserva la cola pendiente. |
| `timedtext` | Lee el bloque temporizado completo y espera su estabilización. |
| `cue-rows` | Reúne filas de cues y entrega sólo la ampliación cuando corresponde. |
| `hive` | Reúne las líneas Hive visibles, también dentro de componentes abiertos. |
| `grouped-table` | Reconstruye grupos de párrafos con la estructura y el estilo ya validados. |
| `videojs`, `playkit`, `plyr` | Localiza cues por sus selectores estables. |
| `generic` | Respaldo conservador dentro del área del video. |

Todos validan visibilidad, cercanía al video y exclusión de menús y de nuestra
interfaz. Los perfiles específicos preceden al respaldo genérico. El mismo
registro recorre el DOM normal y los Shadow Roots abiertos; no se intenta
acceder a componentes cerrados. La búsqueda periódica recupera nodos sustituidos
y renderizadores que aparecen después de la activación.

Para incorporar otro renderizador, agregar un descriptor a `profiles` con un
identificador, etiqueta y selectores. Las nuevas combinaciones de selectores
reutilizan el lector existente. Si cambia el modo de actualización del texto,
agregar una política de lectura y su prueba de secuencias; no una condición por
hostname. `KWSR.incremental` conserva un alias `consoleRenderers` para los
diagnósticos anteriores, sin que esa compatibilidad decida el lector.

El pipeline selecciona una sola fuente: `track`, `visual`, `ocr` o `ai`.
Automática mantiene la preferencia por pistas nativas y luego texto renderizado.
OCR e IA requieren selección explícita. Cambiar la fuente cancela el lector
anterior; sus resultados tardíos no se entregan. Todos terminan en
`voice.leerTextoAccesible`, con la misma cola para lector y sintetizador.

Los ajustes de etiquetas, foco y visibilidad de Flow/ViX permanecen en los
adaptadores del reproductor. Reconocer otro tipo de subtítulo no desactiva esos
ajustes ni crea una barra alternativa si los controles nativos ya funcionan.

La consola experimental de `web/` conserva su versión anterior; no es un archivo
que se incluya en el paquete de la extensión ni la base de los nuevos lectores.
