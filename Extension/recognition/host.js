// Iframe propio, aislado del sitio: ejecuta Tesseract y su worker empaquetados.
(() => {
  let worker = null, language = '', busy = false, context = '';
  window.addEventListener('message', async event => {
    if (event.source !== parent || event.data?.channel !== 'kwsr.ocr') return;
    const { id, image, lang } = event.data;
    const reply = payload => parent.postMessage({ channel: 'kwsr.ocr.result', id, ...payload }, event.origin === 'null' ? '*' : event.origin);
    if (busy) { reply({ error: 'El motor OCR todavía está ocupado.' }); return; }
    if (typeof image !== 'string' || image.length > 4000000 || !/^data:image\/(png|jpeg);base64,/.test(image)) { reply({ error: 'Imagen de reconocimiento no válida.' }); return; }
    busy = true;
    try {
      if (!worker || language !== lang) {
        await worker?.terminate(); language = lang === 'eng' ? 'eng' : 'spa';
        worker = await KathWareRecognition.createOCR(Tesseract, { base: chrome.runtime.getURL('vendor/tesseract'), language });
      }
      if (context !== event.data.context) { worker.reset(); context = event.data.context; }
      reply({ text: await worker.recognize(image, { regionMode: event.data.regionMode }) });
    } catch { worker = null; reply({ error: 'No se pudo iniciar el OCR local. Revisá los archivos del paquete.' }); }
    finally { busy = false; }
  });
  parent.postMessage({ channel: 'kwsr.ocr.ready' }, '*');
  window.addEventListener('pagehide', () => worker?.terminate());
})();
