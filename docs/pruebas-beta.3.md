# Ronda de pruebas: 3.1.0-beta.3

11 de diciembre de 2026. Paquetes de prueba; no publicados en tiendas.

Esta revisión conserva las funciones de beta.2 (renderizadores, OCR local e IA opcional). Incrementa la versión instalable a 3.1.0.2 para distinguir esta ronda, actualiza las identificaciones de extensión y reproductor y hace que la prueba de OCR use la versión del manifiesto. No anuncia nuevas plataformas como compatibles por haberlas incluido en este plan.

## Pruebas de Kathy

- Exportar la configuración que quieras conservar y usar un perfil de navegador de pruebas para la extensión beta.
- YouTube y las plataformas que ya funcionaban: iniciar, pausar, reanudar, buscar otro momento y cambiar de capítulo; comprobar frases completas y ausencia de repeticiones.
- Flow en vivo: anotar demora, palabras cortadas y repeticiones; copiar el reporte de diagnóstico si ocurre.
- Pantalla completa con NVDA: comprobar que los nuevos subtítulos se anuncien y que los controles sigan accesibles por teclado. La voz del navegador se comprueba por separado.
- OCR: probar subtítulos incrustados abajo, arriba y cambiando de posición. Comparar texto detectado, nombres propios y demora. OCR funciona sin API key.
- IA: elegir proveedor e ingresar tu API key en la sesión de pruebas; dejar el modelo automático al principio. Ante un error, copiar solo el diagnóstico que oculta la clave. Esta ronda automatizada no consume tu cuota ni valida una clave real.
- Stremio: empezar por la versión web en el navegador y registrar URL, reproductor y tipo de subtítulos (texto, pista o incrustados). Si el video abre un reproductor externo o la aplicación de escritorio, la extensión del navegador no se carga allí; se registra como un caso diferente. La compatibilidad real con Stremio queda pendiente de tu prueba.

## Cómo registrar un caso

Anotar plataforma y navegador, versión beta, lector o voz, motor DOM/OCR/IA, modo normal o pantalla completa, resultado esperado y resultado observado. Para una demora, indicar una frase y el tiempo aproximado entre aparición y lectura. No incluir API keys en los reportes.

## Comprobaciones reproducibles

Desde la raíz del repositorio:

```sh
python3 scripts/build_player.py
python3 scripts/build_player.py --standalone --output dist/kathware-accessibility-player-3.1.0-beta.3.html
python3 scripts/package_extension.py --target all --output-dir dist
python3 tests/packaging.py
```

Las pruebas `.cjs` de la raíz de `tests` utilizan Playwright. La prueba de Firefox instala temporalmente el directorio del paquete extraído y necesita Firefox de Playwright y `web-ext`; no firma ni publica la extensión. Los resultados automáticos y hashes de los paquetes se entregan junto a esta ronda. La prueba humana con NVDA, servicios reales y Stremio sigue siendo necesaria antes de promover una versión estable.
