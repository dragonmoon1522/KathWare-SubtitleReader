// -----------------------------------------------------------------------------
// KathWare SubtitleReader - kwsr.consoleRenderers.js
// -----------------------------------------------------------------------------
// Lectores incrementales reutilizables para 3.1.0-beta.
//
// Selecciona el comportamiento por estructura DOM mediante kwsr.renderers.js.
// Los algoritmos de segmentos y líneas desplazables comparten el ciclo de vida
// y entregan frases al mismo motor de voz. No consultan hostname ni plataforma.
// -----------------------------------------------------------------------------

// PARA UBICARTE
// Lee el texto que va creciendo en Segmented y Rolling, evitando repetir lo anterior.
// delta = parte nueva; buffer = texto guardado hasta enviarlo a lectura.
// Ejemplo: "Hola" pasa a "Hola María"; la parte nueva es "María".
//

(() => {
  const KWSR = window.KWSR;
  if (!KWSR || !KWSR.visual || KWSR.consoleRenderers) return;

  const S = KWSR.state;
  const CFG = KWSR.CFG || {};
  const normalize = KWSR.utils?.normalize || ((x) => String(x ?? "").replace(/\s+/g, " ").trim());

  const RENDERERS = {
    segmented: { name: 'Segmentos incrementales' },
    rolling: { name: 'Líneas incrementales desplazables' }
  };
  let activeKind = '';
  // Segmented conserva la frase pendiente para actualizar palabras y puntuación
  // antes de leerla; los índices separan el texto visible del que ya se entregó.
  const state = {
    observer: null,
    scheduled: false,
    lastRaw: "",
    words: [], rawStart: 0, sentCount: 0,
    flushTimer: null,
    limitTimer: null, limitDue: null, since: 0,
    gapTimer: null, emptySince: null
  };
  const SEGMENTED_READER_REVISION = 1;
  const SEGMENTED_PAUSE_MS = 850;
  const SEGMENTED_LIMIT_MS = 850;
  const SEGMENTED_GAP_MS = 250;

  // Rolling puede completar una palabra mientras desplaza la línea anterior.
  // words conserva también lo pendiente que ya salió de pantalla; rawStart
  // ubica la línea visible y sentCount separa las palabras ya entregadas.
  const rolling = {
    raw: "", markers: "", words: [], rawStart: 0, sentCount: 0, speakerEnds: [],
    settleTimer: null, limitTimer: null, limitDue: null, since: 0, changedAt: 0,
    boundaryTimer: null, boundaryDue: null,
    gapTimer: null, emptySince: null, gapMemory: null
  };
  const ROLLING_READER_REVISION = 5;
  const ROLLING_SETTLE_MS = 1200;
  const ROLLING_LIMIT_MS = 2500;
  const ROLLING_BOUNDARY_QUIET_MS = 80;
  const ROLLING_BOUNDARY_MAX_MS = 250;
  const ROLLING_GAP_MS = 250;
  const ROLLING_ROLL_RECOVERY_MS = 2000;

  function logRolling(event, data) {
    if (CFG.debug) {
      KWSR.log?.(`CONSOLE RENDERER ${event} ${JSON.stringify({ renderer: RENDERERS.rolling.name, revision: ROLLING_READER_REVISION, flowTimingRevision: KWSR.flowTiming?.revision || null, ...data })}`);
    }
  }

  function clearRollingTimers(preserveLimit = false) {
    clearTimeout(rolling.settleTimer);
    clearTimeout(rolling.limitTimer);
    clearTimeout(rolling.boundaryTimer);
    rolling.settleTimer = rolling.limitTimer = rolling.boundaryTimer = null;
    if (!preserveLimit) rolling.limitDue = rolling.boundaryDue = null;
  }

  function resetRolling(reason = "manual") {
    if (rolling.raw) {
      const v = S.currentVideo;
      logRolling("reset", {
        reason, raw: rolling.raw, pending: rolling.words.slice(rolling.sentCount).join(" "),
        videoTime: Number.isFinite(v?.currentTime) ? v.currentTime : null,
        lastDeliveredText: S.lastEmitText || "",
        lastDeliveredAgoMs: S.lastEmitAt ? Math.max(0, Date.now() - S.lastEmitAt) : null
      });
    }
    clearRollingTimers();
    clearTimeout(rolling.gapTimer);
    rolling.gapTimer = rolling.emptySince = null;
    rolling.gapMemory = null;
    rolling.raw = rolling.markers = "";
    rolling.words = [];
    rolling.speakerEnds = [];
    rolling.rawStart = rolling.sentCount = 0;
  }

  function cleanRollingText(text) {
    // > y >> son marcas de cambio de hablante que también llegan por partes.
    return normalize(normalize(text).replace(/(^|\s)>+(?=\s|$)/g, " "));
  }

  function captionWordMatches(previous, current, canGrow = false) {
    const before = fp(previous);
    const after = fp(current);
    return before === after || (canGrow && before && after.startsWith(before) && !/[.!?…:;,]$/.test(previous));
  }

  // Alineamos el final anterior con el principio actual. La última palabra
  // anterior puede crecer: «EL DO» y «EL DOLOR» siguen siendo la misma línea.
  // No buscamos coincidencias en mitad del texto nuevo.
  function captionOverlap(previous, current) {
    for (let size = Math.min(previous.length, current.length); size > 0; size--) {
      const start = previous.length - size;
      if (previous.slice(start).every((word, i) => captionWordMatches(word, current[i], size > 1 && i === size - 1))) {
        return start;
      }
    }
    // Una corrección dentro de la misma línea puede no conservar todo el final.
    // Antes preferimos el solapamiento completo, aunque repita la primera palabra.
    if (captionWordMatches(previous[0], current[0], previous.length === 1)) return 0;
    return -1;
  }

  function trimRollingHistory() {
    // Lo ya leído y fuera de pantalla no hace falta para la próxima comparación.
    const count = Math.min(rolling.rawStart, rolling.sentCount);
    if (!count) return;
    rolling.words = rolling.words.slice(count);
    rolling.rawStart -= count;
    rolling.sentCount -= count;
    rolling.speakerEnds = rolling.speakerEnds.filter(end => end > count).map(end => end - count);
  }

  function rollingVideoKey() {
    return String(S.currentVideo?.currentSrc || S.currentVideo?.src || "");
  }

  function recoverRollingRoll(current) {
    const memory = rolling.gapMemory;
    rolling.gapMemory = null;
    if (!memory) return;
    const age = Date.now() - memory.at;
    if (age < 0 || age > ROLLING_ROLL_RECOVERY_MS || memory.video !== (S.currentVideo || null) || memory.videoKey !== rollingVideoKey()) return;
    const position = S.currentVideo?.currentTime;
    if (Number.isFinite(position) && Number.isFinite(memory.videoTime)) {
      const expected = age / 1000 * memory.rate;
      if (S.currentVideo.seeking || Math.abs(position - memory.videoTime - expected) > 1) return;
    }
    const prev = wordsOf(memory.raw), curr = wordsOf(current);
    const start = captionOverlap(prev, curr);
    // Una cola larga de la línea anterior indica desplazamiento. No usar esta
    // memoria para una frase completa idéntica ni para coincidencias cortas:
    // podrían ser repeticiones reales del diálogo después de un vacío.
    if (start <= 0 || prev.length - start < 3) return;
    rolling.raw = memory.raw;
    rolling.markers = memory.markers;
    rolling.speakerEnds = memory.speakerEnds;
    rolling.words = memory.words;
    rolling.rawStart = memory.rawStart;
    rolling.sentCount = memory.sentCount;
    logRolling("gap", { phase: "continued", gapMs: Date.now() - memory.emptySince, overlapWords: prev.length - start });
  }

  // Los marcadores de hablante no se leen, pero sí terminan la frase anterior.
  // Guardar sus posiciones permite conservarlas al desplazarse las líneas.
  function updateRollingSpeakers(source, start) {
    const ends = rolling.speakerEnds.filter(end => end <= start);
    let count = 0;
    for (const token of wordsOf(source)) {
      if (/^>+$/.test(token)) {
        if (token.length >= 2) ends.push(start + count);
      } else {
        count++;
      }
    }
    rolling.speakerEnds = [...new Set(ends)];
    rolling.markers = source;
  }

  function rollingBoundary() {
    let boundary = null, clause = null;
    let length = 0;
    for (let i = rolling.sentCount; i < rolling.words.length; i++) {
      const word = rolling.words[i];
      length += word.length + 1;
      if (/[.!?…]["”’')\]]*$/.test(word)) {
        boundary = { end: i + 1, reason: "sentence" };
      } else if (rolling.speakerEnds.includes(i + 1)) {
        boundary = { end: i + 1, reason: "speaker" };
      } else if (/[,;:]["”’')\]]*$/.test(word) && length >= 45 && i - rolling.sentCount >= 3) {
        clause = { end: i + 1, reason: "clause" };
      }
    }
    return boundary || clause;
  }

  function flushRolling(reason, end = rolling.words.length) {
    if (!S.extensionActiva || S.effectiveFuente !== "visual" || rendererKind() !== "rolling" || !KWSR.voice?.shouldReadNow?.()) {
      resetRolling("inactive");
      return false;
    }
    if (end <= rolling.sentCount) return false;
    clearRollingTimers();
    const text = rolling.words.slice(rolling.sentCount, end).join(" ");
    rolling.sentCount = end;
    trimRollingHistory();
    logRolling("flush", { reason, text, pendingMs: Date.now() - rolling.since });
    try { KWSR.flowTiming?.noteOutput?.("adapter", text); } catch {}
    KWSR.voice?.leerTextoAccesible?.(text);
    return true;
  }

  function queueRollingDelivery() {
    clearTimeout(rolling.settleTimer);
    clearTimeout(rolling.boundaryTimer);
    rolling.settleTimer = rolling.boundaryTimer = null;
    if (rolling.sentCount >= rolling.words.length) {
      clearRollingTimers();
      return;
    }
    const now = Date.now();
    if (rolling.limitDue === null) {
      rolling.since = now;
      rolling.limitDue = now + ROLLING_LIMIT_MS;
    }
    const boundary = rollingBoundary();
    if (boundary) {
      // Juntar cambios próximos ("MAMÁ! PAPÁ!") sin retener una frase terminada
      // mientras siguen llegando palabras de la próxima.
      if (rolling.boundaryDue === null) rolling.boundaryDue = now + ROLLING_BOUNDARY_MAX_MS;
      const due = Math.min(rolling.changedAt + ROLLING_BOUNDARY_QUIET_MS, rolling.boundaryDue);
      rolling.boundaryTimer = setTimeout(() => {
        rolling.boundaryTimer = null;
        const ready = rollingBoundary();
        if (ready && flushRolling(ready.reason, ready.end)) queueRollingDelivery();
      }, Math.max(0, due - now));
    } else {
      rolling.boundaryDue = null;
    }
    rolling.settleTimer = setTimeout(() => {
      rolling.settleTimer = null;
      // Una letra final puede seguir creciendo aunque el origen se detenga.
      // El espacio, la puntuación o el fin de cue confirman su terminación.
      if (/^\p{L}$/u.test(fp(rolling.words.at(-1)))) return;
      flushRolling("stable");
    }, Math.max(0, rolling.changedAt + ROLLING_SETTLE_MS - now));
    if (rolling.limitTimer === null) {
      rolling.limitTimer = setTimeout(() => {
        rolling.limitTimer = null;
        const ready = rollingBoundary();
        // Si no hay puntuación, acotar la espera conservando la palabra final.
        if (flushRolling(ready?.reason || "continuous", ready?.end ?? rolling.words.length - 1)) {
          queueRollingDelivery();
        } else {
          rolling.limitDue = null;
        }
      }, Math.max(0, rolling.limitDue - now));
    }
  }

  function pollRolling(picked) {
    const source = normalize(picked.text);
    const current = cleanRollingText(source);
    if (!current) {
      // El reproductor puede retirar los nodos antes de colocar sus reemplazos.
      // Confirmamos que el vacío persiste antes de olvidar lo ya leído.
      if (rolling.raw && rolling.emptySince === null) {
        clearRollingTimers(true);
        rolling.emptySince = Date.now();
        logRolling("gap", { phase: "start", raw: rolling.raw });
        rolling.gapTimer = setTimeout(() => {
          rolling.gapTimer = null;
          if (!S.extensionActiva || S.effectiveFuente !== "visual" || rendererKind() !== "rolling" || !KWSR.voice?.shouldReadNow?.()) {
            resetRolling("inactive");
            return;
          }
          // Releer el DOM evita confirmar un vacío si el texto volvió antes
          // que el observador o el sondeo pudieran avisarnos.
          const next = getRendererText("rolling");
          if (cleanRollingText(next.text)) {
            pollRolling(next);
            return;
          }
          logRolling("gap", { phase: "confirmed", gapMs: Date.now() - rolling.emptySince });
          flushRolling("cue-end");
          const memory = rolling.raw ? {
            raw: rolling.raw, markers: rolling.markers, speakerEnds: [...rolling.speakerEnds],
            words: [...rolling.words], rawStart: rolling.rawStart, sentCount: rolling.sentCount,
            at: Date.now(), emptySince: rolling.emptySince, video: S.currentVideo || null, videoKey: rollingVideoKey(),
            videoTime: S.currentVideo?.currentTime, rate: Number(S.currentVideo?.playbackRate || 1)
          } : null;
          resetRolling("empty-gap");
          rolling.gapMemory = memory;
        }, ROLLING_GAP_MS);
      }
      return false;
    }
    const hadGap = rolling.emptySince !== null;
    if (hadGap) {
      clearTimeout(rolling.gapTimer);
      rolling.gapTimer = null;
      logRolling("gap", { phase: "restored", gapMs: Date.now() - rolling.emptySince });
      rolling.emptySince = null;
    }
    if (!rolling.raw && rolling.gapMemory) recoverRollingRoll(current);
    if (current === rolling.raw) {
      const markersChanged = source !== rolling.markers;
      if (markersChanged) updateRollingSpeakers(source, rolling.rawStart);
      if (hadGap || markersChanged) queueRollingDelivery();
      return true;
    }
    const oldWords = wordsOf(rolling.raw);
    const newWords = wordsOf(current);
    const overlap = oldWords.length ? captionOverlap(oldWords, newWords) : -1;
    if (oldWords.length && overlap < 0) {
      flushRolling("cue-change");
      resetRolling("cue-change");
    }
    const start = overlap < 0 ? 0 : rolling.rawStart + overlap;
    updateRollingSpeakers(source, start);
    const updated = [...rolling.words.slice(0, start), ...newWords];
    // Si el origen completa una palabra después de haberla leído, repetimos
    // solo desde esa corrección; el prefijo sin cambios no vuelve a salir.
    for (let i = start; i < Math.min(rolling.sentCount, updated.length); i++) {
      if (fp(rolling.words[i]) !== fp(updated[i])) {
        rolling.sentCount = i;
        break;
      }
    }
    rolling.words = updated;
    rolling.rawStart = start;
    rolling.sentCount = Math.min(rolling.sentCount, updated.length);
    rolling.raw = current;
    rolling.changedAt = Date.now();
    trimRollingHistory();
    logRolling("live", { selector: picked.selector, raw: normalize(picked.text), pending: rolling.words.slice(rolling.sentCount).join(" ") });
    queueRollingDelivery();
    return true;
  }

  const originalStart = KWSR.visual.startVisual?.bind(KWSR.visual);
  const originalStop = KWSR.visual.stopVisualObserver?.bind(KWSR.visual);
  const originalPoll = KWSR.visual.pollVisualTick?.bind(KWSR.visual);
  const originalReselect = KWSR.visual.visualReselectTick?.bind(KWSR.visual);
  const originalReset = KWSR.visual.resetVisualDedupe?.bind(KWSR.visual);

  function rendererKind() {
    return KWSR.renderers?.detectIncremental?.() || '';
  }

  function wordsOf(text) {
    return normalize(text).split(/\s+/).filter(Boolean);
  }

  function fp(text) {
    return normalize(text)
      .toLowerCase()
      .replace(/[.,;:!?¿¡"“”'’()\[\]{}…]/g, "")
      .trim();
  }

  function isVisible(el) {
    try {
      if (!el || !(el instanceof Element)) return false;
      if (el.closest?.("#kathware-overlay-root,#kathware-overlay-panel,#kw-toast,#kwsr-live-region,#kathware-live-region")) return false;

      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      if (Number(style.opacity || 1) <= 0.01) return false;

      const r = el.getBoundingClientRect();
      return r.width >= 2 && r.height >= 2;
    } catch {
      return false;
    }
  }

  function looksLikeNoise(el, text) {
    const t = normalize(text);
    if (!t || t.length < 1 || t.length > 500) return true;

    const tag = (el?.tagName || "").toUpperCase();
    if (["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA", "LABEL", "OPTION"].includes(tag)) return true;

    try {
      if (el.closest?.("button,a,input,select,textarea,[role='button'],[role='slider'],[role='menu'],[role='dialog']")) return true;
    } catch {}

    const sig = `${el?.id || ""} ${el?.className || ""}`.toLowerCase();
    if (/control|settings|menu|tooltip|toast|popup|volume|quality|speed|seek|progress|advert/.test(sig)) return true;

    return /subtítulos desactivados|subtitulos desactivados|opciones de audio|estilo de subtítulos|english \[cc\]|español \(latinoamérica\)/i.test(t);
  }

  function getRendererText(p = rendererKind()) {
    const renderer = KWSR.renderers?.get?.(p);
    if (!renderer) return { text: "", renderer: "" };

    for (const selector of renderer.selectors) {
      let nodes = [];
      try { nodes = KWSR.renderers.query(selector); } catch {}
      if (!nodes.length) continue;

      const parts = [];
      const seen = new Set();

      for (const el of nodes) {
        if (!isVisible(el) || (KWSR.visual.validFallbackNode && !KWSR.visual.validFallbackNode(el))) continue;
        const text = normalize(el.innerText || el.textContent || "");
        if (!text || looksLikeNoise(el, text)) continue;

        const key = fp(text);
        // En Segmented dos segmentos distintos pueden repetir una palabra de
        // forma intencional («arriba, abajo, arriba»), o contener solo una coma.
        if (p !== "segmented" && (!key || seen.has(key))) continue;
        seen.add(key);
        parts.push(text);
      }

      if (parts.length) {
        return {
          text: normalize(parts.join(" ")),
          renderer: renderer.label, kind: p,
          selector
        };
      }
    }

    return { text: "", renderer: renderer.name };
  }

  function cleanSegmentedText(text) {
    return normalize(normalize(text).replace(/\s+([,.;:!?…])/g, "$1").replace(/^[,.;:!?…]+\s*/, ""));
  }

  function logSegmented(event, data) {
    if (CFG.debug) {
      KWSR.log?.(`CONSOLE RENDERER ${event} ${JSON.stringify({ renderer: RENDERERS.segmented.name, revision: SEGMENTED_READER_REVISION, ...data })}`);
    }
  }

  // Se conserva esta utilidad de diagnóstico. La lectura usa las palabras
  // pendientes completas, para poder corregirlas sin concatenar sus versiones.
  function getDelta(previous, current) {
    previous = cleanSegmentedText(previous);
    current = cleanSegmentedText(current);
    if (!previous) return current;
    if (!current || current === previous) return "";
    const prev = wordsOf(previous), curr = wordsOf(current);
    const start = captionOverlap(prev, curr);
    if (start < 0) return current;
    const count = Math.min(prev.length - start, curr.length);
    for (let i = 0; i < count; i++) {
      if (prev[start + i] !== curr[i]) return curr.slice(i).join(" ");
    }
    return curr.slice(count).join(" ");
  }

  function clearFlushTimer(preserveLimit = false) {
    clearTimeout(state.flushTimer);
    clearTimeout(state.limitTimer);
    state.flushTimer = state.limitTimer = null;
    if (!preserveLimit) state.limitDue = null;
  }

  function resetSegmented(reason = "manual") {
    if (state.lastRaw) logSegmented("reset", { reason });
    clearFlushTimer();
    clearTimeout(state.gapTimer);
    state.gapTimer = state.emptySince = null;
    state.lastRaw = "";
    state.words = [];
    state.rawStart = state.sentCount = 0;
  }

  function trimSegmentedHistory() {
    const count = Math.min(state.rawStart, state.sentCount);
    if (!count) return;
    state.words = state.words.slice(count);
    state.rawStart -= count;
    state.sentCount -= count;
  }

  // Entrega un prefijo de las palabras pendientes. Un plazo continuo conserva
  // el temporizador de pausa para que la última palabra no quede sin entregar.
  function flush(reason = "flush", end = state.words.length) {
    if (reason === "continuous") {
      clearTimeout(state.limitTimer);
      state.limitTimer = state.limitDue = null;
    } else {
      clearFlushTimer();
    }
    if (!S.extensionActiva || S.effectiveFuente !== "visual" || rendererKind() !== "segmented" || !KWSR.voice?.shouldReadNow?.()) {
      resetSegmented("inactive");
      return;
    }
    if (end <= state.sentCount) return;
    const text = cleanSegmentedText(state.words.slice(state.sentCount, end).join(" "));
    state.sentCount = end;
    trimSegmentedHistory();
    if (!text) return;
    logSegmented("flush", { reason, text, pendingMs: Date.now() - state.since });
    KWSR.voice?.leerTextoAccesible?.(text);
  }

  function segmentedBoundary() {
    let boundary = null;
    for (let i = state.sentCount; i < state.words.length; i++) {
      const word = state.words[i];
      const length = state.words.slice(state.sentCount, i + 1).join(" ").length;
      if (/[.!?…:]["”’')]*$/.test(word)) {
        boundary = { end: i + 1, reason: "sentence" };
      } else if (/[,;]["”’')]*$/.test(word) && length >= 45 && i - state.sentCount >= 2) {
        boundary = { end: i + 1, reason: "soft" };
      }
      if (length >= 140 && i - state.sentCount >= 2) {
        // Preferir una pausa natural; con texto continuo, no cortar la última
        // palabra visible porque todavía puede estar en formación.
        return boundary || (i < state.words.length - 1 ? { end: i + 1, reason: "limit" } : null);
      }
    }
    return boundary;
  }

  function queueSegmentedDelivery() {
    clearTimeout(state.flushTimer);
    state.flushTimer = null;
    if (state.sentCount < state.words.length && state.limitDue === null) state.since = Date.now();
    const boundary = segmentedBoundary();
    if (boundary) flush(boundary.reason, boundary.end);
    if (state.sentCount >= state.words.length) return;
    state.flushTimer = setTimeout(() => flush("pause"), SEGMENTED_PAUSE_MS);
    // Este límite se inicia con la primera palabra pendiente y no se reinicia
    // al llegar más palabras. La pausa por sí sola podía demorar toda la frase.
    if (state.limitTimer === null) {
      if (state.limitDue === null) {
        state.since = Date.now();
        state.limitDue = state.since + SEGMENTED_LIMIT_MS;
      }
      state.limitTimer = setTimeout(() => flush("continuous", state.words.length - 1), Math.max(0, state.limitDue - Date.now()));
    }
  }

  function pollSegmented(picked) {
    const current = cleanSegmentedText(picked.text);
    if (!current) {
      if (state.lastRaw && state.emptySince === null) {
        clearFlushTimer(true);
        state.emptySince = Date.now();
        logSegmented("gap", { phase: "start" });
        state.gapTimer = setTimeout(() => {
          state.gapTimer = null;
          if (!S.extensionActiva || S.effectiveFuente !== "visual" || rendererKind() !== "segmented" || !KWSR.voice?.shouldReadNow?.()) {
            resetSegmented("inactive");
            return;
          }
          const next = getRendererText("segmented");
          if (cleanSegmentedText(next.text)) return pollSegmented(next);
          logSegmented("gap", { phase: "confirmed", gapMs: Date.now() - state.emptySince });
          flush("cue-end");
          resetSegmented("empty-gap");
        }, SEGMENTED_GAP_MS);
      }
      return false;
    }
    const hadGap = state.emptySince !== null;
    if (hadGap) {
      clearTimeout(state.gapTimer);
      state.gapTimer = null;
      logSegmented("gap", { phase: "restored", gapMs: Date.now() - state.emptySince });
      state.emptySince = null;
    }
    if (current === state.lastRaw) {
      if (hadGap) queueSegmentedDelivery();
      return true;
    }
    const prev = wordsOf(state.lastRaw), curr = wordsOf(current);
    const overlap = prev.length ? captionOverlap(prev, curr) : -1;
    if (prev.length && overlap < 0) {
      flush("cue-change");
      resetSegmented("cue-change");
    }
    const start = overlap < 0 ? 0 : state.rawStart + overlap;
    const updated = [...state.words.slice(0, start), ...curr];
    for (let i = start; i < Math.min(state.sentCount, updated.length); i++) {
      if (fp(state.words[i]) !== fp(updated[i])) {
        state.sentCount = i;
        break;
      }
    }
    state.words = updated;
    state.rawStart = start;
    state.sentCount = Math.min(state.sentCount, updated.length);
    state.lastRaw = current;
    trimSegmentedHistory();
    logSegmented("live", { selector: picked.selector || "", raw: normalize(picked.text), pending: state.words.slice(state.sentCount).join(" ") });
    queueSegmentedDelivery();
    return true;
  }

  function livePoll() {
    if (!S.extensionActiva || S.effectiveFuente !== 'visual' || !KWSR.voice?.shouldReadNow?.()) return false;
    const kind = rendererKind();
    if (kind !== activeKind) { resetLiveState('renderer-change'); originalReset?.(); activeKind = kind; }
    if (!kind) return false;
    const picked = getRendererText(kind);
    S.visualSelectorChoice = { source: kind, renderer: kind, selector: picked.selector || '', fallback: true };
    S.visualSelectorUsed = picked.selector || kind;
    return kind === 'rolling' ? pollRolling(picked) : pollSegmented(picked);
  }
  function resetLiveState(reason = 'manual') { resetRolling(reason); resetSegmented(reason); }
  KWSR.visual.startVisual = () => {
    resetLiveState('start'); activeKind = '';
    originalStart?.();
    livePoll();
  };
  KWSR.visual.stopVisualObserver = () => {
    resetLiveState('stop'); activeKind = '';
    return originalStop?.();
  };
  KWSR.visual.pollVisualTick = (...args) => {
    if (rendererKind()) return livePoll();
    if (activeKind) { resetLiveState('renderer-change'); originalReset?.(); activeKind = ''; }
    return originalPoll?.(...args);
  };
  KWSR.visual.visualReselectTick = (...args) => {
    if (rendererKind()) return livePoll();
    return originalReselect?.(...args);
  };
  KWSR.visual.resetVisualDedupe = (...args) => {
    resetLiveState('dedupe-reset'); activeKind = '';
    return originalReset?.(...args);
  };
  KWSR.incremental = KWSR.consoleRenderers = {

    flowReaderRevision: ROLLING_READER_REVISION,
    youtubeReaderRevision: SEGMENTED_READER_REVISION,
    livePoll,
    flush,
    getRendererText,
    getDelta,
    resetLiveState
  };
})();
