// Registro de renderizadores. No consulta hostname ni decide controles del sitio.
// Cada perfil describe dónde está el texto y cómo se actualiza, no una plataforma.
(() => {
  const KWSR = window.KWSR;
  if (!KWSR || KWSR.renderers) return;
  const profiles = [
    { id: 'segmented', label: 'Segmentos incrementales', incremental: true,
      roots: ['.ytp-caption-window-container', '.captions-text'], selectors: [
        '.ytp-caption-window-container .ytp-caption-segment', '.ytp-caption-segment',
        '.captions-text .caption-visual-line .ytp-caption-segment', '.captions-text .caption-visual-line'] },
    { id: 'rolling', label: 'Líneas incrementales desplazables', incremental: true,
      roots: ['.theoplayer-texttracks'], selectors: [
        '.theoplayer-texttracks .theoplayer-texttrack-cue', '.theoplayer-texttracks .theoplayer-texttrack-line',
        ".theoplayer-texttracks [class*='texttrack'] [class*='cue']",
        ".theoplayer-texttracks [class*='ttml'] [class*='cue']", '.theoplayer-texttracks span', '.theoplayer-texttracks div span'] },
    { id: 'timedtext', label: 'Bloque de texto temporizado', selectors: [
        '.player-timedtext-text-container span', '.player-timedtext span', 'span.player-timedtext-text',
        "[data-uia*='subtitle'] span", "[data-uia*='captions'] span", "[class*='timedtext'] span"] },
    { id: 'cue-rows', label: 'Filas de cues', selectors: [
        "[data-testid='cueBoxRowTextCue']", "[data-testid*='cueBoxRowTextCue']", "[data-testid*='TextCue']",
        "[class*='cueBox'] [class*='TextCue']", "[class*='TextCue'] span"] },
    { id: 'hive', label: 'Líneas Hive', selectors: [
        'timed-text-override-region .hive-subtitle-renderer-line', '.timed-text-override-region .hive-subtitle-renderer-line',
        '.DxcOverlay .hive-subtitle-renderer-line', 'DISNEY-WEB-PLAYER .hive-subtitle-renderer-line',
        "timed-text-override-region [class*='subtitle']", ".timed-text-override-region [class*='subtitle']",
        ".DxcOverlay [class*='subtitle']", "DISNEY-WEB-PLAYER [class*='subtitle']",
        '.hive-subtitle-renderer-line', "[class*='hive-subtitle']"] },
    { id: 'grouped-table', label: 'Párrafos agrupados', selectors: ['#video-player div > p', '.lura-video-container div > p', '[data-caption-lines] > p'] },
    { id: 'videojs', label: 'Cues Video.js', selectors: ['.vjs-text-track-display .vjs-text-track-cue', '.vjs-text-track-display .vjs-text-track-cue *'] },
    { id: 'playkit', label: 'Líneas PlayKit', selectors: ['.playkit-subtitles .playkit-subtitle', '.playkit-captions .playkit-subtitle', '.playkit-subtitle'] },
    { id: 'plyr', label: 'Líneas Plyr', selectors: ['.plyr__captions .plyr__caption', '.plyr__captions span'] },
    { id: 'generic', label: 'Texto de subtítulos', selectors: ["[class*='subtitle'] span", "[class*='caption'] span", "[class*='subtitle']", "[class*='caption']"] }
  ];
  let cachedRoots = [], rootAt = -Infinity, rootVideo = null;
  function roots(force = false) {
    const now = Date.now(), video = KWSR.state?.currentVideo;
    if (!force && video === rootVideo && now - rootAt < 1000) return cachedRoots;
    rootAt = now; rootVideo = video; cachedRoots = [document];
    const visit = root => {
      for (const el of root.querySelectorAll?.('*') || []) {
        if (el.shadowRoot) { cachedRoots.push(el.shadowRoot); visit(el.shadowRoot); }
      }
    };
    visit(document);
    return cachedRoots;
  }
  function query(selector) {
    const nodes = new Set();
    for (const root of roots()) {
      try { for (const el of root.querySelectorAll(selector)) nodes.add(el); } catch {}
    }
    return [...nodes];
  }
  function candidates({ includeIncremental = true } = {}) {
    const seen = new Set(), result = [];
    for (const profile of profiles) {
      if (!includeIncremental && profile.incremental) continue;
      for (const selector of profile.selectors) {
        if (seen.has(selector)) continue;
        seen.add(selector);
        result.push({ selector, source: profile.id, renderer: profile.id, fallback: true });
      }
    }
    return result;
  }
  function detectIncremental() {
    for (const profile of profiles.filter(p => p.incremental)) {
      for (const selector of profile.selectors) {
        if (query(selector).some(node => KWSR.visual?.validFallbackNode?.(node))) return profile.id;
      }
      // Mantener el lector entre cues vacíos, sólo si el contenedor ya fue validado.
      if (KWSR.state?.visualSelectorChoice?.source === profile.id &&
          profile.roots.some(selector => query(selector).some(node => KWSR.visual?.validFallbackNode?.(node)))) return profile.id;
    }
    return '';
  }
  KWSR.renderers = { revision: 1, profiles, roots, query, candidates, detectIncremental,
    get: id => profiles.find(p => p.id === id) || null };
})();
