window.CardanoHub = window.CardanoHub || {};

/**
 * Simulador de dos ramas de la introducción.
 * Convención: las confirmaciones de un pago son los bloques agregados después del que lo contiene.
 *
 * @typedef {'A' | 'B'} BranchId
 * @typedef {{ number: number, hash: string, prev: string, payment?: string }} SimBlock
 */
window.CardanoHub.ChainSim = (function () {
  const MAX_PER_BRANCH = 6;
  const PAYMENTS = {
    alice: 'Alice → Bob, 25 ADA',
    eva: 'Eva → Fran, 5 ADA'
  };

  /** @type {SimBlock[]} */
  const COMMON = [
    { number: 101, hash: 'e52…0a', prev: '91d…c4' },
    { number: 102, hash: '7ac…19', prev: 'e52…0a', payment: 'eva' }
  ];

  // Hashes ficticios: solo sirven para seguir los enlaces del ejemplo
  const HASHES = {
    A: ['c30…ef', '4b8…71', 'a16…5d', '0f9…b2', '63e…88', 'd47…1c'],
    B: ['58b…e3', 'f21…9a', '3c7…40', 'b95…d6', '17a…2f', '8ed…c5']
  };

  /** @returns {{ followed: BranchId, branches: Record<BranchId, SimBlock[]> }} */
  function initialState() {
    const state = { followed: 'A', branches: { A: [], B: [] } };
    addBlock(state, 'A');
    addBlock(state, 'B');
    return state;
  }

  let state = initialState();

  /** @param {typeof state} target @param {BranchId} id @returns {void} */
  function addBlock(target, id) {
    const branch = target.branches[id];
    if (branch.length >= MAX_PER_BRANCH) return;
    const parent = branch[branch.length - 1] || COMMON[COMMON.length - 1];
    const block = { number: parent.number + 1, hash: HASHES[id][branch.length], prev: parent.hash };
    if (id === 'A' && branch.length === 0) block.payment = 'alice';
    branch.push(block);
  }

  /** @param {string} payment @returns {{ block: SimBlock, confirmations: number } | null} */
  function findInFollowedChain(payment) {
    const chain = [...COMMON, ...state.branches[state.followed]];
    const index = chain.findIndex((b) => b.payment === payment);
    return index === -1 ? null : { block: chain[index], confirmations: chain.length - 1 - index };
  }

  /** @param {SimBlock} block @returns {string} */
  function blockHtml(block) {
    return `
      <li class="chain-block ${block.payment ? 'has-payment' : ''}">
        <strong>#${block.number}</strong>
        <span>Hash <code>${block.hash}</code></span>
        <span>Anterior <code>${block.prev}</code></span>
        ${block.payment ? `<span class="chain-payment">Pago: ${PAYMENTS[block.payment]}</span>` : ''}
      </li>`;
  }

  /** @param {number} n @returns {string} */
  function confirmationsText(n) {
    return n === 1 ? '1 confirmación' : `${n} confirmaciones`;
  }

  /** @param {string} payment @returns {string} */
  function paymentStatusHtml(payment) {
    const found = findInFollowedChain(payment);
    const where = payment === 'eva' ? 'el tramo común' : 'la rama A';
    return found
      ? `<strong>${PAYMENTS[payment]}</strong><span>Incluido en el #${found.block.number}, en ${where}.</span><span class="chain-count">${confirmationsText(found.confirmations)}</span>`
      : `<strong>${PAYMENTS[payment]}</strong><span>Está en el #103 de ${where}, que el nodo no sigue.</span><span class="chain-count">Sin confirmar en esta cadena</span>`;
  }

  /** @returns {string} */
  function summaryText() {
    const other = state.followed === 'A' ? 'B' : 'A';
    const own = state.branches[state.followed].length;
    const rival = state.branches[other].length;
    const alice = findInFollowedChain('alice');
    const payment = alice
      ? `El pago de Alice tiene ${confirmationsText(alice.confirmations)}.`
      : 'El pago de Alice no figura en esta cadena: si sigue siendo válido, puede entrar en un bloque posterior.';
    const rule =
      rival > own
        ? `La rama ${other} es más larga: un nodo real que la recibe y la valida normalmente la adoptaría. Acá lo decidís vos.`
        : rival === own
          ? 'Las dos ramas tienen el mismo largo.'
          : `La rama ${state.followed} es la más larga.`;
    return `El nodo sigue la rama ${state.followed}. ${payment} ${rule}`;
  }

  /** @returns {void} */
  function render() {
    document.getElementById('chain-common').innerHTML = COMMON.map(blockHtml).join('');

    ['A', 'B'].forEach((id) => {
      const followed = state.followed === id;
      const full = state.branches[id].length >= MAX_PER_BRANCH;
      document.getElementById(`chain-lane-${id}`).classList.toggle('followed', followed);
      document.getElementById(`chain-state-${id}`).textContent = followed ? '✓ La sigue el nodo' : 'No la sigue';
      document.getElementById(`chain-blocks-${id}`).innerHTML = state.branches[id].map(blockHtml).join('');
      document.getElementById(`chain-follow-${id}`).checked = followed;

      // aria-disabled conserva el foco de teclado al llegar al máximo
      const btn = document.getElementById(`chain-add-${id}`);
      btn.setAttribute('aria-disabled', String(full));
      btn.textContent = full ? `Rama ${id} completa` : `+ Bloque en la rama ${id}`;
    });

    document.getElementById('chain-pay-alice').innerHTML = paymentStatusHtml('alice');
    document.getElementById('chain-pay-eva').innerHTML = paymentStatusHtml('eva');
    document.getElementById('chain-status').textContent = summaryText();
  }

  /** @returns {void} */
  function init() {
    ['A', 'B'].forEach((id) => {
      document.getElementById(`chain-add-${id}`).addEventListener('click', () => {
        addBlock(state, id);
        render();
      });
      document.getElementById(`chain-follow-${id}`).addEventListener('change', () => {
        state.followed = id;
        render();
      });
    });
    document.getElementById('chain-reset').addEventListener('click', () => {
      state = initialState();
      render();
    });
    render();
  }

  return { init };
})();
