(() => {
  const api = globalThis.chrome || globalThis.browser, el = id => document.getElementById(id);
  const fields = ['provider', 'model', 'language', 'top', 'bottom', 'left', 'right', 'interval', 'maxRequests'];
  const status = text => { el('status').textContent = text; };
  api.storage.local.get(['kwsRecognition'], result => {
    const config = KathWareRecognition.settings(result.kwsRecognition);
    for (const field of fields) el(field).value = config[field]; el('consent').checked = config.consent;
  });
  el('provider').addEventListener('change', () => { el('key').value = ''; el('model').value = ''; el('consent').checked = false; });
  el('settings').addEventListener('submit', async event => {
    event.preventDefault();
    if (Number(el('top').value) >= Number(el('bottom').value) || Number(el('left').value) >= Number(el('right').value)) { status('El final de la zona debe ser mayor que su inicio.'); return; }
    const config = KathWareRecognition.settings(Object.fromEntries(fields.map(field => [field, el(field).value])));
    config.consent = el('consent').checked;
    if (config.consent && !config.model) { status('Indicá un modelo con visión para usar la IA.'); return; }
    try {
      if (config.consent && typeof browser !== 'undefined' && browser.runtime.getBrowserInfo) {
        const granted = await browser.permissions.request({ data_collection: ['websiteContent', 'authenticationInfo'] });
        if (!granted) { status('No se habilitó el envío de datos a la IA.'); return; }
      }
      const old = await api.storage.session.get(['kwsRecognitionKeys']);
      const keys = old.kwsRecognitionKeys || {};
      if (el('key').value.trim()) keys[config.provider] = el('key').value.trim();
      await api.storage.session.set({ kwsRecognitionKeys: keys });
      await api.storage.local.set({ kwsRecognition: config }); el('key').value = '';
      status('Configuración guardada. Elegí OCR local o IA en el panel del reproductor.');
    } catch { status('No se pudo guardar la configuración de esta sesión.'); }
  });
  el('forget').addEventListener('click', async () => { await api.storage.session.remove('kwsRecognitionKeys'); el('key').value = ''; status('API keys eliminadas.'); });
})();
