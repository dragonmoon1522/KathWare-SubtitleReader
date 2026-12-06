(() => {
  const api = globalThis.chrome || globalThis.browser, engine = KathWareRecognition;
  const el = id => document.getElementById(id);
  const fields = ['provider', 'model', 'language', 'regionMode', 'top', 'bottom', 'left', 'right', 'interval', 'maxRequests'];
  const status = text => { el('status').textContent = text; };
  function renderModels(provider, selected = 'auto', available = engine.modelOptions(provider)) {
    el('model').textContent = '';
    for (const item of [{ id: 'auto', label: 'Automático — recomendado' }, ...available]) {
      const option = document.createElement('option'); option.value = item.id; option.textContent = item.label; el('model').appendChild(option);
    }
    el('model').value = selected === 'auto' || available.some(item => item.id === selected) ? selected : 'auto';
  }
  function regionVisibility() {
    const manual = el('regionMode').value === 'manual'; el('manual-region').hidden = !manual;
    for (const id of ['top', 'bottom', 'left', 'right']) el(id).disabled = !manual;
  }
  async function requestDataConsent(images) {
    if (typeof browser !== 'undefined' && browser.runtime.getBrowserInfo) {
      const granted = await browser.permissions.request({ data_collection: images ? ['websiteContent', 'authenticationInfo'] : ['authenticationInfo'] });
      if (!granted) throw Error('No se habilitó la conexión con el proveedor de IA.');
    }
  }
  api.storage.local.get(['kwsRecognition'], result => {
    const config = engine.settings(result.kwsRecognition);
    const available = engine.modelOptions(config.provider);
    if (config.model !== 'auto' && !available.some(item => item.id === config.model)) {
      available.push({ id: config.model, label: 'Selección guardada: ' + config.model.replace(/-/g, ' ') });
    }
    renderModels(config.provider, config.model, available);
    for (const field of fields) if (field !== 'model') el(field).value = config[field];
    el('consent').checked = config.consent; regionVisibility();
  });
  el('regionMode').addEventListener('change', regionVisibility);
  el('provider').addEventListener('change', () => { el('key').value = ''; el('consent').checked = false; renderModels(el('provider').value); status('Se usará un modelo rápido del proveedor elegido.'); });
  el('check').addEventListener('click', async () => {
    const provider = el('provider').value, selected = el('model').value;
    try {
      await requestDataConsent(false);
      const stored = await api.storage.session.get(['kwsRecognitionKeys']);
      const key = el('key').value.trim() || stored.kwsRecognitionKeys?.[provider];
      status('Comprobando la conexión y los modelos disponibles...'); el('check').disabled = true;
      const models = await engine.listModels(provider, key, AbortSignal.timeout(15000));
      if (provider !== el('provider').value) return;
      renderModels(provider, selected, models);
      status(models.length ? 'Conexión comprobada. Hay ' + models.length + ' modelos compatibles en las opciones avanzadas.' : 'La conexión respondió, pero no se encontraron modelos compatibles para leer imágenes.');
    } catch (error) { status(error.message || 'No se pudo comprobar la conexión.'); }
    finally { el('check').disabled = false; }
  });
  el('settings').addEventListener('submit', async event => {
    event.preventDefault();
    if (el('regionMode').value === 'manual' && (Number(el('top').value) >= Number(el('bottom').value) || Number(el('left').value) >= Number(el('right').value))) { status('El final de la zona debe ser mayor que su inicio.'); return; }
    const config = engine.settings({ ...Object.fromEntries(fields.map(field => [field, el(field).value])), modelSelectionVersion: 2 });
    config.consent = el('consent').checked;
    try {
      if (config.consent) await requestDataConsent(true);
      const old = await api.storage.session.get(['kwsRecognitionKeys']);
      const keys = old.kwsRecognitionKeys || {};
      if (el('key').value.trim()) keys[config.provider] = el('key').value.trim();
      if (config.consent && !keys[config.provider]) { status('Ingresá tu API key del proveedor elegido.'); return; }
      await api.storage.session.set({ kwsRecognitionKeys: keys });
      await api.storage.local.set({ kwsRecognition: config }); el('key').value = '';
      status('Configuración guardada. ' + (config.regionMode === 'auto' ? 'Se buscarán los subtítulos en todo el video.' : 'Se usará la zona de búsqueda manual.'));
    } catch { status('No se pudo guardar la configuración de esta sesión.'); }
  });
  el('forget').addEventListener('click', async () => { await api.storage.session.remove('kwsRecognitionKeys'); engine.forgetModels(); el('key').value = ''; status('API keys eliminadas.'); });
})();
