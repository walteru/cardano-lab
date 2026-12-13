window.CardanoHub = window.CardanoHub || {};

/**
 * Diagrama de entradas y salidas de una transacción, compartido por los módulos 1A, 1B y 2A.
 * Todos los textos que recibe son constantes o números del propio hub, nunca datos externos.
 *
 * @typedef {{ id: string, owner: string, ada: number, state: string, kind?: 'change', extra?: string }} TxFlowItem
 * @typedef {{
 *   title: string,
 *   status: 'pending' | 'accepted' | 'rejected',
 *   statusLabel: string,
 *   inputs: TxFlowItem[],
 *   outputs: TxFlowItem[],
 *   fee: number,
 *   feeLabel?: string,
 *   balanced?: boolean,
 *   digits?: number,
 *   note?: string
 * }} TxFlowModel
 */
window.CardanoHub.TxFlow = (function () {
  const STATUS_BADGE = { pending: 'badge', accepted: 'badge badge-ok', rejected: 'badge badge-err' };

  /** @param {number} ada @param {number} digits @returns {string} */
  function fmt(ada, digits) {
    return `${ada.toFixed(digits)} ₳`;
  }

  /** @param {TxFlowItem[]} items @returns {number} */
  function sum(items) {
    return items.reduce((total, item) => total + item.ada, 0);
  }

  /** @param {TxFlowItem} item @param {number} digits @returns {string} */
  function itemHtml(item, digits) {
    return `
      <li class="txf-item ${item.kind === 'change' ? 'txf-change' : ''}">
        <code>${item.id}</code>
        <strong>${item.owner}</strong>
        <span class="txf-amount">${fmt(item.ada, digits)}</span>
        ${item.extra ? `<span>${item.extra}</span>` : ''}
        <span class="txf-state">${item.state}</span>
      </li>`;
  }

  /** @param {TxFlowModel} tx @param {number} digits @returns {string} */
  function splitBarHtml(tx, digits) {
    const parts = tx.outputs.map((o) => ({ label: o.owner, ada: o.ada, cls: o.kind === 'change' ? 'change' : 'pay' }));
    parts.push({ label: 'Comisión', ada: tx.fee, cls: 'fee' });
    return `
      <div class="txf-bar" aria-hidden="true">
        ${parts
          .map((p) => `<span class="txf-bar-${p.cls}" style="flex-grow: ${p.ada}" title="${p.label}: ${fmt(p.ada, digits)}"></span>`)
          .join('')}
      </div>`;
  }

  /** @param {TxFlowModel} tx @returns {string} */
  function equation(tx) {
    const digits = tx.digits ?? 2;
    const outputs = tx.outputs.map((o) => `${fmt(o.ada, digits)} (${o.owner})`);
    return `${fmt(sum(tx.inputs), digits)} = ${[...outputs, `${fmt(tx.fee, digits)} (comisión)`].join(' + ')}`;
  }

  /** @param {TxFlowModel} tx @returns {string} */
  function txHtml(tx) {
    const digits = tx.digits ?? 2;
    const balanced = tx.balanced !== false;
    return `
      <article class="txf txf-${tx.status}">
        <div class="txf-head">
          <h4>${tx.title}</h4>
          <span class="${STATUS_BADGE[tx.status]}">${tx.statusLabel}</span>
        </div>
        <div class="txf-cols">
          <section>
            <h5>Entradas</h5>
            <ul role="list">${tx.inputs.map((i) => itemHtml(i, digits)).join('') || '<li class="txf-item">Ninguna elegida</li>'}</ul>
          </section>
          <section class="txf-out">
            <h5>Salidas</h5>
            <ul role="list">${tx.outputs.map((o) => itemHtml(o, digits)).join('')}</ul>
          </section>
          <section class="txf-fee">
            <h5>${tx.feeLabel || 'Comisión'}</h5>
            <p><span class="txf-amount">${fmt(tx.fee, digits)}</span> Es parte del balance, pero no crea un UTXO para nadie.</p>
          </section>
        </div>
        ${balanced ? splitBarHtml(tx, digits) : ''}
        ${balanced ? `<p class="txf-equation"><strong>Reparto:</strong> ${equation(tx)}</p>` : ''}
        ${tx.note ? `<p class="txf-note">${tx.note}</p>` : ''}
      </article>`;
  }

  /** @param {HTMLElement} container @param {TxFlowModel[]} txs @returns {void} */
  function render(container, txs) {
    container.innerHTML = txs.map(txHtml).join('');
  }

  return { render };
})();
