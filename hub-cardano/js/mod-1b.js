window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod1B = (function () {
  // Parámetros reales por defecto del protocolo Cardano (lovelace)
  const FEE_FIXED = 155381; // constante base (min_fee_b en la API)
  const FEE_PER_BYTE = 44;  // lovelace por byte (min_fee_a en la API)
  const LOVELACE_PER_ADA = 1_000_000;

  const AVAILABLE_UTXOS = [
    { id: 'a1f09c...e2#0', ada: 50, assets: [] },
    { id: 'b7c21a...04#1', ada: 30, assets: [] },
    { id: 'd9e44b...8f#0', ada: 15, assets: ['1 × LabPass (NFT)'] }
  ];

  const STEPS = [
    {
      name: 'Build',
      title: '1. Build (Construcción Off-Chain)',
      body: 'Tu código off-chain (MeshJS / Lucid / cardano-cli) ensambla el cuerpo de la transacción: declara qué UTXOs va a consumir como <strong>inputs</strong> y qué nuevos UTXOs quiere crear como <strong>outputs</strong>. Todavía no tiene firma ni fee exacto.'
    },
    {
      name: 'Balance',
      title: '2. Balance (Fee determinístico + Cambio + min-ADA)',
      body: 'Cardano exige conservación exacta: <code>Σ Inputs = Σ Outputs + Fee</code>. El builder calcula el tamaño en bytes, aplica <code>155381 + 44 × bytes</code>, verifica <code>min-ADA</code> en cada output y devuelve el sobrante como un UTXO de <strong>cambio</strong> a Alice.'
    },
    {
      name: 'Sign',
      title: '3. Sign (Firma criptográfica — Witness Set)',
      body: 'La wallet (o clave privada local) firma el <strong>hash del TxBody</strong> con Ed25519 y agrega la firma al <code>witness_set</code>. Nunca se expone la clave privada; solo viaja la prueba matemática de que Alice autoriza gastar esos inputs.'
    },
    {
      name: 'Submit',
      title: '4. Submit (Envío al Nodo / Submit API)',
      body: 'La transacción serializada en <strong>CBOR</strong> se envía a la Submit API (en tu lab: <code>localhost:8090</code>) o directo al nodo. El nodo valida sintaxis, firmas, conservación de valor y existencia de los inputs.'
    },
    {
      name: 'Mempool',
      title: '5. Mempool (Cola local verificada)',
      body: 'El nodo validó la transacción y la mantiene en su <strong>mempool</strong>, una cola local de transacciones pendientes. Si llega a un productor habilitado para un slot y sigue siendo válida, puede entrar en un bloque.'
    },
    {
      name: 'Bloque',
      title: '6. Inclusión en un bloque (Nuevo estado del Ledger)',
      body: 'El bloque incluye tu transacción. Al aplicar el bloque, el nodo <strong>consume los inputs</strong> del conjunto UTXO y agrega los nuevos outputs (Bob, Carol si aplica, y el cambio de Alice). Cada bloque posterior en la misma cadena da más confianza en la confirmación.'
    }
  ];

  let state = {
    selectedIds: new Set(['a1f09c...e2#0']),
    sendAda: 25,
    includeToken: false,
    includeDatum: false,
    extraOutput: false,
    step: 0,
    completed: false
  };

  let onProgressChange = null;

  function computeTx() {
    const selectedUtxos = AVAILABLE_UTXOS.filter((u) => state.selectedIds.has(u.id));
    const totalInAda = selectedUtxos.reduce((acc, u) => acc + u.ada, 0);
    const hasNftInput = selectedUtxos.some((u) => u.assets.length > 0);

    // min-ADA aproximado según tamaño del output de Bob
    let minAdaBob = 1.0;
    if (state.includeToken) minAdaBob += 0.35;
    if (state.includeDatum) minAdaBob += 0.65;
    minAdaBob = +minAdaBob.toFixed(2);

    const carolAda = state.extraOutput ? 10.0 : 0;

    // Tamaño estimado en bytes (base + inputs + outputs + extras + witness)
    let bytes = 120; // overhead CBOR + witness Ed25519
    bytes += selectedUtxos.length * 42; // cada input (txHash + index)
    bytes += 65; // output Bob
    if (state.includeToken) bytes += 58;
    if (state.includeDatum) bytes += 96;
    if (state.extraOutput) bytes += 65;
    bytes += 65; // output cambio Alice

    const feeLovelace = FEE_FIXED + FEE_PER_BYTE * bytes;
    const feeAda = +(feeLovelace / LOVELACE_PER_ADA).toFixed(6);

    const rawChange = +(totalInAda - state.sendAda - carolAda - feeAda).toFixed(6);
    const changeAda = rawChange > 0 ? rawChange : 0;

    // Validaciones reales de Cardano
    const errors = [];
    if (selectedUtxos.length === 0) {
      errors.push('Seleccioná al menos 1 UTXO de entrada.');
    }
    if (state.sendAda < minAdaBob) {
      errors.push(`El output a Bob (${state.sendAda.toFixed(2)} ₳) está por debajo del min-ADA requerido (${minAdaBob.toFixed(2)} ₳).`);
    }
    if (state.includeToken && !hasNftInput) {
      errors.push('Para enviar el Native Asset (LabPass NFT), tenés que seleccionar el UTXO d9e44b...8f#0 que lo contiene.');
    }
    if (rawChange < 0) {
      errors.push(`Fondos insuficientes: te faltan ${Math.abs(rawChange).toFixed(4)} ₳ para cubrir outputs + fee.`);
    } else if (rawChange > 0 && rawChange < 1.0) {
      errors.push(`El cambio para Alice (${rawChange.toFixed(4)} ₳) es menor al min-ADA (1.00 ₳). Ajustá el monto o sumá otro UTXO.`);
    }

    const changeIncludesNft = hasNftInput && !state.includeToken;

    return {
      selectedUtxos,
      totalInAda,
      minAdaBob,
      carolAda,
      bytes,
      feeLovelace,
      feeAda,
      rawChange,
      changeAda,
      changeIncludesNft,
      errors,
      isValid: errors.length === 0
    };
  }

  function renderInputs() {
    const list = document.getElementById('m1b-inputs-list');
    const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.utxoId : null;
    list.innerHTML = AVAILABLE_UTXOS.map((u) => {
      const selected = state.selectedIds.has(u.id);
      const assetBadge = u.assets.length
        ? `<span class="badge badge-warn">${u.assets[0]}</span>`
        : `<span class="badge">Solo ADA</span>`;
      return `
        <button type="button" class="utxo-select-item ${selected ? 'selected' : ''}" data-utxo-id="${u.id}" aria-pressed="${selected}">
          <div class="utxo-select-meta">
            <span class="utxo-select-id">${u.id}</span>
            <div>${assetBadge}</div>
          </div>
          <div class="utxo-select-val">${u.ada.toFixed(2)} ₳</div>
        </button>
      `;
    }).join('');

    list.querySelectorAll('.utxo-select-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.utxoId;
        if (state.selectedIds.has(id)) {
          state.selectedIds.delete(id);
        } else {
          state.selectedIds.add(id);
        }
        if (state.step > 1) state.step = 1;
        render();
      });
      // La lista se vuelve a crear en cada cambio: devolver el foco a quien navega con teclado
      if (btn.dataset.utxoId === focusedId) btn.focus();
    });
  }

  function renderOutputs(tx) {
    const container = document.getElementById('m1b-outputs-preview');
    const rows = [];

    const bobExtras = [];
    if (state.includeToken) bobExtras.push('+ 1 LabPass NFT');
    if (state.includeDatum) bobExtras.push('+ Inline Datum');

    rows.push(`
      <div class="output-row">
        <span><strong>Output #0 → Bob</strong> <small>${bobExtras.join(' ')}</small></span>
        <span class="mono"><strong>${state.sendAda.toFixed(2)} ₳</strong></span>
      </div>
    `);

    if (state.extraOutput) {
      rows.push(`
        <div class="output-row">
          <span><strong>Output #1 → Carol</strong></span>
          <span class="mono"><strong>${tx.carolAda.toFixed(2)} ₳</strong></span>
        </div>
      `);
    }

    if (tx.changeAda > 0) {
      const idx = state.extraOutput ? 2 : 1;
      const nftNote = tx.changeIncludesNft ? ' <small>+ 1 LabPass NFT (vuelve en el cambio)</small>' : '';
      rows.push(`
        <div class="output-row change">
          <span><strong>Output #${idx} → Alice (Cambio)</strong>${nftNote}</span>
          <span class="mono"><strong>${tx.changeAda.toFixed(4)} ₳</strong></span>
        </div>
      `);
    }

    container.innerHTML = rows.join('');
  }

  function renderFlow(tx) {
    const included = state.step === STEPS.length - 1;
    const born = included ? 'UTXO nuevo' : 'Se creará';
    const outputs = [
      {
        id: 'Salida #0',
        owner: 'Bob',
        ada: state.sendAda,
        state: born,
        extra: [state.includeToken ? '+ 1 LabPass NFT' : '', state.includeDatum ? '+ Inline Datum' : ''].filter(Boolean).join(' ')
      }
    ];
    if (state.extraOutput) outputs.push({ id: 'Salida #1', owner: 'Carol', ada: tx.carolAda, state: born });
    if (tx.changeAda > 0) {
      outputs.push({
        id: `Salida #${outputs.length}`,
        owner: 'Cambio de Alice',
        ada: tx.changeAda,
        state: born,
        kind: 'change',
        extra: tx.changeIncludesNft ? '+ 1 LabPass NFT' : ''
      });
    }

    window.CardanoHub.TxFlow.render(document.getElementById('m1b-flow'), [
      {
        title: `Paso ${state.step + 1}: ${STEPS[state.step].name}`,
        status: !tx.isValid ? 'rejected' : included ? 'accepted' : 'pending',
        statusLabel: !tx.isValid ? 'Requiere ajuste' : included ? 'Incluida en un bloque ✓' : 'Todavía no cambia el registro',
        inputs: tx.selectedUtxos.map((u) => ({
          id: u.id,
          owner: 'Alice',
          ada: u.ada,
          state: included ? 'Consumida' : 'Elegida, sin gastar',
          extra: u.assets.length ? `+ ${u.assets[0]}` : ''
        })),
        outputs,
        fee: tx.feeAda,
        feeLabel: state.step === 0 ? 'Comisión estimada' : 'Comisión',
        balanced: tx.rawChange >= 0,
        digits: 6,
        note: tx.isValid ? '' : tx.errors.join(' ')
      }
    ]);

    document.getElementById('m1b-flow-status').textContent = !tx.isValid
      ? `La transacción no es válida: ${tx.errors.join(' ')}`
      : included
        ? 'El bloque incluyó la transacción: las entradas se consumieron y las salidas ya son UTXOs nuevos.'
        : 'Las entradas siguen sin gastar hasta que un bloque incluya la transacción.';
  }

  function renderInspector(tx) {
    const signed = state.step >= 2;
    const submitted = state.step >= 3;
    const confirmed = state.step >= 5;

    const fakeHash = tx.isValid
      ? `7f9a${tx.bytes}c1d0e8b4...${state.includeToken ? 'nft1' : 'ada0'}`
      : 'pendiente (tx inválida)';

    document.getElementById('m1b-tx-hash').textContent =
      state.step >= 1 ? `TxId: ${fakeHash}` : 'TxId: pendiente de Balance';

    const outputsJson = [
      {
        address: 'addr_test1_bob...',
        lovelace: Math.round(state.sendAda * LOVELACE_PER_ADA),
        ...(state.includeToken ? { assets: { 'policy7c..LabPass': 1 } } : {}),
        ...(state.includeDatum ? { inline_datum: { purpose: 'lab-demo', version: 1 } } : {})
      }
    ];

    if (state.extraOutput) {
      outputsJson.push({
        address: 'addr_test1_carol...',
        lovelace: Math.round(tx.carolAda * LOVELACE_PER_ADA)
      });
    }

    if (tx.changeAda > 0) {
      outputsJson.push({
        address: 'addr_test1_alice_change...',
        lovelace: Math.round(tx.changeAda * LOVELACE_PER_ADA),
        ...(tx.changeIncludesNft ? { assets: { 'policy7c..LabPass': 1 } } : {})
      });
    }

    const payload = {
      stage: STEPS[state.step].name.toUpperCase(),
      tx_body: {
        inputs: tx.selectedUtxos.map((u) => u.id),
        outputs: outputsJson,
        fee_lovelace: state.step >= 1 ? tx.feeLovelace : '(pendiente de Balance)'
      },
      witness_set: signed
        ? {
            vkey_witnesses: [
              { vkey: 'ed25519_pk_alice...', signature: 'sig_94af2e81c0d7...' }
            ]
          }
        : '(sin firmar todavía)',
      ledger_status: confirmed
        ? { state: 'CONFIRMED_IN_BLOCK', block: 1043, slot: 41892 }
        : submitted
          ? { state: state.step === 4 ? 'IN_MEMPOOL' : 'SUBMITTED_TO_NODE' }
          : { state: 'LOCAL_OFF_CHAIN' }
    };

    document.getElementById('m1b-json-preview').textContent = JSON.stringify(payload, null, 2);
  }

  function renderStepper(tx) {
    document.querySelectorAll('#m1b-stepper .step').forEach((el) => {
      const idx = Number(el.dataset.step);
      el.classList.toggle('active', idx === state.step);
      el.classList.toggle('completed', idx < state.step);
    });

    const info = STEPS[state.step];
    document.getElementById('m1b-step-explainer').innerHTML = `
      <strong>${info.title}</strong>
      <span>${info.body}</span>
    `;

    document.getElementById('m1b-prev-step').disabled = state.step === 0;
    const nextBtn = document.getElementById('m1b-next-step');
    if (state.step === STEPS.length - 1) {
      nextBtn.textContent = '✓ Confirmada en bloque';
      nextBtn.disabled = true;
    } else {
      nextBtn.textContent = `Avanzar a ${STEPS[state.step + 1].name} →`;
      nextBtn.disabled = state.step >= 1 && !tx.isValid;
    }
  }

  function render() {
    const tx = computeTx();

    renderInputs();
    renderOutputs(tx);
    renderFlow(tx);
    renderStepper(tx);
    renderInspector(tx);

    document.getElementById('m1b-input-sum').textContent = `${tx.totalInAda.toFixed(2)} ₳`;
    document.getElementById('m1b-min-ada-pill').textContent = `min-ADA: ${tx.minAdaBob.toFixed(2)} ₳`;

    document.getElementById('m1b-tx-bytes').textContent = `${tx.bytes} bytes`;
    document.getElementById('m1b-tx-fee').textContent = `${tx.feeAda.toFixed(4)} ₳`;
    document.getElementById('m1b-tx-minada').textContent = `${tx.minAdaBob.toFixed(2)} ₳`;
    document.getElementById('m1b-tx-change').textContent = `${tx.changeAda.toFixed(4)} ₳`;

    const totalOut = state.sendAda + tx.carolAda + tx.changeAda;
    document.getElementById('m1b-equation').innerHTML = `
      <span class="eq-chip">Inputs: ${tx.totalInAda.toFixed(4)} ₳</span>
      <span>${tx.rawChange < 0 ? '≠' : '='}</span>
      <span class="eq-chip">Outputs: ${totalOut.toFixed(4)} ₳</span>
      <span>+</span>
      <span class="eq-chip">Fee: ${tx.feeAda.toFixed(4)} ₳</span>
    `;

    const statusBadge = document.getElementById('m1b-balance-status');
    const alertBox = document.getElementById('m1b-validation-msg');
    if (tx.isValid) {
      statusBadge.textContent = 'Balanceada ✓';
      statusBadge.className = 'badge badge-ok';
      alertBox.className = 'alert-box ok';
      alertBox.textContent =
        state.step === 5
          ? 'Transacción confirmada en el bloque #1043. ¡Módulo 1B completado!'
          : 'Conservación exacta y reglas min-ADA válidas. Podés avanzar en el ciclo de vida hasta confirmar en bloque.';
    } else {
      statusBadge.textContent = 'Requiere ajuste';
      statusBadge.className = 'badge badge-err';
      alertBox.className = 'alert-box err';
      alertBox.innerHTML = tx.errors.map((e) => `• ${e}`).join('<br>');
    }
  }

  function advanceStep(delta) {
    const tx = computeTx();
    const next = state.step + delta;
    if (next < 0 || next >= STEPS.length) return;
    if (delta > 0 && state.step >= 1 && !tx.isValid) return;

    state.step = next;
    if (state.step === STEPS.length - 1 && tx.isValid && !state.completed) {
      state.completed = true;
      if (typeof onProgressChange === 'function') {
        onProgressChange(true);
      }
    }
    render();
  }

  function resetBuilder() {
    state.selectedIds = new Set(['a1f09c...e2#0']);
    state.sendAda = 25;
    state.includeToken = false;
    state.includeDatum = false;
    state.extraOutput = false;
    state.step = 0;

    document.getElementById('m1b-send-range').value = '25';
    document.getElementById('m1b-send-num').value = '25';
    document.getElementById('m1b-include-token').checked = false;
    document.getElementById('m1b-include-datum').checked = false;
    document.getElementById('m1b-extra-output').checked = false;
    render();
  }

  function init(savedCompleted, progressCallback) {
    onProgressChange = progressCallback;
    state.completed = Boolean(savedCompleted);

    const range = document.getElementById('m1b-send-range');
    const num = document.getElementById('m1b-send-num');

    const syncAmount = (val) => {
      const parsed = Math.max(0.5, Math.min(120, Number(val) || 0.5));
      state.sendAda = parsed;
      range.value = String(parsed);
      num.value = String(parsed);
      if (state.step > 1) state.step = 1;
      render();
    };

    range.addEventListener('input', (e) => syncAmount(e.target.value));
    num.addEventListener('input', (e) => syncAmount(e.target.value));

    document.getElementById('m1b-include-token').addEventListener('change', (e) => {
      state.includeToken = e.target.checked;
      if (state.step > 1) state.step = 1;
      render();
    });

    document.getElementById('m1b-include-datum').addEventListener('change', (e) => {
      state.includeDatum = e.target.checked;
      if (state.step > 1) state.step = 1;
      render();
    });

    document.getElementById('m1b-extra-output').addEventListener('change', (e) => {
      state.extraOutput = e.target.checked;
      if (state.step > 1) state.step = 1;
      render();
    });

    document.getElementById('m1b-prev-step').addEventListener('click', () => advanceStep(-1));
    document.getElementById('m1b-next-step').addEventListener('click', () => advanceStep(1));
    document.getElementById('m1b-reset').addEventListener('click', resetBuilder);

    document.querySelectorAll('#m1b-stepper .step').forEach((el) => {
      el.addEventListener('click', () => {
        const target = Number(el.dataset.step);
        const tx = computeTx();
        if (target > 1 && !tx.isValid) return;
        state.step = target;
        if (state.step === STEPS.length - 1 && tx.isValid && !state.completed) {
          state.completed = true;
          if (typeof onProgressChange === 'function') onProgressChange(true);
        }
        render();
      });
    });

    render();
  }

  function resetProgress() {
    state.completed = false;
  }

  return { init, resetProgress };
})();
