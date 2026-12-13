window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod3A = (function () {
  const POLICIES = {
    oneshot: {
      id: '9a4f7c10e8b2...oneshot',
      label: 'One-Shot NFT Policy',
      rule: 'Mint exige consumir el UTXO seed#0 en tx.inputs (garantiza unicidad matemática); Burn está permitido.'
    },
    sig: {
      id: '3e81d4a9c501...sigpkh',
      label: 'Signature Minting Policy',
      rule: 'Exige la firma de Alice en tx.extra_signatories para mintear o quemar.'
    },
    timelock: {
      id: '7b20f1c49a33...before60k',
      label: 'Time-Locked Policy',
      rule: 'Permite mintear o quemar solo si tx.validity_range.upper_bound < 60.000.'
    }
  };

  let state = null;
  let completedActions = new Set();
  let onProgressChange = null;

  const MAX_NAME_BYTES = 32; // límite del ledger para AssetName
  const MAX_QTY = 10000;
  const POLICY_DEADLINE = 60000;
  const MINT_FEE = 0.32;
  const MINT_MIN_ADA = 1.38;

  function toHex(str) {
    return Array.from(new TextEncoder().encode(str))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  function currentName() {
    return state.assetName.trim() || 'Asset';
  }

  // UTXO que consumirá el próximo Mint: One-Shot exige seed#0; las demás policies usan cualquiera de Alice.
  function findMintInput() {
    return state.utxos.find(
      (u) =>
        u.status !== 'spent' &&
        u.assets.length === 0 &&
        u.owner.startsWith('Alice') &&
        u.ada >= MINT_FEE + MINT_MIN_ADA &&
        (state.policy !== 'oneshot' || u.id === 'seed#0')
    );
  }

  // Evalúa la condición de la policy sobre la tx. Devuelve el motivo de rechazo o '' si autoriza.
  // La unicidad de One-Shot (seed#0) se controla en findMintInput.
  function policyRejection() {
    if (state.policy === 'sig' && !state.aliceSigned) {
      return 'falta la firma de Alice en tx.extra_signatories.';
    }
    if (state.policy === 'timelock' && state.upperBound >= POLICY_DEADLINE) {
      return `upper_bound (${state.upperBound.toLocaleString('es-AR')}) no es menor que 60.000.`;
    }
    return '';
  }

  function rejectTx(action, reason) {
    const pol = POLICIES[state.policy];
    state.scriptStatus = `Script rechazó: ${pol.label} ✗`;
    state.logs.unshift({
      type: 'err',
      text: `${action} RECHAZADO por ${pol.label}: ${reason} Ningún UTXO cambió.`
    });
    render();
  }

  function mintBlockReason() {
    if (!Number.isInteger(state.qty) || state.qty < 1 || state.qty > MAX_QTY) {
      return `La cantidad debe ser un entero entre 1 y ${MAX_QTY}: el ledger no admite fracciones de un asset.`;
    }
    if (new TextEncoder().encode(currentName()).length > MAX_NAME_BYTES) {
      return `El Asset Name supera los ${MAX_NAME_BYTES} bytes que admite el ledger.`;
    }
    if (!findMintInput()) {
      return state.policy === 'oneshot'
        ? 'One-Shot: seed#0 ya fue consumido y no puede volver a existir, así que esta policy no puede mintear nunca más. Elegí otra policy o reiniciá el laboratorio.'
        : 'Alice no tiene un UTXO solo-ADA suficiente para mintear. Reiniciá el laboratorio.';
    }
    return '';
  }

  function initialState() {
    return {
      policy: 'oneshot',
      assetName: 'CardanoPass01',
      qty: 1,
      aliceSigned: true,
      upperBound: 55000,
      minted: false,
      round: 0, // numera los ciclos de mint para que los IDs de UTXO no se repitan
      holder: null, // 'Alice' | 'Bob' | null
      scriptStatus: 'Script: Inactivo',
      minAdaRequired: 1.0,
      utxos: [
        { id: 'seed#0', owner: 'Alice', ada: 50.0, assets: [], status: 'active' },
        { id: 'txB#0', owner: 'Bob', ada: 10.0, assets: [], status: 'active' }
      ],
      logs: [
        { type: 'info', text: 'Elegí una Minting Policy, definí el nombre/cantidad y hacé clic en Mintear Asset.' }
      ]
    };
  }

  function markAction(action) {
    completedActions.add(action);
    renderChecklist();
    if (typeof onProgressChange === 'function') {
      onProgressChange(completedActions.size === 3, Array.from(completedActions));
    }
  }

  function doMint() {
    if (state.minted || mintBlockReason()) return;
    const pol = POLICIES[state.policy];
    const cleanName = escapeHtml(currentName());
    const input = findMintInput();
    const qty = state.qty;
    const rejection = policyRejection();
    if (rejection) {
      rejectTx('MINT', rejection);
      return;
    }

    state.minted = true;
    state.holder = 'Alice';
    state.round += 1;
    state.minAdaRequired = MINT_MIN_ADA;
    state.scriptStatus = `Script ejecutado: ${pol.label} ✓`;

    // Consumir el input y crear nuevo UTXO de Alice con el asset
    input.status = 'spent';
    state.utxos.push({
      id: `txMint${state.round}#0`,
      owner: 'Alice',
      ada: +(input.ada - MINT_FEE).toFixed(2),
      assets: [`${qty} × ${cleanName}`],
      status: 'new'
    });

    state.logs.unshift({
      type: 'ok',
      text: `MINT (+${qty} ${cleanName}): se ejecutó ${pol.label}. ${pol.rule} Fee con script: 0.32 ₳. min-ADA del output subió a 1.38 ₳.`
    });

    markAction('mint');
    render();
  }

  function doTransfer() {
    if (!state.minted || state.holder !== 'Alice') return;
    const cleanName = escapeHtml(currentName());
    const qty = state.qty;

    state.holder = 'Bob';
    state.scriptStatus = 'Script ejecutado: NINGUNO (Nativo) ✓';

    // Consumir txMint#0, enviar 1.38 ADA + asset a Bob, cambio a Alice
    const mintUtxo = state.utxos.find((u) => u.status !== 'spent' && u.assets.length > 0);
    mintUtxo.status = 'spent';

    state.utxos.push(
      {
        id: `txXfer${state.round}#0`,
        owner: 'Bob',
        ada: MINT_MIN_ADA,
        assets: [`${qty} × ${cleanName}`],
        status: 'new'
      },
      {
        id: `txXfer${state.round}#1`,
        owner: 'Alice (Cambio)',
        ada: +(mintUtxo.ada - MINT_MIN_ADA - 0.17).toFixed(2),
        assets: [],
        status: 'new'
      }
    );

    state.logs.unshift({
      type: 'ok',
      text: `TRANSFER a Bob: la Minting Policy NO se ejecutó. El ledger transfirió el Native Asset nativamente junto con 1.38 ₳ de min-ADA. Fee normal: 0.17 ₳.`
    });

    markAction('transfer');
    render();
  }

  function doBurn() {
    if (!state.minted || !state.holder) return;
    const pol = POLICIES[state.policy];
    const cleanName = escapeHtml(currentName());
    const qty = state.qty;
    const rejection = policyRejection();
    if (rejection) {
      rejectTx('BURN', rejection);
      return;
    }

    const holderUtxo = state.utxos.find((u) => u.status !== 'spent' && u.assets.length > 0);
    if (holderUtxo) holderUtxo.status = 'spent';

    const returnedAda = holderUtxo ? Math.max(1.0, +(holderUtxo.ada - 0.28).toFixed(2)) : 1.0;
    state.utxos.push({
      id: `txBurn${state.round}#0`,
      owner: `${state.holder} (Solo ADA)`,
      ada: returnedAda,
      assets: [],
      status: 'new'
    });

    state.minted = false;
    state.holder = null;
    state.minAdaRequired = 1.0;
    state.scriptStatus = `Script ejecutado: ${pol.label} (Burn) ✓`;

    state.logs.unshift({
      type: 'warn',
      text: `BURN (-${qty} ${cleanName}): se ejecutó ${pol.label} con cantidad negativa. El token fue destruido y el min-ADA del UTXO volvió a 1.00 ₳.`
    });

    markAction('burn');
    render();
  }

  function renderChecklist() {
    const count = completedActions.size;
    const badge = document.getElementById('m3a-progress');
    badge.textContent = `${count} / 3 pruebas`;
    badge.className = count === 3 ? 'badge badge-ok' : 'badge';

    ['mint', 'transfer', 'burn'].forEach((key) => {
      const li = document.getElementById(`m3a-check-${key}`);
      const done = completedActions.has(key);
      li.classList.toggle('done', done);
      li.querySelector('.status-icon').textContent = done ? '✓' : '○';
    });
  }

  function render() {
    const pol = POLICIES[state.policy];
    const hex = toHex(currentName());
    const blockReason = state.minted ? '' : mintBlockReason();
    document.getElementById('m3a-asset-id-preview').textContent = `${pol.id}.${hex}`;
    document.getElementById('m3a-script-status').textContent = state.scriptStatus;
    document.getElementById('m3a-minada-badge').textContent = `min-ADA: ${state.minAdaRequired.toFixed(2)} ₳`;

    document.getElementById('m3a-upper-label').textContent = state.upperBound.toLocaleString('es-AR');

    // El asset ya emitido es inmutable: nombre y cantidad se editan solo antes del Mint
    document.getElementById('m3a-asset-name').disabled = state.minted;
    document.getElementById('m3a-asset-qty').disabled = state.minted || state.policy === 'oneshot';
    document.getElementById('m3a-btn-mint').disabled = state.minted || Boolean(blockReason);
    document.getElementById('m3a-btn-transfer').disabled = !(state.minted && state.holder === 'Alice');
    document.getElementById('m3a-btn-burn').disabled = !state.minted;

    // Render UTXOs
    const board = document.getElementById('m3a-utxo-board');
    board.innerHTML = state.utxos
      .map((u) => {
        const cls = u.status === 'spent' ? 'spent' : u.status === 'new' ? 'new-born' : '';
        const label =
          u.status === 'spent' ? 'Consumido' : u.status === 'new' ? 'Nuevo Output' : 'UTXO Activo';
        const assetsHtml = u.assets.length
          ? `<div class="utxo-assets-list">${u.assets.map((a) => `<span class="asset-pill">${a}</span>`).join('')}</div>`
          : '';
        return `
          <div class="utxo-card ${cls}">
            <div class="utxo-top"><span>${u.id}</span></div>
            <div class="utxo-owner">${u.owner}</div>
            <div class="utxo-amount">${u.ada.toFixed(2)} ₳</div>
            ${assetsHtml}
            <span class="utxo-state">${label}</span>
          </div>`;
      })
      .join('');

    // Logs
    const entries = blockReason ? [{ type: 'warn', text: blockReason }, ...state.logs] : state.logs;
    document.getElementById('m3a-log').innerHTML = entries
      .map((l) => `<div class="log-entry ${l.type}">${l.text}</div>`)
      .join('');

    renderChecklist();
  }

  function init(savedActions, progressCallback) {
    onProgressChange = progressCallback;
    completedActions = new Set(Array.isArray(savedActions) ? savedActions : []);
    state = initialState();

    document.querySelectorAll('#m3a-policy-group .choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.minted) return;
        state.policy = btn.dataset.policy;
        if (state.policy === 'oneshot') {
          state.qty = 1;
          document.getElementById('m3a-asset-qty').value = '1';
        }
        document.querySelectorAll('#m3a-policy-group .choice-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        render();
      });
    });

    document.getElementById('m3a-asset-name').addEventListener('input', (e) => {
      state.assetName = e.target.value;
      render();
    });

    document.getElementById('m3a-asset-qty').addEventListener('input', (e) => {
      state.qty = Number(e.target.value);
      render();
    });

    document.getElementById('m3a-sig-alice').addEventListener('change', (e) => {
      state.aliceSigned = e.target.checked;
      render();
    });

    document.getElementById('m3a-upper-bound').addEventListener('input', (e) => {
      state.upperBound = Number(e.target.value);
      render();
    });

    document.getElementById('m3a-btn-mint').addEventListener('click', doMint);
    document.getElementById('m3a-btn-transfer').addEventListener('click', doTransfer);
    document.getElementById('m3a-btn-burn').addEventListener('click', doBurn);

    document.getElementById('m3a-reset').addEventListener('click', () => {
      state = initialState();
      document.getElementById('m3a-asset-name').value = 'CardanoPass01';
      document.getElementById('m3a-asset-qty').value = '1';
      document.getElementById('m3a-sig-alice').checked = true;
      document.getElementById('m3a-upper-bound').value = '55000';
      document.querySelectorAll('#m3a-policy-group .choice-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.policy === 'oneshot');
      });
      render();
    });

    render();
  }

  function resetProgress() {
    completedActions.clear();
    renderChecklist();
  }

  return { init, resetProgress };
})();
