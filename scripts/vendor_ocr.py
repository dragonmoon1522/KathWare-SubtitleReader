#!/usr/bin/env python3
"""Copia Tesseract 7.0.0 y datos ES/EN instalados con el lockfile de tooling/ocr."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--node-modules', type=Path, default=ROOT / 'tooling/ocr/node_modules')
args = parser.parse_args()
modules = args.node_modules
assert json.loads((modules / 'tesseract.js/package.json').read_text())['version'] == '7.0.0'
target = ROOT / 'Extension/vendor/tesseract'
files = {'tesseract.js/dist/tesseract.min.js': 'tesseract.min.js',
         'tesseract.js/dist/worker.min.js': 'worker.min.js',
         'tesseract.js/LICENSE.md': 'TESSERACT-LICENSE', 'tesseract.js-core/LICENSE': 'CORE-LICENSE'}
for kind in ['', '-simd', '-relaxedsimd']:
    name = f'tesseract-core{kind}-lstm.wasm.js'
    files['tesseract.js-core/' + name] = 'core/' + name
for lang in ['spa', 'eng']:
    files[f'@tesseract.js-data/{lang}/4.0.0_best_int/{lang}.traineddata.gz'] = f'lang/{lang}.traineddata.gz'
hashes, original_hashes = {}, {}
for source, name in files.items():
    output = target / name
    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(modules / source, output)
    original_hashes[name] = hashlib.sha256(output.read_bytes()).hexdigest()
    if name in {'tesseract.min.js', 'worker.min.js'}:
        # globalThis existe en todos los navegadores admitidos. Eliminar sólo
        # los fallbacks antiguos que el empaquetador upstream genera con Function.
        # Mantener el parche aquí hace reproducible la distribución bajo CSP MV3.
        text = output.read_text()
        import re
        text = re.sub(r'Function\("r","regeneratorRuntime = r"\)\(([a-z])\)', r'(globalThis.regeneratorRuntime=\1)', text)
        text = text.replace('new Function("return this")()', 'globalThis')
        output.write_text(text)
    hashes[name] = hashlib.sha256(output.read_bytes()).hexdigest()
(target / 'SOURCES.json').write_text(json.dumps({'tesseract.js': '7.0.0', 'tesseract.js-core': '7.0.0',
    'data': '@tesseract.js-data/spa and eng 1.0.0 (Apache-2.0)',
    'patch': 'Replace legacy Function constructors used for global discovery with globalThis; see scripts/vendor_ocr.py.',
    'upstream_sha256': original_hashes, 'sha256': hashes}, indent=2) + '\n')
print(f'OCR local empaquetado: {len(files)} archivos, sin descarga de código en ejecución.')
