window.CardanoHub = window.CardanoHub || {};

/**
 * Visor de bloques consecutivos del módulo 4A. Lee la captura incluida o una Devnet en vivo, nunca ambas a la vez.
 *
 * @typedef {{ number: number, slot: number, epoch: number, hash: string, previous_block: string, block_body_hash?: string, tx_count: number, size: number }} Block
 * @typedef {{ tx_hash: string, output_index: number, address: string, amount: { unit: string, quantity: string }[] }} TxIo
 * @typedef {{ hash: string, block_height: number, fees: string | number, inputs: TxIo[], outputs: TxIo[] }} Tx
 * @typedef {{ kind: 'capture' } | { kind: 'live', baseUrl: string }} Source
 * @typedef {{
 *   fetchJson: (url: string) => Promise<Block | Tx | { tx_hash: string }[]>,
 *   escapeHtml: (value: unknown) => string,
 *   shortHash: (hash: string) => string,
 *   lovelaceToAda: (lovelace: string | number) => string,
 *   names: Record<string, string>
 * }} Helpers
 */
window.CardanoHub.BlockViewer = (function () {
  const WINDOW = 5;
  const MAX_TXS = 10;

  /** @type {Helpers} */
  let h;
  /** @type {Source | null} */
  let source = null;
  /** @type {Block[]} */
  let blocks = [];
  let selected = null;
  /** @type {{ hash: string, block: number } | null} última transacción buscada por ID; se muestra primera en su bloque */
  let wanted = null;
  let windowSeq = 0; // descarta listas de bloques pedidas antes de la última acción
  let txSeq = 0; // descarta transacciones de un bloque que ya no está elegido

  const el = (id) => document.getElementById(`m4a-blocks-${id}`);

  /** @param {string} text @param {'' | 'ok' | 'warn'} [tone] @returns {void} */
  function setStatus(text, tone = '') {
    const box = el('status');
    box.className = `alert-box ${tone}`.trim();
    box.textContent = text;
  }

  /** @param {Block} b @returns {string} */
  function txCountText(b) {
    return b.tx_count === 0 ? 'Sin transacciones' : b.tx_count === 1 ? '1 transacción' : `${b.tx_count} transacciones`;
  }

  /** @returns {void} */
  function renderList() {
    el('list').innerHTML = blocks
      .map(
        (b) => `
        <li>
          <button type="button" class="block-btn" data-block="${h.escapeHtml(b.number)}" aria-pressed="${b.number === selected}">
            <strong>#${h.escapeHtml(b.number)}</strong>
            <span>${h.escapeHtml(txCountText(b))}</span>
            <span>Hash <code>${h.escapeHtml(h.shortHash(b.hash))}</code></span>
            <span>Anterior <code>${h.escapeHtml(h.shortHash(b.previous_block))}</code></span>
          </button>
        </li>`
      )
      .join('');
    el('list')
      .querySelectorAll('button')
      .forEach((btn) => btn.addEventListener('click', () => selectBlock(Number(btn.dataset.block))));
  }

  /** @param {Block} b @returns {string} */
  function linksHtml(b) {
    const parent = blocks.find((x) => x.number === b.number - 1);
    const child = blocks.find((x) => x.number === b.number + 1);
    const line = (ok, yes, no) => `<li class="${ok ? 'link-ok' : 'link-bad'}">${ok ? `✓ ${yes}` : `✗ ${no}`}</li>`;
    const parentLine = parent
      ? line(
          parent.hash === b.previous_block,
          `Su campo anterior es igual al hash del #${parent.number}.`,
          `Su campo anterior no coincide con el hash del #${parent.number}.`
        )
      : `<li>El #${b.number - 1} no está en esta vista.</li>`;
    const childLine = child
      ? line(
          child.previous_block === b.hash,
          `El #${child.number} guarda este hash en su campo anterior.`,
          `El campo anterior del #${child.number} no coincide con este hash.`
        )
      : `<li>El #${b.number + 1} no está en esta vista.</li>`;
    return `<ul class="block-links">${parentLine}${childLine}</ul>`;
  }

  /** @param {Block} b @returns {void} */
  function renderHeader(b) {
    const e = h.escapeHtml;
    el('header').innerHTML = `
      <h4>Cabecera del #${e(b.number)}</h4>
      <dl>
        <div><dt>Hash de este bloque</dt><dd><code>${e(b.hash)}</code></dd></div>
        <div><dt>Anterior (<code>previous_block</code>)</dt><dd><code>${e(b.previous_block || '—')}</code></dd></div>
        <div><dt>Slot / epoch</dt><dd>${e(b.slot)} / ${e(b.epoch)}</dd></div>
        <div><dt>Hash del cuerpo</dt><dd><code>${e(b.block_body_hash || '—')}</code></dd></div>
      </dl>
      ${linksHtml(b)}`;
  }

  /** @param {TxIo} io @returns {string} */
  function ioHtml(io) {
    const amounts = Array.isArray(io.amount) ? io.amount : [];
    const lovelace = amounts.find((a) => a.unit === 'lovelace');
    const assets = amounts.length - (lovelace ? 1 : 0);
    return `
      <li>
        <strong>${h.escapeHtml(h.names[io.address] || h.shortHash(io.address))}</strong>
        <span>${h.lovelaceToAda(lovelace ? lovelace.quantity : '0')}${assets ? ` + ${assets} activo${assets === 1 ? '' : 's'}` : ''}</span>
        <code>${h.escapeHtml(h.shortHash(io.tx_hash))}#${h.escapeHtml(io.output_index)}</code>
      </li>`;
  }

  /** @param {Block} b @param {Tx[] | null} txs @param {string} [message] @returns {void} */
  function renderBody(b, txs, message = '') {
    const content = message
      ? `<p>${h.escapeHtml(message)}</p>`
      : txs.length === 0
        ? '<p>El cuerpo está vacío: el bloque no lleva transacciones, pero igual alarga la cadena.</p>'
        : txs
            .map(
              (tx) => `
              <article class="block-tx">
                <p><strong>ID de la transacción</strong> <code>${h.escapeHtml(tx.hash)}</code></p>
                <h5>Entradas que consume</h5>
                <ul role="list">${(tx.inputs || []).map(ioHtml).join('')}</ul>
                <h5>Salidas que crea</h5>
                <ul role="list">${(tx.outputs || []).map(ioHtml).join('')}</ul>
                <p><strong>Comisión</strong> ${h.lovelaceToAda(tx.fees || 0)}</p>
              </article>`
            )
            .join('') + (b.tx_count > txs.length ? `<p>Se muestran ${txs.length} de ${h.escapeHtml(b.tx_count)} transacciones.</p>` : '');
    el('body').innerHTML = `<h4>Cuerpo del #${h.escapeHtml(b.number)}</h4>${content}`;
  }

  /** @param {Block} b @returns {Promise<Tx[]>} */
  async function loadTxs(b) {
    if (source.kind === 'capture') {
      return window.CardanoHub.DEVNET_CAPTURE.txs.filter((tx) => tx.block_height === b.number);
    }
    const { baseUrl } = source;
    // Por hash y no por número: si la red cambió de cadena, la misma altura puede ser otro bloque
    const list = await h.fetchJson(`${baseUrl}/blocks/${encodeURIComponent(b.hash)}/txs`);
    if (list.length === 0) throw new Error('el bloque ya no está en la cadena; volvé a conectar');

    const ids = list.map((t) => t.tx_hash);
    if (wanted && ids.includes(wanted.hash)) {
      ids.splice(ids.indexOf(wanted.hash), 1);
      ids.unshift(wanted.hash);
    }
    return Promise.all(ids.slice(0, MAX_TXS).map((id) => h.fetchJson(`${baseUrl}/txs/${encodeURIComponent(id)}`)));
  }

  /** @param {number} number @param {Tx[]} txs @returns {void} */
  function warnIfWantedIsMissing(number, txs) {
    if (wanted && wanted.block === number && !txs.some((tx) => tx.hash === wanted.hash)) {
      setStatus(`La transacción buscada ya no está en el bloque #${number}: la cadena cambió. Volvé a buscarla.`, 'warn');
    }
  }

  /** @param {number} number @returns {Promise<void>} */
  async function selectBlock(number) {
    const block = blocks.find((b) => b.number === number);
    if (!block) return;
    const seq = ++txSeq;
    selected = number;
    el('list')
      .querySelectorAll('button')
      .forEach((btn) => btn.setAttribute('aria-pressed', String(Number(btn.dataset.block) === number)));
    el('detail').hidden = false;
    renderHeader(block);

    if (block.tx_count === 0) {
      renderBody(block, []);
      warnIfWantedIsMissing(number, []);
      return;
    }
    renderBody(block, null, 'Buscando las transacciones...');
    try {
      const txs = await loadTxs(block);
      if (seq !== txSeq) return;
      renderBody(block, txs);
      warnIfWantedIsMissing(number, txs);
    } catch (err) {
      if (seq === txSeq) renderBody(block, null, `No se pudieron leer las transacciones (${err.message}).`);
    }
  }

  /** @param {Block[]} list @param {number} number @returns {void} */
  function show(list, number) {
    blocks = list;
    selected = number;
    renderList();
    selectBlock(number);
  }

  /** @returns {void} */
  function clear() {
    windowSeq += 1;
    txSeq += 1;
    source = null;
    blocks = [];
    selected = null;
    wanted = null;
    el('list').innerHTML = '';
    el('detail').hidden = true;
    el('tools').hidden = true;
    setStatus('Cargá la captura o conectá tu Devnet para ver bloques consecutivos.');
  }

  /** @returns {void} */
  function showCapture() {
    clear();
    source = { kind: 'capture' };
    el('tools').hidden = false;
    const list = window.CardanoHub.DEVNET_CAPTURE.blocks;
    show(list, list[0].number);
    setStatus(`Captura real de una Devnet: bloques #${list[0].number} a #${list[list.length - 1].number}. Uno de ellos contiene un pago de Alice a Bob: encontralo.`, 'ok');
  }

  /**
   * Trae una ventana de bloques en vivo. El bloque elegido tiene que existir; los vecinos que falten se omiten.
   * @param {number} from @param {number} to @param {number} number
   * @param {string | null} [txHash] transacción buscada que debe verse en el bloque elegido
   * @returns {Promise<void>}
   */
  async function loadLive(from, to, number, txHash = null) {
    const seq = ++windowSeq;
    const { baseUrl } = source;
    setStatus('Consultando bloques...');
    try {
      const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((n) => n >= 0);
      const list = await Promise.all(
        numbers.map((n) =>
          h.fetchJson(`${baseUrl}/blocks/${n}`).catch((err) => {
            if (n === number) throw err;
            return null;
          })
        )
      );
      if (seq !== windowSeq) return;
      const loaded = list.filter(Boolean);
      wanted = txHash ? { hash: txHash, block: number } : null;
      setStatus(`Bloques #${loaded[0].number} a #${loaded[loaded.length - 1].number} de tu Devnet.`, 'ok');
      show(loaded, number); // después del estado general, para que un aviso sobre la búsqueda no se pise
    } catch (err) {
      if (seq === windowSeq) setStatus(`No se pudo leer el bloque #${number} (${err.message}).`, 'warn');
    }
  }

  /**
   * Con auto-refresh la vista no se mueve: solo se recarga al conectar, al cambiar de red o si se pide.
   * @param {string} baseUrl @param {number} latest @param {boolean} force @returns {void}
   */
  function showLive(baseUrl, latest, force) {
    const same = source && source.kind === 'live' && source.baseUrl === baseUrl;
    if (same && !force) return;
    if (!same) clear();
    source = { kind: 'live', baseUrl };
    el('tools').hidden = false;
    loadLive(latest - WINDOW + 1, latest, latest);
  }

  /** @returns {Promise<void>} */
  async function search() {
    const query = el('query').value.trim().toLowerCase();
    const isHash = /^[0-9a-f]{64}$/.test(query);
    if (!source) return;
    if (!isHash && !/^\d{1,12}$/.test(query)) {
      setStatus('Escribí un número de bloque o el ID completo de una transacción (64 caracteres hexadecimales).', 'warn');
      return;
    }

    if (source.kind === 'capture') {
      const { txs } = window.CardanoHub.DEVNET_CAPTURE;
      const tx = txs.find((t) => t.hash === query);
      const number = isHash ? tx && tx.block_height : Number(query);
      if (!blocks.some((b) => b.number === number)) {
        setStatus('La captura no contiene ese bloque o transacción.', 'warn');
        return;
      }
      selectBlock(number);
      setStatus(isHash ? `La transacción está en el bloque #${number}.` : `Bloque #${number} de la captura.`, 'ok');
      return;
    }

    let number = Number(query);
    if (isHash) {
      const seq = ++windowSeq;
      setStatus('Buscando la transacción...');
      try {
        const tx = await h.fetchJson(`${source.baseUrl}/txs/${query}`);
        if (seq !== windowSeq) return;
        number = tx.block_height;
      } catch (err) {
        if (seq === windowSeq) setStatus(`No se encontró la transacción (${err.message}).`, 'warn');
        return;
      }
    }
    loadLive(number - 2, number + 2, number, isHash ? query : null);
  }

  /** @param {Helpers} helpers @returns {void} */
  function init(helpers) {
    h = helpers;
    el('search').addEventListener('submit', (e) => {
      e.preventDefault();
      search();
    });
    clear();
  }

  return { init, showCapture, showLive, clear };
})();
