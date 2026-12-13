(function () {
  const STORAGE_KEY = 'cardano_hub_progress_v1';
  const compactLayout = window.matchMedia('(max-width: 980px)');

  function defaultProgress() {
    return {
      mod1aDone: false,
      mod1aExps: [],
      mod1bDone: false,
      mod2aDone: false,
      mod2aMissions: [],
      mod2bDone: false,
      mod2bAnswers: {},
      mod3aDone: false,
      mod3aActions: [],
      mod3bDone: false,
      mod3bState: { stakingDone: false, visitedCases: ['escrow'] },
      mod4aDone: false
    };
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultProgress();
      const parsed = JSON.parse(raw);
      return {
        mod1aDone: Boolean(parsed.mod1aDone),
        mod1aExps: Array.isArray(parsed.mod1aExps) ? parsed.mod1aExps : [],
        mod1bDone: Boolean(parsed.mod1bDone),
        mod2aDone: Boolean(parsed.mod2aDone),
        mod2aMissions: Array.isArray(parsed.mod2aMissions) ? parsed.mod2aMissions : [],
        mod2bDone: Boolean(parsed.mod2bDone),
        mod2bAnswers: parsed.mod2bAnswers && typeof parsed.mod2bAnswers === 'object' ? parsed.mod2bAnswers : {},
        mod3aDone: Boolean(parsed.mod3aDone),
        mod3aActions: Array.isArray(parsed.mod3aActions) ? parsed.mod3aActions : [],
        mod3bDone: Boolean(parsed.mod3bDone),
        mod3bState: parsed.mod3bState && typeof parsed.mod3bState === 'object'
          ? parsed.mod3bState
          : { stakingDone: false, visitedCases: ['escrow'] },
        mod4aDone: Boolean(parsed.mod4aDone)
      };
    } catch {
      return defaultProgress();
    }
  }

  function saveProgress(p) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    } catch {
      // Ignorar si el navegador bloquea storage en modo privado
    }
  }

  const progress = loadProgress();

  function renderProgressUI() {
    const flags = [
      ['check-mod-1a', progress.mod1aDone],
      ['check-mod-1b', progress.mod1bDone],
      ['check-mod-2a', progress.mod2aDone],
      ['check-mod-2b', progress.mod2bDone],
      ['check-mod-3a', progress.mod3aDone],
      ['check-mod-3b', progress.mod3bDone],
      ['check-mod-4a', progress.mod4aDone]
    ];

    const doneCount = flags.filter(([, done]) => done).length;
    const pct = Math.round((doneCount / flags.length) * 100);

    document.getElementById('progress-label').textContent = `${doneCount} / ${flags.length}`;
    document.getElementById('progress-fill').style.width = `${pct}%`;

    flags.forEach(([id, done]) => {
      const dot = document.getElementById(id);
      if (dot) {
        dot.classList.toggle('done', done);
        dot.title = done ? 'Completado' : 'Pendiente';
      }
    });
  }

  /** @param {string} viewId @returns {void} */
  function switchView(viewId) {
    const view = document.getElementById(`view-${viewId}`);

    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      const active = btn.dataset.view === viewId;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    document.querySelectorAll('.module-view').forEach((sec) => {
      sec.classList.toggle('active', sec === view);
    });

    const heading = document.getElementById(view.getAttribute('aria-labelledby'));
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });

    if (compactLayout.matches) {
      view.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }

  function init() {
    const menu = document.getElementById('module-menu');
    menu.open = !compactLayout.matches;
    compactLayout.addEventListener('change', (event) => {
      // Al pasar a escritorio, el menú queda disponible como barra lateral.
      if (!event.matches) menu.open = true;
    });

    document.querySelectorAll('button[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (compactLayout.matches) menu.open = false;
        switchView(btn.dataset.view);
      });
    });

    window.CardanoHub.ChainSim.init();

    window.CardanoHub.Mod1A.init(progress.mod1aExps, (isDone, exps) => {
      progress.mod1aDone = isDone;
      progress.mod1aExps = exps;
      saveProgress(progress);
      renderProgressUI();
    });

    window.CardanoHub.Mod1B.init(progress.mod1bDone, (isDone) => {
      progress.mod1bDone = isDone;
      saveProgress(progress);
      renderProgressUI();
    });

    window.CardanoHub.Mod2A.init(progress.mod2aMissions, (isDone, missions) => {
      progress.mod2aDone = isDone;
      progress.mod2aMissions = missions;
      saveProgress(progress);
      renderProgressUI();
    });

    window.CardanoHub.Mod2B.init(progress.mod2bAnswers, (isDone, answers) => {
      progress.mod2bDone = isDone;
      progress.mod2bAnswers = answers;
      saveProgress(progress);
      renderProgressUI();
    });

    window.CardanoHub.Mod3A.init(progress.mod3aActions, (isDone, actions) => {
      progress.mod3aDone = isDone;
      progress.mod3aActions = actions;
      saveProgress(progress);
      renderProgressUI();
    });

    window.CardanoHub.Mod3B.init(progress.mod3bState, (isDone, st) => {
      progress.mod3bDone = isDone;
      progress.mod3bState = st;
      saveProgress(progress);
      renderProgressUI();
    });

    window.CardanoHub.Mod4A.init(progress.mod4aDone, (isDone) => {
      progress.mod4aDone = isDone;
      saveProgress(progress);
      renderProgressUI();
    });

    document.getElementById('btn-reset-progress').addEventListener('click', () => {
      Object.assign(progress, defaultProgress());
      saveProgress(progress);
      window.CardanoHub.Mod1A.resetProgress();
      window.CardanoHub.Mod1B.resetProgress();
      window.CardanoHub.Mod2A.resetProgress();
      window.CardanoHub.Mod2B.resetProgress();
      window.CardanoHub.Mod3A.resetProgress();
      window.CardanoHub.Mod3B.resetProgress();
      window.CardanoHub.Mod4A.resetProgress();
      renderProgressUI();
    });

    renderProgressUI();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
