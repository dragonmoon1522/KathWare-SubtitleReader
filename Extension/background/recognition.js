// La API key sólo vive en storage.session del contexto de la extensión.
// Nunca se devuelve a content scripts, informes, logs ni páginas visitadas.
(() => {
  const api = globalThis.chrome || globalThis.browser;
  const read = (area, keys) => new Promise(resolve => api.storage[area].get(keys, resolve));
  let lastCapture = 0;
  const requests = new Map();
  api.storage.onChanged?.addListener((changes, area) => { if (area === 'session' && changes.kwsRecognitionKeys) KathWareRecognition.forgetModels(); });
  api.runtime.onMessage.addListener((request, sender, respond) => {
    if (!['kwsr.capture', 'kwsr.ai', 'kwsr.ai.cancel', 'kwsr.settings'].includes(request?.action)) return false;
    if (sender.id !== api.runtime.id || !sender.tab) { respond({ error: 'Origen de reconocimiento no válido.' }); return false; }
    if (request.action === 'kwsr.settings') { api.runtime.openOptionsPage(); respond({ ok: true }); return false; }
    if (request.action === 'kwsr.ai.cancel') {
      requests.get(sender.tab.id + ':' + request.id)?.abort(); respond({ ok: true }); return false;
    }
    (async () => {
      if (request.action === 'kwsr.capture') {
        const [active] = await api.tabs.query({ active: true, lastFocusedWindow: true });
        if (active?.id !== sender.tab.id) throw Error('La pestaña del video debe estar activa para capturar sus subtítulos.');
        if (Date.now() - lastCapture < 600) throw Error('Esperando la próxima captura.');
        lastCapture = Date.now();
        const image = await api.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' });
        const [stillActive] = await api.tabs.query({ active: true, lastFocusedWindow: true });
        if (stillActive?.id !== sender.tab.id) throw Error('Se canceló la captura porque cambiaste de pestaña.');
        return { image };
      }
      const { kwsRecognition = {} } = await read('local', ['kwsRecognition']);
      const config = KathWareRecognition.settings(kwsRecognition);
      const keys = await read('session', ['kwsRecognitionKeys']);
      const key = keys.kwsRecognitionKeys?.[config.provider];
      const id = sender.tab.id + ':' + String(request.id || '');
      const controller = new AbortController(); requests.set(id, controller);
      const timeout = setTimeout(() => controller.abort(), 15000);
      try { return { text: await KathWareRecognition.readAI(request.image, config, key, controller.signal) }; }
      finally { clearTimeout(timeout); requests.delete(id); }
    })().then(respond, error => respond({ error: error.name === 'AbortError' ? 'Solicitud cancelada.' : error.message,
      fatal: !!error.fatal, status: error.status || null, code: error.code || null }));
    return true;
  });
})();
