#!/usr/bin/env python3
"""Genera el snippet de Accessibility Player con la salida de voz de la extensión."""
from pathlib import Path
import re
import argparse
import base64
import json

ROOT = Path(__file__).resolve().parents[1]
voice = (ROOT / 'Extension/content/core/kwsr.voice.js').read_text()
# El reproductor de archivos no usa la sonda experimental de Flow de la beta.
voice = re.sub(r'  // Diagnóstico optativo: registrar la entrega no debe afectar la lectura\.\n  function traceFlowOutput\(stage, text\) \{\n    try \{ KWSR\.flowTiming\?\.noteOutput\?\.\(stage, text\); \} catch \{\}\n  \}\n\n', '', voice)
voice = re.sub(r'^.*traceFlowOutput\([^\n]*\n', '', voice, flags=re.M)
opening = '(() => {\n  const KWSR = window.KWSR;\n'
assert voice.count(opening) == 1 and voice.rstrip().endswith('})();')
voice = voice.replace(opening, 'function installVoice(KWSR) {\n', 1)
voice = voice.rstrip()[:-5] + '}\n'
assert voice.count('      u.rate = 1;') == 1
voice = voice.replace('      u.rate = 1;', '      u.rate = KWSR.CFG.ttsRate || 1;', 1)
template = (ROOT / 'web/player-template.html').read_text()
assert template.count('/* KATHWARE_SHARED_VOICE */') == 1
output = template.replace('/* KATHWARE_SHARED_VOICE */', voice)
output = output.replace('/* KATHWARE_SHARED_RECOGNITION */', (ROOT / 'Extension/shared/kwsr.recognition.js').read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--standalone', action='store_true', help='Incluir OCR y datos ES/EN para abrir el HTML sin conexión.')
parser.add_argument('--output', type=Path, default=ROOT / 'web/kathware-player-local.html')
args = parser.parse_args()
if args.standalone:
    vendor = ROOT / 'Extension/vendor/tesseract'
    output = output.replace('<script src="../Extension/vendor/tesseract/tesseract.min.js"></script>', '')
    assets = {'core': (vendor / 'core/tesseract-core-lstm.wasm.js').read_text(),
              'worker': (vendor / 'worker.min.js').read_text(),
              'languages': {lang: base64.b64encode((vendor / f'lang/{lang}.traineddata.gz').read_bytes()).decode() for lang in ['spa', 'eng']}}
    code = (vendor / 'tesseract.min.js').read_text() + '\nwindow.KathWareOCRAssets = ' + json.dumps(assets) + ';'
    # Evitar que el contenido de un worker cierre el script HTML contenedor.
    output = output.replace('/* KATHWARE_OFFLINE_OCR */', code.replace('</', '<\\/'))
else:
    output = output.replace('/* KATHWARE_OFFLINE_OCR */', '')
target = args.output
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text('\n'.join(line.rstrip() for line in output.splitlines()) + '\n')
print(f'Generado: {target}')
