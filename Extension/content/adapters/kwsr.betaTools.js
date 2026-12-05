// -----------------------------------------------------------------------------
// KathWare SubtitleReader - kwsr.betaTools.js
// -----------------------------------------------------------------------------
// Herramientas de prueba para 3.0.0-beta.
//
// Añade a la interfaz existente:
// - nombres de controles accesibles y textuales;
// - Debug ON/OFF;
// - Reiniciar lectura;
// - diagnóstico resumido en consola, incluida la región de anuncios.
//
// Atajos adicionales:
// - Alt+Shift+D = activar/desactivar debug.
// - Alt+Shift+R = reiniciar pipeline de lectura.
// - Alt+Shift+M / N = marcar audio y subtítulo de Flow, respectivamente.
// -----------------------------------------------------------------------------

// PARA UBICARTE
// Agrega diagnóstico, debug y reinicio al panel de la beta.
// debug = mensajes para investigar; diagnóstico = foto del estado actual.
// Buscá getDebugState para los datos y printDebugState para imprimirlos.
//

(() => {
  const KWSR = window.KWSR;
  if (!KWSR || !KWSR.overlay || KWSR.betaTools) return;

  const S = KWSR.state;
  const CFG = KWSR.CFG || {};

  function notify(text) {
    try { KWSR.toast?.notify?.(text); } catch {}
  }

  function platform() {
    return KWSR.platforms?.getPlatform?.() || "generic";
  }

  function getVideoDebug() {
    const v = S.currentVideo || KWSR.video?.getMainVideo?.();
    if (!v) return { found: false };

    let tracks = [];
    try {
      tracks = Array.from(v.textTracks || []).map((t, index) => ({
        index,
        kind: t.kind || "",
        label: t.label || "",
        language: t.language || "",
        mode: t.mode || "",
        activeCues: Number(t.activeCues?.length || 0),
        cues: Number(t.cues?.length || 0)
      }));
    } catch {}

    return {
      found: true,
      paused: !!v.paused,
      ended: !!v.ended,
      currentTime: Number(v.currentTime || 0),
      duration: Number.isFinite(v.duration) ? Number(v.duration) : null,
      muted: !!v.muted,
      volume: Number(v.volume ?? 1),
      currentSrc: String(v.currentSrc || v.src || ""),
      textTracks: tracks
    };
  }

  function getDebugState() {
    let liveCandidate = null;
    try {
      const c = KWSR.incremental?.getRendererText?.();
      if (c?.text) liveCandidate = c;
    } catch {}

    return {
      version: KWSR.version,
      flowReaderRevision: KWSR.consoleRenderers?.flowReaderRevision || null,
      youtubeReaderRevision: KWSR.consoleRenderers?.youtubeReaderRevision || null,
      liveRegion: KWSR.voice?.getLiveRegionState?.() || null,
      ttsRecovery: KWSR.voice?.getTTSState?.() || null,
      flowTiming: platform() === "flow" ? KWSR.flowTiming?.getReport?.() || null : null,
      platform: platform(),
      extensionActiva: !!S.extensionActiva,
      modoNarrador: S.modoNarradorGlobal,
      fuenteConfigurada: S.fuenteSubGlobal,
      fuenteEfectiva: S.effectiveFuente,
      renderer: S.visualSelectorChoice?.source || null,
      recognition: KWSR.recognition?.getState?.() || null,
      visualSelectorUsed: S.visualSelectorUsed || "",
      selectorSearch: KWSR.visual?.getSelectorSearchState?.() || null,
      visualObserverActive: !!S.visualObserverActive,
      currentTrack: S.currentTrack ? {
        kind: S.currentTrack.kind || "",
        label: S.currentTrack.label || "",
        language: S.currentTrack.language || "",
        mode: S.currentTrack.mode || ""
      } : null,
      debug: !!CFG.debug,
      debugVisual: !!CFG.debugVisual,
      liveCandidate,
      groupedLineCandidate: S.visualSelectorChoice?.source === "grouped-table" ? KWSR.visual?.getGroupedLineCandidate?.() : null,
      lastVisualText: S._visualLastText || "",
      lastEmittedText: S.lastEmitText || "",
      openShadowRoots: Math.max(0, (KWSR.renderers?.roots?.().length || 1) - 1),
      video: getVideoDebug(),
      embeddedFrames: document.querySelectorAll("iframe").length,
      url: location.href,
      at: new Date().toISOString()
    };
  }

  function printDebugState(reason = "manual") {
    const data = getDebugState();
    console.log(`[KWSR DEBUG] ${reason} ${JSON.stringify(data)}`);
    return data;
  }

  function getSupportState() {
    const search = KWSR.visual?.getSelectorSearchState?.() || {};
    return {
      version: KWSR.version,
      platform: platform(),
      extensionActiva: !!S.extensionActiva,
      modoNarrador: S.modoNarradorGlobal,
      fuenteEfectiva: S.effectiveFuente,
      debug: !!CFG.debug,
      videoFound: !!S.currentVideo,
      selectorSearch: {
        status: search.status || "waiting",
        total: search.total || 0,
        attempted: search.attempted || 0,
        selected: search.selected || null
      }
    };
  }

  function setDebug(value) {
    const on = Boolean(value);
    CFG.debug = on;
    CFG.debugVisual = on;

    try {
      KWSR.api?.storage?.local?.set?.({
        debug: on,
        debugVisual: on
      });
    } catch {}

    notify(`Debug ${on ? "activado" : "desactivado"}`);
    printDebugState(on ? "debug-on" : "debug-off");
    updateAccessibleStatus();
  }

  function toggleDebug() {
    setDebug(!CFG.debug);
  }

  function restartReading(reason = "manual") {
    try { KWSR.voice?.detenerLectura?.(); } catch {}
    try { KWSR.pipeline?.restartPipeline?.(); } catch {}

    notify("Lectura reiniciada");

    if (CFG.debug) {
      setTimeout(() => printDebugState(`restart:${reason}`), 100);
    }

    updateAccessibleStatus();
  }

  function updateAccessibleStatus() {
    if (!S.overlayStatus) return;

    const label = KWSR.platforms?.platformLabel?.(platform()) || "Sitio";
    const enabled = S.extensionActiva ? "activado" : "desactivado";
    const mode =
      S.modoNarradorGlobal === "lector" ? "lector de pantalla" :
      S.modoNarradorGlobal === "sintetizador" ? "voz del navegador" :
      "silencio";
    const engine =
      S.effectiveFuente === "track" ? "TRACK" :
      S.effectiveFuente === "visual" ? "VISUAL" :
      S.effectiveFuente === "ocr" ? "OCR local" :
      S.effectiveFuente === "ai" ? "IA" :
      "AUTO";

    S.overlayStatus.textContent =
      `SubtitleReader ${enabled}. Salida: ${mode}. Motor: ${engine}. ` +
      `Plataforma: ${label}. Debug: ${CFG.debug ? "activado" : "desactivado"}.`;
  }

  function makeButton(label, ariaLabel, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-label", ariaLabel || label);
    Object.assign(b.style, {
      padding: "7px 10px",
      borderRadius: "10px",
      border: "0",
      cursor: "pointer",
      background: "rgba(255,255,255,0.14)",
      color: "#fff"
    });
    b.addEventListener("click", onClick);
    return b;
  }

  const FLOW_TIMING_HELP = "En Flow, pulsá Alt+Shift+M cuando escuches el diálogo y Alt+Shift+N cuando aparezca o se lea ese mismo subtítulo.";

  function flowTimingMessage(data) {
    if (data.phase === "waiting-subtitle") return "Audio marcado. Marcá el subtítulo en los próximos 30 segundos.";
    if (data.phase === "measured") {
      const seconds = (data.manualDelayMs / 1000).toFixed(2).replace(".", ",");
      return `Pasaron ${seconds} segundos entre tus dos marcas. La consola tiene el detalle de Flow y de la lectura.`;
    }
    if (data.phase === "expired") return "Pasaron 30 segundos sin la segunda marca. Pulsá Alt+Shift+M para volver a medir.";
    if (data.phase === "invalid") return "No se completó la medición. Empezá con Alt+Shift+M mientras Flow reproduce el video, sin pausarlo ni cambiar de posición.";
    return "Todavía no hay una medición.";
  }

  function addFlowTimingTools(tools) {
    if (platform() !== "flow" || !KWSR.flowTiming) return;
    const section = document.createElement("div");
    section.setAttribute("role", "group");
    section.setAttribute("aria-label", "Medir el atraso de subtítulos de Flow");
    const help = document.createElement("p");
    help.textContent = FLOW_TIMING_HELP;
    const status = document.createElement("p");
    status.id = "kwsr-flow-timing-status";
    // No anunciar las marcas: se hacen mientras se escucha el diálogo o la voz.
    section.append(help, status);
    tools.append(section);
    KWSR.flowTiming.setListener(data => {
      const message = flowTimingMessage(data);
      if (status.textContent !== message) status.textContent = message;
    });
  }

  function enhanceOverlay() {
    const panel = S.overlayPanel;
    if (!panel || panel.dataset.kwsrBetaEnhanced === "1") {
      updateAccessibleStatus();
      return;
    }

    panel.dataset.kwsrBetaEnhanced = "1";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Controles de KathWare SubtitleReader");

    // Reemplazamos símbolos por nombres textuales. El aria-label se conserva.
    const labels = {
      "Reproducir": "Reproducir",
      "Pausar": "Pausar",
      "Atrasar 10 segundos": "Retroceder 10 segundos",
      "Adelantar 10 segundos": "Avanzar 10 segundos",
      "Silenciar / Activar sonido": "Silenciar o activar sonido",
      "Subtítulos": "Subtítulos",
      "Pantalla completa": "Pantalla completa",
      "Cerrar panel": "Cerrar"
    };

    panel.querySelectorAll("button[aria-label]").forEach((button) => {
      const aria = button.getAttribute("aria-label") || "";
      if (labels[aria]) button.textContent = labels[aria];
    });

    let tools = panel.querySelector("#kwsr-beta-tools");
    if (!tools) {
      tools = document.createElement("div");
      tools.id = "kwsr-beta-tools";
      tools.setAttribute("role", "group");
      tools.setAttribute("aria-label", "Herramientas de prueba");
      Object.assign(tools.style, {
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
        marginTop: "10px"
      });

      tools.append(
        makeButton("Debug", "Activar o desactivar debug", toggleDebug),
        makeButton("Diagnóstico", "Mostrar diagnóstico en consola", () => {
          printDebugState("button");
          notify("Diagnóstico enviado a la consola");
        }),
        makeButton("Reiniciar lectura", "Reiniciar lectura de subtítulos", () => restartReading("button"))
      );

      addFlowTimingTools(tools);

      panel.appendChild(tools);
    }

    const hotkeys = panel.querySelector("[aria-label='Atajos de teclado']");
    if (hotkeys) {
      hotkeys.textContent =
        "Atajos: Alt+Shift+K activar/desactivar; Alt+Shift+L cambiar salida; " +
        "Alt+Shift+O abrir/cerrar panel; Alt+Shift+D debug; Alt+Shift+R reiniciar lectura." +
        (platform() === "flow" ? " " + FLOW_TIMING_HELP : "");
    }

    // Si el módulo original vuelve a escribir el status, lo corregimos a texto simple.
    if (S.overlayStatus && !S.overlayStatus.__kwsrBetaObserver) {
      const statusObserver = new MutationObserver(() => {
        const current = S.overlayStatus?.textContent || "";
        if (/ON|OFF|TRACK|VISUAL|AUTO/.test(current) && !current.startsWith("SubtitleReader ")) {
          updateAccessibleStatus();
        }
      });
      statusObserver.observe(S.overlayStatus, { childList: true, characterData: true, subtree: true });
      S.overlayStatus.__kwsrBetaObserver = statusObserver;
    }

    updateAccessibleStatus();
  }

  const originalEnsureOverlay = KWSR.overlay.ensureOverlay?.bind(KWSR.overlay);
  const originalUpdateStatus = KWSR.overlay.updateOverlayStatus?.bind(KWSR.overlay);
  const originalSetPanelOpen = KWSR.overlay.setPanelOpen?.bind(KWSR.overlay);

  KWSR.overlay.ensureOverlay = (...args) => {
    const result = originalEnsureOverlay?.(...args);
    enhanceOverlay();
    return result;
  };

  KWSR.overlay.updateOverlayStatus = (...args) => {
    const result = originalUpdateStatus?.(...args);
    enhanceOverlay();
    updateAccessibleStatus();
    return result;
  };

  KWSR.overlay.setPanelOpen = (open) => {
    const result = originalSetPanelOpen?.(open);
    if (open) enhanceOverlay();
    return result;
  };

  function handleBetaHotkeys(e) {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;

    const key = String(e.key || "").toLowerCase();
    const flowMark = (key === "m" || key === "n") && platform() === "flow" && S.extensionActiva && KWSR.flowTiming;
    if (key !== "d" && key !== "r" && !flowMark) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    if (flowMark) {
      if (!e.repeat) {
        if (key === "m") KWSR.flowTiming.markAudio();
        else KWSR.flowTiming.markSubtitle();
      }
      return;
    }

    if (key === "d") {
      toggleDebug();
      return;
    }

    if (key === "r") {
      restartReading("hotkey");
    }
  }

  document.addEventListener("keydown", handleBetaHotkeys, true);

  KWSR.betaTools = {
    toggleDebug,
    setDebug,
    getDebugState,
    getSupportState,
    printDebugState,
    restartReading,
    enhanceOverlay,
    updateAccessibleStatus
  };
})();
