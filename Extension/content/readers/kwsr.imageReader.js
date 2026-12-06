// Captura una región del reproductor. Sólo funciona al elegir OCR o IA.
(() => {
  const app = window.KWSR, engine = window.KathWareRecognition;
  if (!app || !engine || app.recognition) return;
  const api = app.api, S = app.state;
  let iframe = null, ready = null, seq = 0, configReady = false;
  const pending = new Map();
  function message(request) {
    return new Promise((resolve, reject) => api.runtime.sendMessage(request, result => {
      if (api.runtime.lastError || result?.error) reject(Object.assign(Error(result?.error || 'No se pudo conectar con el motor de reconocimiento.'), { fatal: !!result?.fatal, status: result?.status, code: result?.code }));
      else resolve(result || {});
    }));
  }
  function status(text) {
    S.recognitionStatus = text;
    const node = document.getElementById('kwsr-recognition-status');
    if (node && node.textContent !== text) node.textContent = text;
  }
  function ensureHost() {
    if (ready) return ready;
    ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { ready = null; iframe?.remove(); iframe = null; reject(Error('No se pudo cargar el motor OCR local.')); }, 12000);
      iframe = document.createElement('iframe'); iframe.hidden = true;
      iframe.id = 'kwsr-ocr-host'; iframe.title = 'Motor OCR local';
      iframe.src = api.runtime.getURL('recognition/host.html');
      const onReady = event => {
        if (event.source !== iframe?.contentWindow || event.data?.channel !== 'kwsr.ocr.ready') return;
        clearTimeout(timer); window.removeEventListener('message', onReady); resolve();
      };
      window.addEventListener('message', onReady); document.documentElement.appendChild(iframe);
    });
    return ready;
  }
  window.addEventListener('message', event => {
    if (event.source !== iframe?.contentWindow || event.data?.channel !== 'kwsr.ocr.result') return;
    const request = pending.get(event.data.id);
    if (!request) return;
    pending.delete(event.data.id);
    if (event.data.error) request.reject(Error(event.data.error)); else request.resolve(event.data.text || '');
  });
  function closeHost() {
    iframe?.remove(); iframe = null; ready = null;
    for (const request of pending.values()) request.reject(new DOMException('Cancelado', 'AbortError'));
    pending.clear();
  }
  async function recognize(mode, image, config, signal) {
    const id = ++seq;
    if (mode === 'ai') {
      const abort = () => { message({ action: 'kwsr.ai.cancel', id }).catch(() => {}); };
      signal.addEventListener('abort', abort, { once: true });
      try { return (await message({ action: 'kwsr.ai', id, image })).text || ''; }
      finally { signal.removeEventListener('abort', abort); }
    }
    await ensureHost();
    if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    return new Promise((resolve, reject) => {
      const abort = () => { pending.delete(id); closeHost(); reject(new DOMException('Cancelado', 'AbortError')); };
      pending.set(id, { resolve: text => { signal.removeEventListener('abort', abort); resolve(text); },
        reject: error => { signal.removeEventListener('abort', abort); reject(error); } });
      signal.addEventListener('abort', abort, { once: true });
      iframe.contentWindow.postMessage({ channel: 'kwsr.ocr', id, image, lang: config.language, regionMode: config.regionMode, context: S.currentVideoKey || '' }, new URL(iframe.src).origin);
    });
  }
  async function capture(video, config, signal) {
    const rect = video.getBoundingClientRect();
    if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) throw Error('Mantené el video visible o usá pantalla completa para el reconocimiento.');
    const result = await message({ action: 'kwsr.capture' });
    if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    const image = new Image(); image.src = result.image; await image.decode();
    const scale = image.width / innerWidth;
    const selectors = '#kathware-overlay-root,#kw-toast,button,input,select,[role="button"],[role="menu"],[role="listbox"]';
    const masks = (app.renderers?.query?.(selectors) || [...document.querySelectorAll(selectors)]).flatMap(node => {
      const box = node.getBoundingClientRect(), style = getComputedStyle(node);
      if (box.width < 2 || box.height < 2 || style.visibility === 'hidden' || Number(style.opacity || 1) <= 0.01) return [];
      if (node.id !== 'kathware-overlay-root' && box.width * box.height > rect.width * rect.height / 2) return [];
      return [{ x: box.left * scale, y: box.top * scale, width: box.width * scale, height: box.height * scale }];
    });
    return engine.crop(image, config, { x: rect.left * scale, y: rect.top * scale, width: rect.width * scale, height: rect.height * scale }, masks);
  }
  app.recognition = engine.create(app, { capture, recognize, status, visible: () => configReady && document.visibilityState !== 'hidden' });
  const stopRecognition = app.recognition.stop;
  app.recognition.stop = () => { stopRecognition(); closeHost(); };
  function loadConfig() {
    configReady = false; app.recognition.reset();
    api.storage.local.get(['kwsRecognition'], result => { app.recognitionSettings = engine.settings(result.kwsRecognition); configReady = true; });
  }
  loadConfig(); api.storage.onChanged?.addListener((changes, area) => { if (area === 'local' && changes.kwsRecognition) loadConfig(); });
  const ensureOverlay = app.overlay.ensureOverlay;
  app.overlay.ensureOverlay = (...args) => {
    const result = ensureOverlay(...args), panel = S.overlayPanel;
    if (panel && !panel.querySelector('#kwsr-source')) {
      const group = document.createElement('fieldset'), legend = document.createElement('legend');
      legend.textContent = 'Fuente de subtítulos'; group.appendChild(legend);
      const label = document.createElement('label'); label.htmlFor = 'kwsr-source'; label.textContent = 'Obtener subtítulos desde';
      const select = document.createElement('select'); select.id = 'kwsr-source';
      for (const [value, text] of [['auto', 'Automática: pista o texto renderizado'], ['track', 'Pista del video'], ['visual', 'Texto renderizado'], ['ocr', 'OCR local'], ['ai', 'IA con mi API key']]) {
        const option = document.createElement('option'); option.value = value; option.textContent = text; select.appendChild(option);
      }
      select.value = S.fuenteSubGlobal || 'auto';
      select.addEventListener('change', () => { S.fuenteSubGlobal = select.value; api.storage.local.set({ fuenteSub: select.value }); app.pipeline.restartPipeline(); });
      const config = document.createElement('button'); config.type = 'button'; config.textContent = 'Configurar OCR e IA';
      config.addEventListener('click', () => message({ action: 'kwsr.settings' }).catch(error => status(error.message)));
      const info = document.createElement('p'); info.id = 'kwsr-recognition-status'; info.setAttribute('role', 'status'); info.textContent = S.recognitionStatus || 'OCR e IA se activan al elegir su fuente.';
      group.append(label, select, config, info); panel.appendChild(group);
    }
    return result;
  };
  window.addEventListener('pagehide', () => { app.recognition.stop(); iframe?.remove(); });
})();
