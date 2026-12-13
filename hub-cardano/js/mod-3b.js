window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod3B = (function () {
  const EPOCH_INFO = [
    {
      msg: '<strong>Epoch N (Delegación):</strong> Alice registró su stake key y delegó a <code>POOL-A</code>. Sus ₳ <strong>nunca salen de su wallet ni se bloquean</strong>. Probá gastar 200 ₳ si querés comprobarlo.'
    },
    {
      msg: '<strong>Epoch N+1 (Snapshot):</strong> Al cambiar de epoch, Ouroboros tomó una foto del saldo actual de Alice. Ese valor será el <em>Active Stake</em> en el próximo epoch.'
    },
    {
      msg: '<strong>Epoch N+2 (Active Stake):</strong> <code>POOL-A</code> usa el stake del snapshot para ser elegido líder de slots y producir bloques. Tus fondos siguen 100% libres y sin riesgo de slashing.'
    },
    {
      msg: '<strong>Epoch N+3 (Cálculo de rewards):</strong> El protocolo calcula las recompensas por el stake activo en N+2 y las acredita automáticamente en la cuenta de rewards de Alice al comenzar <strong>N+4</strong>.'
    }
  ];

  const USE_CASES = [
    {
      id: 'escrow',
      title: 'Escrow y Vesting',
      short: 'Pagos condicionados por tiempo o árbitro',
      problem: 'Bloquear fondos hasta que se cumpla una entrega, una fecha (vesting de equipo) o la aprobación de un árbitro imparcial.',
      primitives: ['Inline Datum (estado)', 'Redeemer (acciones)', 'tx.validity_range', 'tx.extra_signatories'],
      whyEutxo: 'Cada acuerdo vive en su propio UTXO independiente: miles de escrows se ejecutan en paralelo sin contención ni estado global compartido.'
    },
    {
      id: 'oracle',
      title: 'Oráculos con Reference Inputs',
      short: 'Lectura paralela sin consumir el UTXO',
      problem: 'Múltiples dApps necesitan leer un dato externo (ej. precio ADA/USD) en el mismo bloque sin pelear por el mismo UTXO.',
      primitives: ['Reference Inputs (CIP-31)', 'Inline Datum (CIP-32)', 'Minting Policy (NFT autenticador)'],
      whyEutxo: 'Con Reference Inputs, 100 transacciones pueden LEER el mismo UTXO del oráculo en el mismo bloque sin gastarlo ni generar contención.'
    },
    {
      id: 'nft',
      title: 'NFTs y Certificados Verificables',
      short: 'Títulos, entradas o activos reales',
      problem: 'Emitir activos digitales únicos (o mutables controlados) que se transfieran barato y sin depender de contratos externos.',
      primitives: ['Native Assets', 'One-Shot Minting Policy', 'CIP-25 / CIP-68 (Datum metadata)'],
      whyEutxo: 'La autenticidad se verifica por PolicyID nativo del ledger y transferir un certificado nunca ejecuta código Plutus.'
    },
    {
      id: 'dex',
      title: 'DEX / Pools de Liquidez (AMM)',
      short: 'Intercambio descentralizado de tokens',
      problem: 'Muchos usuarios quieren hacer swaps contra el mismo pool de liquidez al mismo tiempo.',
      primitives: ['Order UTXOs', 'Off-Chain Batchers', 'Multi-Asset Value', 'Validador de Pool'],
      whyEutxo: 'Para evitar contención directa sobre el pool, los usuarios crean Order UTXOs independientes y un batcher agrupa múltiples órdenes en una sola tx verificada on-chain.'
    },
    {
      id: 'auction',
      title: 'Subastas Descentralizadas',
      short: 'Máquina de estados con ofertas',
      problem: 'Permitir pujas crecientes hasta una fecha límite, devolviendo automáticamente los fondos al postor anterior.',
      primitives: ['State Machine UTXO', 'Thread NFT (identidad)', 'Inline Datum (mejor oferta)', 'validity_range'],
      whyEutxo: 'El validador exige que al consumir el UTXO de la subasta se cree uno nuevo con el nuevo postor y un output que reembolse al postor anterior en la misma transacción atómica.'
    },
    {
      id: 'governance',
      title: 'Gobernanza On-Chain (Voltaire)',
      short: 'Votación, DReps y Tesorería',
      problem: 'Evolucionar parámetros del protocolo y financiar proyectos de la tesorería sin depender de una entidad central.',
      primitives: ['CIP-1694', 'Delegación a DReps', 'Acciones de Gobernanza', 'Tesorería nativa'],
      whyEutxo: 'El poder de voto se delega igual que el staking (líquido y sin bloquear ADA), integrando gobernanza directamente en las reglas del ledger.'
    }
  ];

  /**
   * Siete slots de ejemplo. En la red principal solo una parte de los slots tiene algún pool apto;
   * acá están comprimidos para ver todos los casos juntos.
   * @type {{ slot: number, eligible: string[], blocks: string[], result: string, tone: 'empty' | 'missed' | 'chain' | 'fork', detail: string }[]}
   */
  const SLOTS = [
    {
      slot: 201,
      eligible: ['POOL-B'],
      blocks: ['#501, de POOL-B'],
      result: 'En la cadena',
      tone: 'chain',
      detail: 'Hubo un único pool apto, produjo su bloque y los nodos lo adoptaron.'
    },
    {
      slot: 202,
      eligible: [],
      blocks: [],
      result: 'Slot vacío',
      tone: 'empty',
      detail: 'Ningún pool resultó apto. Es normal: el tiempo avanza y la cadena espera al próximo bloque.'
    },
    {
      slot: 203,
      eligible: ['POOL-A'],
      blocks: ['#502, de POOL-A'],
      result: 'En la cadena',
      tone: 'chain',
      detail: 'POOL-A, donde delegó Alice, resultó apto. Más stake activo le da más probabilidad en cada slot, pero no le asegura un turno.'
    },
    {
      slot: 204,
      eligible: ['POOL-D'],
      blocks: [],
      result: 'Turno sin bloque',
      tone: 'missed',
      detail: 'POOL-D era apto, pero estaba desconectado. Tener el turno disponible no alcanza: hay que producir y difundir el bloque.'
    },
    {
      slot: 205,
      eligible: ['POOL-A', 'POOL-C'],
      blocks: ['#503, de POOL-A', '#503, de POOL-C'],
      result: 'Queda el de POOL-C',
      tone: 'fork',
      detail: 'Cada pool comprueba su turno por separado, así que puede haber más de uno. Los dos bloques #503 son válidos y continúan el #502, pero solo uno puede quedar. Se define cuando la cadena sigue creciendo, en el slot 207.'
    },
    {
      slot: 206,
      eligible: [],
      blocks: [],
      result: 'Slot vacío',
      tone: 'empty',
      detail: 'Todavía conviven dos ramas del mismo largo. Cada nodo sigue una de ellas.'
    },
    {
      slot: 207,
      eligible: ['POOL-B'],
      blocks: ['#504, de POOL-B'],
      result: 'En la cadena',
      tone: 'chain',
      detail: 'POOL-B seguía la rama de POOL-C y agregó el #504 encima. Esa rama es más larga y los nodos la adoptan: el #503 de POOL-A fue un bloque válido que quedó fuera de la cadena elegida.'
    }
  ];

  let selectedSlot = SLOTS[0].slot;

  let state = {
    epochStep: 0,
    balance: 1000,
    snapshot: null,
    rewards: 0,
    activeCase: 'escrow'
  };

  let progressState = {
    stakingDone: false,
    visitedCases: new Set(['escrow'])
  };

  let onProgressChange = null;

  function notifyProgress() {
    const isComplete = progressState.stakingDone && progressState.visitedCases.size >= 3;
    if (typeof onProgressChange === 'function') {
      onProgressChange(isComplete, {
        stakingDone: progressState.stakingDone,
        visitedCases: Array.from(progressState.visitedCases)
      });
    }
  }

  function advanceEpoch() {
    if (state.epochStep >= 3) return;
    state.epochStep += 1;

    if (state.epochStep === 1) {
      state.snapshot = state.balance;
    } else if (state.epochStep === 3) {
      // ~3% anual / 73 epochs ≈ 0.041% por epoch (simulado claro con 0.45 ADA cada 1000 ADA)
      const earned = +((state.snapshot / 1000) * 0.45).toFixed(2);
      state.rewards = +(state.rewards + earned).toFixed(2);
      progressState.stakingDone = true;
      notifyProgress();
    }
    render();
  }

  function spendLiquid() {
    if (state.balance <= 200) return;
    state.balance -= 200;
    render();
  }

  function renderTimeline() {
    document.querySelectorAll('#m3b-timeline .epoch-card').forEach((card) => {
      const idx = Number(card.dataset.epoch);
      card.classList.toggle('active', idx === state.epochStep);
      card.classList.toggle('done', idx < state.epochStep);
    });

    document.getElementById('m3b-balance').textContent = `${state.balance.toLocaleString('es-AR', { minimumFractionDigits: 2 })} ₳`;
    document.getElementById('m3b-snapshot').textContent =
      state.snapshot === null ? '—' : `${state.snapshot.toLocaleString('es-AR', { minimumFractionDigits: 2 })} ₳`;
    document.getElementById('m3b-rewards').textContent = `${state.rewards.toFixed(2)} ₳`;

    const msgBox = document.getElementById('m3b-epoch-msg');
    msgBox.className = state.epochStep === 3 ? 'alert-box ok' : 'alert-box';
    msgBox.innerHTML = EPOCH_INFO[state.epochStep].msg;

    const nextBtn = document.getElementById('m3b-next-epoch');
    nextBtn.disabled = state.epochStep >= 3;
    nextBtn.textContent = state.epochStep >= 3 ? '✓ Ciclo completo (Rewards calculadas)' : 'Avanzar al siguiente Epoch →';

    document.getElementById('m3b-spend-btn').disabled = state.balance <= 200;
  }

  /** @param {string[]} items @param {string} empty @returns {string} */
  function listOr(items, empty) {
    return items.length ? items.join(' y ') : empty;
  }

  /** @returns {void} */
  function renderSlotDetail() {
    document.querySelectorAll('#m3b-slots button').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.slot) === selectedSlot));
    });
    const s = SLOTS.find((item) => item.slot === selectedSlot);
    document.getElementById('m3b-slot-detail').innerHTML = `
      <h4>Slot ${s.slot}</h4>
      <dl>
        <div><dt>1. Turno: pools aptos</dt><dd>${listOr(s.eligible, 'Ninguno')}</dd></div>
        <div><dt>2. Bloques producidos</dt><dd>${listOr(s.blocks, 'Ninguno')}</dd></div>
        <div><dt>3. Cadena elegida</dt><dd>${s.result}</dd></div>
      </dl>
      <p>${s.detail}</p>`;
  }

  /** @returns {void} */
  function initSlots() {
    const list = document.getElementById('m3b-slots');
    list.innerHTML = SLOTS.map(
      (s) => `
      <li>
        <button type="button" class="slot-btn slot-${s.tone}" data-slot="${s.slot}">
          <strong>Slot ${s.slot}</strong>
          <span>${s.eligible.length === 0 ? 'Sin pool apto' : s.eligible.length === 1 ? '1 pool apto' : `${s.eligible.length} pools aptos`}</span>
          <span>${s.blocks.length === 0 ? 'Sin bloque' : s.blocks.length === 1 ? `Bloque ${s.blocks[0].split(',')[0]}` : `${s.blocks.length} bloques ${s.blocks[0].split(',')[0]}`}</span>
          <span class="slot-result">${s.result}</span>
        </button>
      </li>`
    ).join('');
    list.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSlot = Number(btn.dataset.slot);
        renderSlotDetail();
      });
    });
    renderSlotDetail();
  }

  function renderUseCases() {
    const grid = document.getElementById('m3b-usecase-grid');
    grid.innerHTML = USE_CASES.map((uc) => {
      const active = uc.id === state.activeCase;
      const visited = progressState.visitedCases.has(uc.id);
      return `
        <button type="button" class="usecase-card ${active ? 'active' : ''} ${visited ? 'visited' : ''}" data-uc="${uc.id}">
          <strong>${visited ? '✓ ' : ''}${uc.title}</strong>
          <small>${uc.short}</small>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.usecase-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCase = btn.dataset.uc;
        progressState.visitedCases.add(state.activeCase);
        notifyProgress();
        renderUseCases();
        renderProgressBadge();
      });
    });

    const selected = USE_CASES.find((u) => u.id === state.activeCase) || USE_CASES[0];
    document.getElementById('m3b-usecase-detail').innerHTML = `
      <div class="detail-box">
        <span class="tag tag-cardano">Caso de uso</span>
        <h4>${selected.title}</h4>
        <p>${selected.problem}</p>
        <h4 style="margin-top: 10px;">Por qué encaja en eUTXO</h4>
        <p style="margin-bottom: 0;">${selected.whyEutxo}</p>
      </div>
      <div class="detail-box">
        <span class="tag tag-output">Primitivas Cardano</span>
        <h4>Bloques de construcción utilizados</h4>
        <ul>
          ${selected.primitives.map((p) => `<li><code>${p}</code></li>`).join('')}
        </ul>
      </div>
    `;
  }

  function renderProgressBadge() {
    const badge = document.getElementById('m3b-progress');
    const visitedCount = progressState.visitedCases.size;
    const done = progressState.stakingDone && visitedCount >= 3;
    badge.textContent = `Staking: ${progressState.stakingDone ? 'OK ✓' : 'pendiente'} · Patrones: ${Math.min(visitedCount, 3)} / 3`;
    badge.className = done ? 'badge badge-ok' : 'badge';
  }

  function render() {
    renderTimeline();
    renderUseCases();
    renderProgressBadge();
  }

  function resetSimulation() {
    state.epochStep = 0;
    state.balance = 1000;
    state.snapshot = null;
    state.rewards = 0;
    selectedSlot = SLOTS[0].slot;
    renderSlotDetail();
    render();
  }

  function init(savedState, progressCallback) {
    onProgressChange = progressCallback;
    if (savedState && typeof savedState === 'object') {
      progressState.stakingDone = Boolean(savedState.stakingDone);
      progressState.visitedCases = new Set(
        Array.isArray(savedState.visitedCases) && savedState.visitedCases.length
          ? savedState.visitedCases
          : ['escrow']
      );
    }

    document.getElementById('m3b-next-epoch').addEventListener('click', advanceEpoch);
    document.getElementById('m3b-spend-btn').addEventListener('click', spendLiquid);
    document.getElementById('m3b-reset').addEventListener('click', resetSimulation);

    initSlots();
    render();
  }

  function resetProgress() {
    progressState.stakingDone = false;
    progressState.visitedCases = new Set(['escrow']);
    render();
  }

  return { init, resetProgress };
})();
