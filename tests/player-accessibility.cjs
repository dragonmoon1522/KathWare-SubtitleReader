// Requiere playwright y Chrome instalado. Ejecutar: node --test tests/player-accessibility.cjs
// PARA UBICARTE
// Estas pruebas abren páginas de ejemplo en Chrome sin una ventana visible.
// Simulan Tab, Enter y Espacio y comprueban etiquetas, foco y panel.
// No abren una cuenta de ViX. La prueba real con NVDA se hace por separado.
// Esta carpeta no se carga como parte de la extensión.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('./helpers/browser.cjs');
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

// Firefox incluye un paso de Tab nativo en <video> aunque no tenga controls.
// Esta suite compara el orden de los controles del sitio después de ese paso.
async function tabToControl(page, key = 'Tab') {
  await page.keyboard.press(key);
  if (await page.evaluate(() => document.activeElement?.tagName === 'VIDEO')) await page.keyboard.press(key);
}

async function fixture(t, controls = '', platform = 'vix') {
  // fixture significa escenario de prueba: una página pequeña y controlada.
  // Cada prueba recibe una página nueva para no heredar el estado de otra.
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.setContent(`<style>
    #video-player { width:640px; height:360px; position:relative; }
    video { width:640px; height:360px; }
    #controls { position:absolute; bottom:10px; }
    button,[data-testid$='-btn'],[role=button] { min-width:50px; min-height:30px; }
  </style><button id="before">Antes</button><div id="video-player"><video></video>
  <div id="controls">${controls}</div></div>`);
  await page.addStyleTag({ path: path.join(__dirname, '../Extension/content/ui/kwsr.playerFocus.css') });
  await page.evaluate(platform => {
    window.KWSR = {
      state: { extensionActiva: true, currentVideo: document.querySelector('video') },
      CFG: { debug: true, seekBig: 10 },
      platforms: { getPlatform: () => platform, platformCapabilities: () => ({ nonAccessibleFixes: platform === 'vix', keepAlive: platform === 'vix' }) }
    };
    window.logs = [];
    console.log = (...args) => window.logs.push(args);
  }, platform);
  for (const file of ['ui/kwsr.overlay.js', 'adapters/kwsr.keepAlive.js', 'adapters/kwsr.nonAccessible.platforms.js', 'adapters/kwsr.vixPlayerA11y.js', 'adapters/kwsr.playerUIRules.js']) {
    await page.addScriptTag({ path: path.join(__dirname, '../Extension/content', file) });
  }
  await page.evaluate(() => {
    KWSR.vixPlayerA11y.scan();
    KWSR.overlay.ensureOverlay();
    KWSR.overlay.setPanelOpen(true);
    document.addEventListener('keydown', e => KWSR.overlay.handlePlayerHotkeys(e), true);
  });
  return page;
}

test('ViX labels converge instead of alternating between two adapters', async t => {
  const p = await fixture(t, '<button class="player-button" data-testid="play-btn"></button><button class="player-button" data-testid="volume-btn"></button><button class="player-button" data-testid="cast-btn"></button>');
  const result = await p.evaluate(() => {
    const initial = [...document.querySelectorAll('#controls button')].map(el => el.getAttribute('aria-label'));
    const logCount = logs.filter(x => x[0].includes('ViX')).length;
    for (let i = 0; i < 20; i++) {
      KWSR.nonAccessiblePlatforms.tick();
      if (KWSR.vixPlayerA11y.scan().labeled !== 0) throw Error('Labels did not converge');
    }
    return { initial, final: [...document.querySelectorAll('#controls button')].map(el => el.getAttribute('aria-label')), logCount, finalCount: logs.filter(x => x[0].includes('ViX')).length };
  });
  assert.deepEqual(result.initial, result.final);
  assert.deepEqual(result.initial, ['Reproducir', 'Volumen o silenciar', 'Transmitir']);
  assert.equal(result.logCount, result.finalCount);
});

test('real Tab navigation and one activation per Enter/Space on custom buttons', async t => {
  const p = await fixture(t, '<button id="play" tabindex="-1" data-testid="play-btn"></button><div id="mute" tabindex="-1" data-testid="volume-btn"></div>');
  await p.evaluate(() => { window.clicks = 0; document.querySelector('#mute').addEventListener('click', () => clicks++); });
  await p.locator('#before').focus();
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'play');
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'mute');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Space');
  assert.equal(await p.evaluate(() => clicks), 2);
  assert.equal(await p.evaluate(() => KWSR.state.currentVideo.muted), false);
});

test('containers, captions, sliders, disabled and hidden controls are untouched', async t => {
  const p = await fixture(t, `<div id="wrapper" data-testid="player-controls"><button data-testid="play-btn"></button></div>
    <p id="caption" data-testid="subtitle">Texto original</p><div id="slider" role="slider" tabindex="-1"></div>
    <button id="disabled" disabled tabindex="-1"></button><div inert><button id="inert" tabindex="-1"></button></div>
    <div style="opacity:0"><button id="hidden" tabindex="-1"></button></div>`);
  for (const id of ['wrapper', 'caption']) assert.equal(await p.locator(`#${id}`).getAttribute('role'), null);
  assert.equal(await p.locator('#caption').textContent(), 'Texto original');
  for (const id of ['slider', 'disabled', 'inert', 'hidden']) assert.equal(await p.locator(`#${id}`).getAttribute('tabindex'), '-1');
});

test('site names are preserved; owned names follow changing icons', async t => {
  const p = await fixture(t, '<button id="play" data-testid="play-btn"></button><span id="name">Nombre propio</span><button id="named" aria-labelledby="name" data-testid="volume-btn"></button>');
  assert.equal(await p.locator('#named').getAttribute('aria-label'), null);
  await p.locator('#play').evaluate(el => el.setAttribute('data-testid', 'pause-btn'));
  await p.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Pausar');
  await p.locator('#play').evaluate(el => { el.setAttribute('aria-label', 'Nombre del sitio'); el.setAttribute('data-testid', 'play-btn'); });
  await p.evaluate(() => KWSR.vixPlayerA11y.scan());
  assert.equal(await p.locator('#play').getAttribute('aria-label'), 'Nombre del sitio');
});

test('fallback requires visible, enabled controls actually in the Tab order', async t => {
  const p = await fixture(t);
  // Cambiar a otro sitio para probar el detector sin la reparación de ViX.
  await p.evaluate(() => {
    KWSR.platforms.getPlatform = () => 'generic';
    document.querySelector('#controls').innerHTML = '<div role="button" aria-label="Play"></div><button tabindex="-1" aria-label="Volume"></button><button aria-label="Fullscreen"></button>';
  });
  assert.equal(await p.evaluate(() => KWSR.playerUIRules.nativePlayerAccessibility().accessible), false);
  await p.evaluate(() => document.querySelectorAll('#controls > *').forEach(el => el.tabIndex = 0));
  assert.equal(await p.evaluate(() => KWSR.playerUIRules.nativePlayerAccessibility().accessible), true);
  await p.locator('#controls').evaluate(el => el.style.opacity='0');
  assert.equal(await p.evaluate(() => KWSR.playerUIRules.nativePlayerAccessibility().accessible), true);
  await p.locator('#controls').evaluate(el => el.style.opacity='');
  for (const [attr, value] of [['aria-hidden','true'], ['inert',''], ['hidden','']]) {
    await p.locator('#controls').evaluate((el, pair) => el.setAttribute(...pair), [attr, value]);
    assert.equal(await p.evaluate(() => KWSR.playerUIRules.nativePlayerAccessibility().accessible), false, attr);
    await p.locator('#controls').evaluate((el, attr) => el.removeAttribute(attr), attr);
  }
  await p.locator('#controls button').first().evaluate(el => el.disabled = true);
  assert.equal(await p.evaluate(() => KWSR.playerUIRules.nativePlayerAccessibility().accessible), false);
});

test('fallback stays visible while focused, and disappears after normal Tab out', async t => {
  const p = await fixture(t);
  await p.locator('#kwsr-fallback-player-controls button').last().focus();
  await p.evaluate(() => {
    KWSR.state.currentVideo.controls = true;
    KWSR.playerUIRules.syncFallbackPlayer();
  });
  assert.equal(await p.locator('#kwsr-fallback-player-controls').isVisible(), true);
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Pantalla completa');
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Cerrar panel');
  await p.locator('#kwsr-fallback-player-controls').waitFor({ state: 'hidden' });
  assert.equal(await p.locator('#kathware-overlay-panel').isVisible(), true);
  assert.equal(await p.locator('#kathware-overlay-panel button[aria-label="Subtítulos"]').count(), 0);
  const mutations = await p.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    let count = 0;
    const observer = new MutationObserver(records => count += records.length);
    observer.observe(KWSR.state.overlayRoot, { attributes: true, subtree: true, childList: true });
    for (let i=0; i<10; i++) KWSR.playerUIRules.syncFallbackPlayer();
    await new Promise(resolve => setTimeout(resolve, 100));
    observer.disconnect();
    return count;
  });
  assert.equal(mutations, 0);
});

test('overlay survives container fullscreen and DOM removal', async t => {
  const p = await fixture(t);
  await p.locator('#before').evaluate(el => el.addEventListener('click', () => document.querySelector('#video-player').requestFullscreen()));
  await p.locator('#before').click();
  await p.waitForFunction(() => document.fullscreenElement?.contains(KWSR.state.overlayRoot));
  assert.equal(await p.locator('#kathware-overlay-panel').isVisible(), true);
  await p.evaluate(() => document.exitFullscreen());
  await p.waitForFunction(() => KWSR.state.overlayRoot.parentElement === document.documentElement);
  await p.evaluate(() => { KWSR.state.overlayRoot.remove(); KWSR.overlay.updateOverlayStatus(); });
  assert.equal(await p.locator('#kathware-overlay-panel').isVisible(), true);
});

test('KathWare fullscreen keeps the live region with the player and preserves normal reading on exit', async t => {
  const p = await fixture(t);
  await p.evaluate(() => {
    KWSR.state.modoNarradorGlobal = 'lector';
    Object.defineProperty(KWSR.state.currentVideo, 'paused', { value: false, configurable: true });
  });
  await p.addScriptTag({ path: path.join(__dirname, '../Extension/content/core/kwsr.voice.js') });
  await p.getByRole('button', { name: 'Pantalla completa', exact: true }).click();
  await p.waitForFunction(() => document.fullscreenElement === document.querySelector('#video-player'));
  await p.waitForFunction(() => document.fullscreenElement.contains(KWSR.state.liveRegion));
  await p.evaluate(() => KWSR.voice.leerTextoAccesible('Dentro de pantalla completa.'));
  await p.waitForFunction(() => KWSR.state.liveRegion.textContent === 'Dentro de pantalla completa.');
  assert.equal(await p.locator('#kwsr-live-region').getAttribute('aria-live'), 'polite');
  await p.evaluate(() => document.exitFullscreen());
  await p.waitForFunction(() => KWSR.state.liveRegion.parentElement === document.documentElement);
  assert.equal(await p.locator('#kwsr-live-region').textContent(), '');
  await p.evaluate(() => KWSR.voice.leerTextoAccesible('De vuelta en la página.'));
  await p.waitForFunction(() => KWSR.state.liveRegion.textContent === 'De vuelta en la página.');
});

test('ViX keepAlive emits one bubbling movement and Tab reveals hidden controls', async t => {
  const p = await fixture(t, '<button id="play" data-testid="play-btn" tabindex="-1"></button>');
  await p.evaluate(() => {
    const controls = document.querySelector('#controls');
    controls.style.display = 'none';
    window.moves = 0;
    document.addEventListener('mousemove', () => moves++);
    document.querySelector('#video-player').addEventListener('mousemove', () => { controls.style.display = 'block'; });
  });
  await p.locator('#before').focus();
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'play');
  assert.equal(await p.evaluate(() => moves), 1);
});

test('replacement controls are repaired, while extension OFF leaves new controls alone', async t => {
  const p = await fixture(t, '<button id="play" data-testid="play-btn"></button>');
  await p.locator('#controls').evaluate(el => { el.innerHTML = '<div id="replacement" tabindex="-1" data-testid="pause-btn"></div>'; });
  await p.waitForFunction(() => document.querySelector('#replacement').tabIndex === 0);
  assert.equal(await p.locator('#replacement').getAttribute('aria-label'), 'Pausar');
  await p.locator('#replacement').evaluate(el => el.tabIndex = -1);
  await p.waitForFunction(() => document.querySelector('#replacement').tabIndex === 0);
  await p.evaluate(() => {
    KWSR.state.extensionActiva = false;
    document.querySelector('#controls').innerHTML = '<div id="off" tabindex="-1" data-testid="pause-btn"></div>';
    KWSR.vixPlayerA11y.scan();
  });
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await p.locator('#off').getAttribute('tabindex'), '-1');
  assert.equal(await p.locator('#off').getAttribute('aria-label'), null);
});

test('focused native controls survive visual auto-hide and normal arrow, Tab and Shift+Tab navigation', async t => {
  const p = await fixture(t, '<button id="play">Play</button><button id="volume">Volume</button>', 'generic');
  await p.addStyleTag({ content: '#video-player.sleep #controls { visibility: hidden; opacity: 0; }' });
  await p.evaluate(() => {
    document.querySelector('#video-player').insertAdjacentHTML('afterend', '<button id="after">Después</button>');
    const toolbar = document.querySelector('#controls');
    toolbar.tabIndex = 0;
    toolbar.setAttribute('role', 'toolbar');
    toolbar.addEventListener('keydown', event => {
      if (event.target === toolbar && event.key === 'ArrowRight' && !event.defaultPrevented) document.querySelector('#volume').focus();
    });
  });
  await p.locator('#before').focus();
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'controls');
  await p.locator('#video-player').evaluate(el => el.classList.add('sleep'));
  assert.equal(await p.locator('#controls').evaluate(el => getComputedStyle(el).opacity), '1');
  assert.equal(await p.locator('#controls').isVisible(), true);
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'volume');
  await tabToControl(p, 'Shift+Tab');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'play');
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'volume');
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'after');
  assert.equal(await p.locator('#controls').isVisible(), false);
});

test('only the current player is pinned and closed menus stay closed', async t => {
  const p = await fixture(t, '<button id="play">Play</button><div role="menu" aria-hidden="true"><div id="menu-controls" data-player-controls><button>Ajuste</button></div></div>', 'generic');
  await p.addStyleTag({ content: '[role="menu"], #other-player #other-controls { opacity: 0; visibility: hidden; }' });
  await p.evaluate(() => {
    document.querySelector('#before').insertAdjacentHTML('beforebegin', '<div id="other-player"><video></video><div data-player-controls id="other-controls"><button>Otro video</button></div></div>');
    window.mainMoves = 0;
    document.querySelector('#video-player').addEventListener('mousemove', () => mainMoves++);
  });
  await p.locator('#before').focus();
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(() => mainMoves), 0);
  await tabToControl(p);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'play');
  assert.equal(await p.locator('#controls').getAttribute('data-kwsr-focus-controls'), '');
  assert.equal(await p.locator('#menu-controls').getAttribute('data-kwsr-focus-controls'), null);
  assert.equal(await p.locator('#menu-controls').isVisible(), false);
  assert.equal(await p.locator('#other-controls').getAttribute('data-kwsr-focus-controls'), null);
  await p.evaluate(() => { KWSR.state.extensionActiva = false; KWSR.keepAlive.tick(); });
  assert.equal(await p.locator('#controls').getAttribute('data-kwsr-focus-controls'), null);
});

test('SubtitleReader settings preserve native visibility through Tab and Shift+Tab', async t => {
  const p=await fixture(t,'<button id="play">Play</button><button>Volume</button><button>Fullscreen</button>','generic');
  await p.locator('#kathware-overlay-panel select').first().focus();
  await p.locator('#controls').evaluate(el=>el.style.display='none');
  assert.equal(await p.locator('#controls').isVisible(),true);
  assert.equal(await p.locator('#kwsr-fallback-player-controls').isVisible(),false);
  await tabToControl(p);await tabToControl(p, 'Shift+Tab');
  assert.equal(await p.locator('#controls').isVisible(),true);
  await p.locator('#before').focus();
  await p.locator('#controls').waitFor({state:'hidden'});
});

test('a sleeping usable platform does not bring back the alternative playback row', async t=>{
  const p=await fixture(t,'<button>Play</button><button>Volume</button><button>Fullscreen</button>','generic');
  await p.locator('#before').focus();
  await p.locator('#controls').evaluate(el=>el.style.visibility='hidden');
  await p.evaluate(()=>KWSR.playerUIRules.syncFallbackPlayer());
  assert.equal(await p.locator('#kwsr-fallback-player-controls').isVisible(),false);
  assert.equal(await p.locator('#kathware-overlay-panel').isVisible(),true);
});
