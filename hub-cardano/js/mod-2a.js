window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod2A = (function () {
  const DATUM = {
    depositor: 'Alice',
    beneficiary: 'Bob',
    arbiter: 'Carol',
    deadline_slot: 50000
  };

  let state = {
    redeemer: 'Claim',
    sigs: { Alice: false, Bob: true, Carol: false },
    slot: 45000,
    recipient: 'Bob',
    evaluated: false,
    lastResult: null
  };

  let completedMissions = new Set();
  let onProgressChange = null;

  function getActiveSignatories() {
    return Object.entries(state.sigs)
      .filter(([, checked]) => checked)
      .map(([name]) => name);
  }

  function evaluateRules() {
    const sigs = getActiveSignatories();
    const rules = [];

    if (state.redeemer === 'Claim') {
      rules.push({
        code: 'list.has(tx.extra_signatories, datum.beneficiary)',
        label: 'Firma de Bob (beneficiary)',
        ok: sigs.includes(DATUM.beneficiary),
        failMsg: 'Falta la firma de Bob en tx.extra_signatories.'
      });
      rules.push({
        code: 'interval.is_entirely_after(tx.validity_range, datum.deadline_slot)',
        label: `Slot (${state.slot.toLocaleString('es-AR')}) > Deadline (50.000)`,
        ok: state.slot > DATUM.deadline_slot, // is_entirely_after es estricto
        failMsg: `El slot ${state.slot.toLocaleString('es-AR')} no es posterior al deadline (50.000).`
      });
      rules.push({
        code: 'outputs_pay_to(tx.outputs, datum.beneficiary, 100_000_000)',
        label: 'Output de 100 ₳ dirigido a Bob',
        ok: state.recipient === DATUM.beneficiary,
        failMsg: `El output va hacia ${state.recipient}, pero debe ir a Bob.`
      });
    } else if (state.redeemer === 'Refund') {
      rules.push({
        code: 'list.has(tx.extra_signatories, datum.depositor)',
        label: 'Firma de Alice (depositor)',
        ok: sigs.includes(DATUM.depositor),
        failMsg: 'Falta la firma de Alice en tx.extra_signatories.'
      });
      rules.push({
        code: 'list.has(tx.extra_signatories, datum.arbiter)',
        label: 'Co-firma de Carol (arbiter)',
        ok: sigs.includes(DATUM.arbiter),
        failMsg: 'Refund requiere aprobación (firma) del árbitro Carol.'
      });
      rules.push({
        code: 'outputs_pay_to(tx.outputs, datum.depositor, 100_000_000)',
        label: 'Output de 100 ₳ devuelto a Alice',
        ok: state.recipient === DATUM.depositor,
        failMsg: `El output va hacia ${state.recipient}, pero un Refund debe devolver los 100 ₳ a Alice.`
      });
    } else {
      // ArbiterRelease
      rules.push({
        code: 'list.has(tx.extra_signatories, datum.arbiter)',
        label: 'Firma de Carol (arbiter)',
        ok: sigs.includes(DATUM.arbiter),
        failMsg: 'Solo el árbitro Carol puede ejecutar ArbiterRelease.'
      });
      rules.push({
        code: 'outputs_pay_to(tx.outputs, datum.beneficiary, 100_000_000)',
        label: 'Output de 100 ₳ dirigido a Bob (sin esperar deadline)',
        ok: state.recipient === DATUM.beneficiary,
        failMsg: `El output va hacia ${state.recipient}, pero ArbiterRelease debe liberar los fondos a Bob.`
      });
    }

    const passed = rules.every((r) => r.ok);
    return { rules, passed };
  }

  function markMission(key) {
    completedMissions.add(key);
    renderMissions();
    if (typeof onProgressChange === 'function') {
      onProgressChange(completedMissions.size === 3, Array.from(completedMissions));
    }
  }

  function runValidator() {
    const res = evaluateRules();
    state.evaluated = true;
    state.lastResult = res;

    // Verificar misiones
    if (!res.passed) {
      markMission('fail');
    }
    if (res.passed && state.redeemer === 'Claim') {
      markMission('claim');
    }
    if (res.passed && state.redeemer === 'ArbiterRelease' && state.slot < DATUM.deadline_slot) {
      markMission('arbiter');
    }

    render();
  }

  // Entrada propia de quien envía la transacción: paga la comisión y recibe el cambio
  const FEE_INPUT_ADA = 10;
  const SCRIPT_TX_FEE = 0.3;

  /** @param {boolean} passed @returns {void} */
  function renderDepositFlow(passed) {
    const done = state.evaluated;
    const approved = done && passed;
    const born = !done ? 'Se creará si se aprueba' : approved ? 'UTXO nuevo' : 'No se crea';

    window.CardanoHub.TxFlow.render(document.getElementById('m2a-flow'), [
      {
        title: `Intento de gasto con ${state.redeemer}`,
        status: !done ? 'pending' : approved ? 'accepted' : 'rejected',
        statusLabel: !done ? 'Sin ejecutar' : approved ? 'Aprobada ✓' : 'Rechazada ✗',
        inputs: [
          {
            id: 'escrow#0',
            owner: 'Script Escrow',
            ada: 100,
            state: !done ? 'Bloqueado' : approved ? 'Consumido' : 'Sigue disponible en el script',
            extra: '+ Inline Datum'
          },
          {
            id: 'wallet#0',
            owner: 'Quien envía la tx',
            ada: FEE_INPUT_ADA,
            state: approved ? 'Consumido' : 'Disponible'
          }
        ],
        outputs: [
          { id: 'Salida #0', owner: state.recipient, ada: 100, state: born },
          { id: 'Salida #1', owner: 'Cambio de quien envía', ada: FEE_INPUT_ADA - SCRIPT_TX_FEE, state: born, kind: 'change' }
        ],
        fee: SCRIPT_TX_FEE,
        feeLabel: 'Comisión de ejemplo'
      }
    ]);

    document.getElementById('m2a-flow-status').textContent = !done
      ? 'El depósito está en escrow#0. El validador se ejecuta cuando una transacción intenta gastarlo.'
      : approved
        ? `El validador aprobó el gasto: escrow#0 se consume y nace un UTXO de 100 ₳ para ${state.recipient}.`
        : 'El validador rechazó el gasto: escrow#0 sigue en el registro con sus 100 ₳ y el mismo Datum.';
  }

  function renderMissions() {
    const count = completedMissions.size;
    const badge = document.getElementById('m2a-missions-progress');
    badge.textContent = `${count} / 3 misiones`;
    badge.className = count === 3 ? 'badge badge-ok' : 'badge';

    ['fail', 'claim', 'arbiter'].forEach((key) => {
      const li = document.getElementById(`m2a-mission-${key}`);
      const done = completedMissions.has(key);
      li.classList.toggle('done', done);
      li.querySelector('.status-icon').textContent = done ? '✓' : '○';
    });
  }

  function render() {
    document.getElementById('m2a-slot-label').textContent = state.slot.toLocaleString('es-AR');

    const { rules, passed } = evaluateRules();

    // Render reglas estilo Aiken
    const aikenBox = document.getElementById('m2a-aiken-rules');
    aikenBox.innerHTML = `
      <div class="aiken-head">validator escrow.spend(datum, redeemer: <strong>${state.redeemer}</strong>, tx) -> Bool</div>
      ${rules
        .map((r) => {
          const cls = state.evaluated ? (r.ok ? 'pass' : 'fail') : '';
          const icon = state.evaluated ? (r.ok ? '✓ True' : '✗ False') : '• pendiente';
          return `
            <div class="rule-line ${cls}">
              <div>
                <div>${r.code}</div>
                <small style="opacity:0.75">${r.label}</small>
              </div>
              <strong>${icon}</strong>
            </div>`;
        })
        .join('')}
    `;

    // Badge y mensaje de resultado
    const badge = document.getElementById('m2a-result-badge');
    const msg = document.getElementById('m2a-eval-msg');

    if (!state.evaluated) {
      badge.textContent = 'Sin ejecutar';
      badge.className = 'badge';
      msg.className = 'alert-box';
      msg.innerHTML =
        'Configurá el Redeemer, firmantes, slot y destinatario, y hacé clic en <strong>Ejecutar Validador On-Chain</strong>.';
    } else if (passed) {
      badge.textContent = 'VALIDATOR → True ✓';
      badge.className = 'badge badge-ok';
      msg.className = 'alert-box ok';
      msg.innerHTML = `<strong>¡Gasto autorizado!</strong> Todas las condiciones de la rama <code>${state.redeemer}</code> devolvieron <code>True</code>. El nodo destruye <code>escrow#0</code> y crea el nuevo UTXO de 100 ₳ para <strong>${state.recipient}</strong>.`;
    } else {
      const reasons = rules.filter((r) => !r.ok).map((r) => `• ${r.failMsg}`).join('<br>');
      badge.textContent = 'SCRIPT FAILED → False ✗';
      badge.className = 'badge badge-err';
      msg.className = 'alert-box err';
      msg.innerHTML = `<strong>Validador rechazó la transacción (Phase-2 failure):</strong><br>${reasons}<br><small>Nota: El UTXO <code>escrow#0</code> permanece intacto y el atacante perdería su collateral si la enviara igual a la red.</small>`;
    }

    // ScriptContext JSON
    const ctx = {
      purpose: { spend: 'escrow#0' },
      datum: DATUM,
      redeemer: state.redeemer,
      tx: {
        inputs: ['escrow#0 (100 ADA)', `wallet#0 (${FEE_INPUT_ADA} ADA)`],
        outputs: [
          { address: `addr_test1_${state.recipient.toLowerCase()}...`, lovelace: 100_000_000 },
          { address: 'addr_test1_cambio...', lovelace: Math.round((FEE_INPUT_ADA - SCRIPT_TX_FEE) * 1_000_000) }
        ],
        fee: SCRIPT_TX_FEE * 1_000_000,
        extra_signatories: getActiveSignatories().map((s) => `pkh_${s.toLowerCase()}`),
        validity_range: { lower_bound_slot: state.slot, upper_bound_slot: state.slot + 300 }
      }
    };
    document.getElementById('m2a-context-json').textContent = JSON.stringify(ctx, null, 2);

    renderDepositFlow(passed);
    renderMissions();
  }

  function resetScenario() {
    state = {
      redeemer: 'Claim',
      sigs: { Alice: false, Bob: true, Carol: false },
      slot: 45000,
      recipient: 'Bob',
      evaluated: false,
      lastResult: null
    };

    document.querySelectorAll('#m2a-redeemer-group .choice-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.redeemer === 'Claim');
    });
    document.querySelectorAll('#m2a-recipient-group .choice-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.recipient === 'Bob');
    });
    document.getElementById('m2a-sig-alice').checked = false;
    document.getElementById('m2a-sig-bob').checked = true;
    document.getElementById('m2a-sig-carol').checked = false;
    document.getElementById('m2a-slot-range').value = '45000';
    render();
  }

  function init(savedMissions, progressCallback) {
    onProgressChange = progressCallback;
    completedMissions = new Set(Array.isArray(savedMissions) ? savedMissions : []);

    document.querySelectorAll('#m2a-redeemer-group .choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.redeemer = btn.dataset.redeemer;
        state.evaluated = false;
        document.querySelectorAll('#m2a-redeemer-group .choice-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        render();
      });
    });

    document.querySelectorAll('#m2a-recipient-group .choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.recipient = btn.dataset.recipient;
        state.evaluated = false;
        document.querySelectorAll('#m2a-recipient-group .choice-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        render();
      });
    });

    ['Alice', 'Bob', 'Carol'].forEach((name) => {
      document.getElementById(`m2a-sig-${name.toLowerCase()}`).addEventListener('change', (e) => {
        state.sigs[name] = e.target.checked;
        state.evaluated = false;
        render();
      });
    });

    document.getElementById('m2a-slot-range').addEventListener('input', (e) => {
      state.slot = Number(e.target.value);
      state.evaluated = false;
      render();
    });

    document.getElementById('m2a-eval-btn').addEventListener('click', runValidator);
    document.getElementById('m2a-reset').addEventListener('click', resetScenario);

    render();
  }

  function resetProgress() {
    completedMissions.clear();
    renderMissions();
  }

  return { init, resetProgress };
})();
