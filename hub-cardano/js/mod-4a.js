window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod4A = (function () {
  // Direcciones públicas de desarrollo predeterminadas de Yaci DevKit
  const PRESETS = {
    alice: 'addr_test1qryvgass5dsrf2kxl3vgfz76uhp83kv5lagzcp29tcana68ca5aqa6swlq6llfamln09tal7n5kvt4275ckwedpt4v7q48uhex',
    bob: 'addr_test1qpqy3lufef8c3en9nrnzp2svwy5vy9zangvp46dy4qw23clgfxhn3pqv243d6wptud7fuaj5tjqer7wc7m036gx0emsqaqa8te',
    charlie: 'addr_test1qr9xuxclxgx4gw3y4h4tcz4yvfmrt3e5nd3elphhf00a67xnrv5vjcv6tzehj2nnjj4cth4ndzyuf4asvvkgzeac2hfqk0za93'
  };

  // Snapshot para usar con Docker apagado. Los bloques salen de captura-devnet.js; los UTXOs de Alice y Bob y
  // los parámetros de fee, de BITACORA_LAB.md. El UTXO de Charlie (con token y datum) es ilustrativo.
  const DEMO_DATA = {
    protocolParams: {
      min_fee_a: 44, // lovelace por byte (txFeePerByte)
      min_fee_b: 155381 // lovelace fijos (txFeeFixed)
    },
    utxosByAddress: {
      [PRESETS.alice]: [
        {
          tx_hash: 'd7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19',
          output_index: 1,
          amount: [{ unit: 'lovelace', quantity: '9899827283' }],
          inline_datum: null,
          data_hash: null,
          reference_script_hash: null
        }
      ],
      [PRESETS.bob]: [
        {
          tx_hash: 'd7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19',
          output_index: 0,
          amount: [{ unit: 'lovelace', quantity: '100000000' }],
          inline_datum: null,
          data_hash: null,
          reference_script_hash: null
        },
        {
          tx_hash: 'dc0d0d0a13e683e443c575147ec12136e5ac6a4f994cd4189d4d25bed541c44d',
          output_index: 0,
          amount: [{ unit: 'lovelace', quantity: '10000000000' }],
          inline_datum: null,
          data_hash: null,
          reference_script_hash: null
        }
      ],
      [PRESETS.charlie]: [
        {
          tx_hash: '9c11a8f0b32d45e6712098ab34cd56ef0123456789abcdef0123456789abcdef',
          output_index: 0,
          amount: [
            { unit: 'lovelace', quantity: '10000000000' },
            { unit: '9a4f7c10e8b2d35a61c7f0948be21d6f53a09c7e14b8d2f6a3057c9e43617264616e6f506173733031', quantity: '1' }
          ],
          inline_datum: 'd8799f4464656d6fff',
          data_hash: null,
          reference_script_hash: null
        }
      ]
    }
  };

  const PAGE_SIZE = 100; // máximo que acepta Yaci Store (por defecto devuelve solo 10)
  const MAX_PAGES = 50;

  let mode = 'idle'; // 'idle' | 'loading' | 'live' | 'demo' | 'error'
  let requestSeq = 0; // identifica la última acción del usuario; las respuestas anteriores se descartan
  let refreshTimer = null;
  let completed = false;
  let onProgressChange = null;

  /**
   * Convierte una cantidad exacta en lovelace (string o BigInt) a formato ADA legible sin pérdida de precisión float.
   */
  function lovelaceToAda(lovelaceVal) {
    const bi = BigInt(lovelaceVal || '0');
    const sign = bi < 0n ? '-' : '';
    const abs = bi < 0n ? -bi : bi;
    const whole = abs / 1_000_000n;
    const frac = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
    const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return frac ? `${sign}${wholeStr},${frac} ₳` : `${sign}${wholeStr} ₳`;
  }

  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  function shortHash(h) {
    if (!h || h.length < 18) return h || '—';
    return `${h.slice(0, 10)}...${h.slice(-6)}`;
  }

  function setConnectionUI(nextMode, label, msgHtml, msgClass) {
    mode = nextMode;
    const dot = document.getElementById('m4a-conn-dot');
    dot.className =
      nextMode === 'live'
        ? 'status-dot dot-online'
        : nextMode === 'demo'
          ? 'status-dot dot-demo'
          : 'status-dot dot-offline';

    document.getElementById('m4a-conn-label').textContent = label;
    const box = document.getElementById('m4a-status-msg');
    box.className = `alert-box ${msgClass || ''}`.trim();
    box.innerHTML = msgHtml;
  }

  function markCompleted() {
    if (!completed) {
      completed = true;
      if (typeof onProgressChange === 'function') {
        onProgressChange(true);
      }
    }
  }

  function renderLedgerHeader(block, params) {
    document.getElementById('m4a-block-height').textContent =
      block && block.height !== undefined ? `#${block.height}` : '—';
    document.getElementById('m4a-block-hash').textContent = `Hash: ${shortHash(block && block.hash)}`;
    document.getElementById('m4a-slot-epoch').textContent =
      block && block.slot !== undefined ? `${block.slot} / Ep ${block.epoch ?? '—'}` : '—';

    if (params && params.min_fee_a !== undefined) {
      document.getElementById('m4a-fee-params').textContent = `${params.min_fee_a} / ${params.min_fee_b}`;
    } else {
      document.getElementById('m4a-fee-params').textContent = '—';
    }
  }

  function renderUtxos(utxos, address) {
    const board = document.getElementById('m4a-utxo-board');
    const list = Array.isArray(utxos) ? utxos : [];

    let totalLovelace = 0n;
    list.forEach((u) => {
      const amounts = Array.isArray(u.amount) ? u.amount : [];
      const lov = amounts.find((a) => a.unit === 'lovelace');
      if (lov) totalLovelace += BigInt(lov.quantity || '0');
    });

    document.getElementById('m4a-total-ada').textContent = lovelaceToAda(totalLovelace);
    document.getElementById('m4a-utxo-summary').textContent = `${list.length} UTXO${list.length === 1 ? '' : 's'} activos`;
    document.getElementById('m4a-endpoint-pill').textContent = `GET /addresses/${shortHash(address)}/utxos`;
    document.getElementById('m4a-raw-json').textContent = JSON.stringify(list, null, 2);

    if (list.length === 0) {
      board.innerHTML = `<div class="helper-text" style="grid-column: 1 / -1;">No se encontraron UTXOs activos en esta dirección.</div>`;
      return;
    }

    board.innerHTML = list
      .map((u) => {
        const amounts = Array.isArray(u.amount) ? u.amount : [];
        const lov = amounts.find((a) => a.unit === 'lovelace');
        const otherAssets = amounts.filter((a) => a.unit !== 'lovelace');
        const adaText = lovelaceToAda(lov ? lov.quantity : '0');

        const assetsHtml = otherAssets.length
          ? `<div class="utxo-assets-list">${otherAssets
              .map((a) => `<span class="asset-pill">${escapeHtml(a.quantity)} × ${escapeHtml(shortHash(a.unit))}</span>`)
              .join('')}</div>`
          : '';

        const datumHtml = u.inline_datum
          ? `<div class="utxo-assets-list"><span class="utxo-datum-pill">Inline Datum: ${escapeHtml(shortHash(u.inline_datum))}</span></div>`
          : u.data_hash
            ? `<div class="utxo-assets-list"><span class="utxo-datum-pill">Datum Hash: ${escapeHtml(shortHash(u.data_hash))}</span></div>`
            : '';

        return `
          <div class="utxo-card">
            <div class="utxo-top">
              <span>${escapeHtml(shortHash(u.tx_hash))}#${escapeHtml(u.output_index)}</span>
            </div>
            <div class="utxo-amount">${adaText}</div>
            ${assetsHtml}
            ${datumHtml}
            <span class="utxo-state">${mode === 'demo' ? 'Snapshot Demo' : 'UTXO Real'}</span>
          </div>
        `;
      })
      .join('');
  }

  function clearLedgerData() {
    renderLedgerHeader(null, null);
    document.getElementById('m4a-total-ada').textContent = '—';
    document.getElementById('m4a-utxo-summary').textContent = 'Sin datos';
    document.getElementById('m4a-utxo-board').innerHTML = '';
    document.getElementById('m4a-endpoint-pill').textContent = 'GET /addresses/.../utxos';
    document.getElementById('m4a-raw-json').textContent = '{ "status": "Sin datos" }';
  }

  async function fetchJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} en ${url}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchAllUtxos(baseUrl, address) {
    const all = [];
    // La página MAX_PAGES + 1 solo comprueba si quedan UTXOs por encima del límite
    for (let page = 1; page <= MAX_PAGES + 1; page += 1) {
      const batch = await fetchJson(
        `${baseUrl}/addresses/${encodeURIComponent(address)}/utxos?count=${PAGE_SIZE}&page=${page}`
      );
      if (!Array.isArray(batch)) throw new Error('respuesta de UTXOs inesperada');
      if (page > MAX_PAGES && batch.length > 0) break;
      all.push(...batch);
      if (batch.length < PAGE_SIZE) return all;
    }
    throw new Error(`la dirección supera los ${PAGE_SIZE * MAX_PAGES} UTXOs que admite este visor`);
  }

  /** @param {boolean} [reloadBlocks] vuelve a traer los últimos bloques @returns {Promise<void>} */
  async function refreshLive(reloadBlocks = false) {
    const seq = ++requestSeq;
    const baseUrl = document.getElementById('m4a-base-url').value.trim().replace(/\/+$/, '');
    const address = document.getElementById('m4a-address-input').value.trim() || PRESETS.alice;

    setConnectionUI('loading', 'Consultando...', `Consultando Yaci Store REST en <code>${escapeHtml(baseUrl)}</code>...`, '');

    try {
      const [latestBlock, utxos] = await Promise.all([
        fetchJson(`${baseUrl}/blocks/latest`),
        fetchAllUtxos(baseUrl, address)
      ]);

      let params = null;
      try {
        params = await fetchJson(`${baseUrl}/epochs/latest/parameters`);
      } catch {
        // Opcional si la versión de Yaci Store no expone parameters
      }

      if (seq !== requestSeq) return;

      setConnectionUI(
        'live',
        'Conectado en vivo',
        `<strong>Conexión exitosa con Yaci Store.</strong> Mostrando el estado real de tu Devnet local (solo lectura).`,
        'ok'
      );
      renderLedgerHeader(latestBlock, params);
      renderUtxos(utxos, address);
      window.CardanoHub.BlockViewer.showLive(baseUrl, latestBlock.height ?? latestBlock.number, reloadBlocks);
      markCompleted();
    } catch (err) {
      if (seq !== requestSeq) return;
      stopAutoRefresh();
      clearLedgerData();
      window.CardanoHub.BlockViewer.clear();
      const isFileProto = window.location.protocol === 'file:';
      const corsTip = isFileProto
        ? '<br><small>Nota: abriste el hub por <code>file://</code>; si la Devnet está encendida pero el navegador bloquea CORS, servilo con <code>python3 -m http.server 8000 --directory hub-cardano</code>.</small>'
        : '';
      setConnectionUI(
        'error',
        'Devnet no disponible',
        `No se pudo consultar <code>${escapeHtml(baseUrl)}</code> (${escapeHtml(err.message)}). Si Docker/Yaci DevKit está apagado, podés usar <strong>Cargar Snapshot Demo</strong> para probar el visor.${corsTip}`,
        'warn'
      );
    }
  }

  function loadDemoSnapshot() {
    const wasDemo = mode === 'demo';
    requestSeq += 1; // descarta cualquier consulta en vivo pendiente
    stopAutoRefresh();
    const address = document.getElementById('m4a-address-input').value.trim() || PRESETS.alice;
    const utxos = DEMO_DATA.utxosByAddress[address] || [];

    setConnectionUI(
      'demo',
      'Modo Snapshot Demo',
      '<strong>Modo Snapshot Demo activo:</strong> los bloques son una captura real de una Devnet; los UTXOs de Alice y Bob y los parámetros de fee son los registrados en la bitácora del laboratorio (<code>BITACORA_LAB.md</code>). El UTXO de Charlie es ilustrativo. Probá cambiar entre Alice, Bob y Charlie.',
      'warn'
    );
    const { blocks } = window.CardanoHub.DEVNET_CAPTURE;
    const last = blocks[blocks.length - 1];
    renderLedgerHeader({ ...last, height: last.number }, DEMO_DATA.protocolParams);
    renderUtxos(utxos, address);
    if (!wasDemo) window.CardanoHub.BlockViewer.showCapture();
    markCompleted();
  }

  function stopAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    const cb = document.getElementById('m4a-auto-refresh');
    if (cb) cb.checked = false;
  }

  function init(savedCompleted, progressCallback) {
    onProgressChange = progressCallback;
    completed = Boolean(savedCompleted);

    window.CardanoHub.BlockViewer.init({
      fetchJson,
      escapeHtml,
      shortHash,
      lovelaceToAda,
      names: { [PRESETS.alice]: 'Alice', [PRESETS.bob]: 'Bob', [PRESETS.charlie]: 'Charlie' }
    });

    const addrInput = document.getElementById('m4a-address-input');
    addrInput.value = PRESETS.alice;

    document.querySelectorAll('#m4a-presets button[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        addrInput.value = PRESETS[key];
        if (mode === 'demo') {
          loadDemoSnapshot();
        } else if (mode === 'live' || mode === 'loading') {
          refreshLive();
        }
      });
    });

    document.getElementById('m4a-btn-connect').addEventListener('click', () => refreshLive(true));
    document.getElementById('m4a-btn-query-addr').addEventListener('click', () => {
      if (mode === 'demo') {
        loadDemoSnapshot();
      } else {
        refreshLive();
      }
    });
    document.getElementById('m4a-btn-demo').addEventListener('click', loadDemoSnapshot);

    document.getElementById('m4a-auto-refresh').addEventListener('change', (e) => {
      if (e.target.checked) {
        refreshLive();
        refreshTimer = setInterval(() => {
          if (mode !== 'loading') refreshLive(); // no pisar una consulta que sigue en curso
        }, 5000);
      } else {
        stopAutoRefresh();
      }
    });
  }

  function resetProgress() {
    completed = false;
  }

  return { init, resetProgress, lovelaceToAda };
})();
