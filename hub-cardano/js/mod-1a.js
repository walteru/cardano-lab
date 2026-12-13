window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod1A = (function () {
  const FEE = 0.17;

  const EXPERIMENTS = {
    transfer: {
      title: 'Experimento 1: Transferencia simple (25 ₳)',
      desc: 'Alice envía <strong>25 ₳</strong> a Bob. En Cuentas se actualizan dos filas de una tabla; en Cardano se destruye un UTXO entero y nacen dos nuevos (pago + cambio) menos el fee.',
      sql: "UPDATE accounts SET balance = balance - 25.00 WHERE id = 'alice';\nUPDATE accounts SET balance = balance + 25.00 WHERE id = 'bob';",
      rule: 'Un UTXO no se edita ni se parte: se consume entero (100 ₳) y genera outputs nuevos (25 ₳ Bob + 74.83 ₳ cambio Alice + 0.17 ₳ fee).'
    },
    'double-spend': {
      title: 'Experimento 2: Intento de doble gasto',
      desc: 'Alice intenta gastar su único UTXO de <strong>100 ₳</strong> dos veces: 60 ₳ a Bob y 60 ₳ a Carol usando la misma entrada <code>tx0#0</code>.',
      sql: "-- Tx 1 (nonce 0): balance 100 -> 40 (OK)\n-- Tx 2 (nonce 0 o saldo insuficiente): RECHAZADA al evaluar estado global.",
      rule: 'Cada UTXO se identifica por txHash#index. Apenas la Tx 1 consume tx0#0, ese ID desaparece del UTXO set y la Tx 2 falla con BadInputsUTxO.'
    },
    contention: {
      title: 'Experimento 3: Contención (2 usuarios, 1 UTXO compartido)',
      desc: 'Bob y Carol quieren interactuar en el mismo bloque con un contrato compartido (<code>pool#0</code> con 200 ₳). Observá por qué la concurrencia en eUTXO requiere diseño específico.',
      sql: "-- Contrato Account: ambas txs se ordenan en serie y mutan state.pool_balance secuencialmente.",
      rule: 'En Cardano, dos txs que referencian el mismo UTXO (pool#0) compiten: una entra y crea pool_v2#0; la segunda falla y debe reconstruirse con el nuevo UTXO.'
    }
  };

  let state = null;
  let completedExps = new Set();
  let onProgressChange = null;

  function initialState(exp) {
    if (exp === 'contention') {
      return {
        exp,
        stepDone: false,
        nonceAlice: 0,
        accounts: [
          { id: 'Pool / Contrato', balance: 200, lastOp: 'Estado inicial', flash: '' },
          { id: 'Bob', balance: 50, lastOp: 'Saldo inicial', flash: '' },
          { id: 'Carol', balance: 50, lastOp: 'Saldo inicial', flash: '' }
        ],
        utxos: [
          { id: 'pool#0', owner: 'Script Pool', amount: 200, status: 'active' },
          { id: 'txB#0', owner: 'Bob', amount: 50, status: 'active' },
          { id: 'txC#0', owner: 'Carol', amount: 50, status: 'active' }
        ],
        accLog: [{ type: 'info', text: 'Estado listo: Pool con 200 ₳. Bob y Carol enviarán 10 ₳ al mismo tiempo.' }],
        utxoLog: [{ type: 'info', text: 'UTXO set listo: existe un único UTXO compartido pool#0 (200 ₳).' }]
      };
    }

    return {
      exp,
      stepDone: false,
      nonceAlice: 0,
      accounts: [
        { id: 'Alice', balance: 100, lastOp: 'Saldo inicial', flash: '' },
        { id: 'Bob', balance: 20, lastOp: 'Saldo inicial', flash: '' },
        { id: 'Carol', balance: 0, lastOp: 'Saldo inicial', flash: '' }
      ],
      utxos: [
        { id: 'tx0#0', owner: 'Alice', amount: 100, status: 'active' },
        { id: 'tx0#1', owner: 'Bob', amount: 20, status: 'active' }
      ],
      accLog: [{ type: 'info', text: 'Estado inicial cargado en tabla de cuentas.' }],
      utxoLog: [{ type: 'info', text: 'UTXO set inicial: Alice posee 1 billete digital (tx0#0) de 100 ₳.' }]
    };
  }

  function fmt(n) {
    return `${n.toFixed(2)} ₳`;
  }

  function markExpDone(exp) {
    completedExps.add(exp);
    renderTakeaways();
    if (typeof onProgressChange === 'function') {
      onProgressChange(completedExps.size === 3, Array.from(completedExps));
    }
  }

  function runTransfer() {
    if (state.stepDone) return;
    state.stepDone = true;
    state.nonceAlice += 1;

    // Modelo Cuentas
    state.accounts[0].balance -= 25;
    state.accounts[0].lastOp = '-25.00 ₳ (UPDATE)';
    state.accounts[0].flash = 'flash-ok';
    state.accounts[1].balance += 25;
    state.accounts[1].lastOp = '+25.00 ₳ (UPDATE)';
    state.accounts[1].flash = 'flash-ok';
    state.accLog.unshift({
      type: 'ok',
      text: 'Tx ejecutada: se restó 25 ₳ a Alice y se sumó 25 ₳ a Bob en el estado global.'
    });

    // Modelo eUTXO
    state.utxos[0].status = 'spent';
    state.utxos.push(
      { id: 'tx1#0', owner: 'Bob', amount: 25, status: 'new' },
      { id: 'tx1#1', owner: 'Alice (Cambio)', amount: +(100 - 25 - FEE).toFixed(2), status: 'new' }
    );
    state.utxoLog.unshift({
      type: 'ok',
      text: `Tx1 confirmada: tx0#0 fue consumido. Nacieron tx1#0 (25 ₳ Bob) y tx1#1 (74.83 ₳ cambio Alice). Fee: ${FEE} ₳.`
    });

    markExpDone('transfer');
    render();
  }

  function runDoubleSpend() {
    if (state.stepDone) return;
    state.stepDone = true;
    state.nonceAlice += 1;

    // Cuentas: Tx1 pasa, Tx2 falla
    state.accounts[0].balance -= 60;
    state.accounts[0].lastOp = '-60.00 ₳ (Tx1 OK / Tx2 ERR)';
    state.accounts[0].flash = 'flash-err';
    state.accounts[1].balance += 60;
    state.accounts[1].lastOp = '+60.00 ₳ (Tx1 OK)';
    state.accounts[1].flash = 'flash-ok';
    state.accounts[2].lastOp = '0.00 ₳ (Tx2 rechazada)';
    state.accounts[2].flash = 'flash-err';

    state.accLog.unshift(
      { type: 'err', text: 'Tx2 (60 ₳ a Carol) RECHAZADA: saldo restante de Alice es 40 ₳ (o nonce repetido).' },
      { type: 'ok', text: 'Tx1 (60 ₳ a Bob) ACEPTADA: saldo Alice 100 → 40 ₳.' }
    );

    // eUTXO: Tx1 consume tx0#0, Tx2 apunta al mismo tx0#0 -> BadInputsUTxO
    state.utxos[0].status = 'spent';
    state.utxos.push(
      { id: 'tx1#0', owner: 'Bob', amount: 60, status: 'new' },
      { id: 'tx1#1', owner: 'Alice (Cambio)', amount: +(100 - 60 - FEE).toFixed(2), status: 'new' }
    );

    state.utxoLog.unshift(
      { type: 'err', text: 'Tx2 (60 ₳ a Carol usando tx0#0) RECHAZADA: Error BadInputsUTxO — tx0#0 ya fue gastado y no existe.' },
      { type: 'ok', text: 'Tx1 (60 ₳ a Bob usando tx0#0) ACEPTADA: tx0#0 destruido, creados tx1#0 y tx1#1.' }
    );

    markExpDone('double-spend');
    render();
  }

  function runContention() {
    if (state.stepDone) return;
    state.stepDone = true;

    // Cuentas: ambas se procesan en secuencia
    state.accounts[0].balance += 20;
    state.accounts[0].lastOp = '+10 (Bob) y +10 (Carol) en serie';
    state.accounts[0].flash = 'flash-ok';
    state.accounts[1].balance -= 10;
    state.accounts[1].lastOp = '-10.00 ₳ (Tx Bob OK)';
    state.accounts[1].flash = 'flash-ok';
    state.accounts[2].balance -= 10;
    state.accounts[2].lastOp = '-10.00 ₳ (Tx Carol OK)';
    state.accounts[2].flash = 'flash-ok';

    state.accLog.unshift(
      { type: 'ok', text: 'Tx Carol (+10 ₳ al Pool) ACEPTADA secuencialmente: Pool = 220 ₳.' },
      { type: 'ok', text: 'Tx Bob (+10 ₳ al Pool) ACEPTADA primero: Pool = 210 ₳.' }
    );

    // eUTXO: Bob gana pool#0, Carol colisiona
    state.utxos[0].status = 'spent';
    state.utxos[1].status = 'spent';
    state.utxos.push(
      { id: 'pool_v2#0', owner: 'Script Pool (nuevo)', amount: 210, status: 'new' },
      { id: 'txB2#1', owner: 'Bob (Cambio)', amount: +(50 - 10 - FEE).toFixed(2), status: 'new' }
    );

    state.utxoLog.unshift(
      { type: 'warn', text: 'Tx Carol RECHAZADA (Contención): intentó consumir pool#0, pero Bob ya lo gastó. Carol debe reconstruir su tx apuntando a pool_v2#0.' },
      { type: 'ok', text: 'Tx Bob ACEPTADA: consumió pool#0 + txB#0 y creó pool_v2#0 (210 ₳).' }
    );

    markExpDone('contention');
    render();
  }

  /**
   * Transacciones del experimento actual para el diagrama de entradas y salidas.
   * @returns {object[]} modelos TxFlowModel (ver tx-flow.js)
   */
  function flowModels() {
    const done = state.stepDone;
    const born = done ? 'UTXO nuevo' : 'Se creará';
    const spent = done ? 'Consumida' : 'Disponible';
    const accepted = { status: done ? 'accepted' : 'pending', statusLabel: done ? 'Aplicada ✓' : 'Sin ejecutar' };
    const rejected = { status: done ? 'rejected' : 'pending', statusLabel: done ? 'Rechazada ✗' : 'Sin ejecutar' };
    const change = (total, sent) => +(total - sent - FEE).toFixed(2);

    if (state.exp === 'transfer') {
      return [
        {
          ...accepted,
          title: 'Tx1: Alice paga 25 ₳ a Bob',
          inputs: [{ id: 'tx0#0', owner: 'Alice', ada: 100, state: spent }],
          outputs: [
            { id: 'tx1#0', owner: 'Bob', ada: 25, state: born },
            { id: 'tx1#1', owner: 'Cambio de Alice', ada: change(100, 25), state: born, kind: 'change' }
          ],
          fee: FEE,
          note: 'El UTXO de Bob <code>tx0#1</code> (20 ₳) no participa: sigue igual antes y después.'
        }
      ];
    }

    if (state.exp === 'double-spend') {
      return [
        {
          ...accepted,
          title: 'Tx1: Alice paga 60 ₳ a Bob',
          inputs: [{ id: 'tx0#0', owner: 'Alice', ada: 100, state: spent }],
          outputs: [
            { id: 'tx1#0', owner: 'Bob', ada: 60, state: born },
            { id: 'tx1#1', owner: 'Cambio de Alice', ada: change(100, 60), state: born, kind: 'change' }
          ],
          fee: FEE
        },
        {
          ...rejected,
          title: 'Tx2: Alice paga 60 ₳ a Carol',
          inputs: [{ id: 'tx0#0', owner: 'Alice', ada: 100, state: done ? 'Ya consumida por Tx1' : 'Disponible' }],
          outputs: [
            { id: 'tx2#0', owner: 'Carol', ada: 60, state: done ? 'No se crea' : 'Se creará' },
            { id: 'tx2#1', owner: 'Cambio de Alice', ada: change(100, 60), state: done ? 'No se crea' : 'Se creará', kind: 'change' }
          ],
          fee: FEE,
          note: 'Las dos transacciones apuntan a la misma entrada, <code>tx0#0</code>: solo una puede consumirla.'
        }
      ];
    }

    return [
      {
        ...accepted,
        title: 'Tx de Bob: suma 10 ₳ al pool',
        inputs: [
          { id: 'pool#0', owner: 'Script Pool', ada: 200, state: spent },
          { id: 'txB#0', owner: 'Bob', ada: 50, state: spent }
        ],
        outputs: [
          { id: 'pool_v2#0', owner: 'Script Pool', ada: 210, state: born },
          { id: 'txB2#1', owner: 'Cambio de Bob', ada: change(50, 10), state: born, kind: 'change' }
        ],
        fee: FEE
      },
      {
        ...rejected,
        title: 'Tx de Carol: suma 10 ₳ al pool',
        inputs: [
          { id: 'pool#0', owner: 'Script Pool', ada: 200, state: done ? 'Ya consumida por Bob' : 'Disponible' },
          { id: 'txC#0', owner: 'Carol', ada: 50, state: done ? 'Sigue disponible' : 'Disponible' }
        ],
        outputs: [
          { id: 'txC2#0', owner: 'Script Pool', ada: 210, state: done ? 'No se crea' : 'Se creará' },
          { id: 'txC2#1', owner: 'Cambio de Carol', ada: change(50, 10), state: done ? 'No se crea' : 'Se creará', kind: 'change' }
        ],
        fee: FEE,
        note: 'Carol conserva sus 50 ₳ y puede armar otra transacción que use <code>pool_v2#0</code>.'
      }
    ];
  }

  function flowStatusText() {
    if (!state.stepDone) return 'Transacción preparada. Ejecutá el experimento para ver qué entrada se consume.';
    if (state.exp === 'transfer') return 'Se consumió tx0#0 y nacieron dos UTXOs: 25 ₳ para Bob y 74.83 ₳ de cambio para Alice. La comisión fue de 0.17 ₳.';
    if (state.exp === 'double-spend') return 'Tx1 consumió tx0#0. Tx2 fue rechazada porque esa entrada ya no existe.';
    return 'La transacción de Bob consumió pool#0. La de Carol fue rechazada y sus 50 ₳ siguen disponibles.';
  }

  function renderControls() {
    const container = document.getElementById('m1a-controls');
    if (state.exp === 'transfer') {
      container.innerHTML = `
        <button id="m1a-run" class="btn btn-primary" type="button" ${state.stepDone ? 'disabled' : ''}>
          ▶ Ejecutar transferencia (25 ₳)
        </button>
      `;
      document.getElementById('m1a-run').addEventListener('click', runTransfer);
    } else if (state.exp === 'double-spend') {
      container.innerHTML = `
        <button id="m1a-run" class="btn btn-danger" type="button" ${state.stepDone ? 'disabled' : ''}>
          ⚡ Intentar gastar tx0#0 dos veces
        </button>
      `;
      document.getElementById('m1a-run').addEventListener('click', runDoubleSpend);
    } else {
      container.innerHTML = `
        <button id="m1a-run" class="btn btn-primary" type="button" ${state.stepDone ? 'disabled' : ''}>
          ⚔ Enviar Tx Bob y Tx Carol al mismo bloque
        </button>
      `;
      document.getElementById('m1a-run').addEventListener('click', runContention);
    }
  }

  function renderTakeaways() {
    const count = completedExps.size;
    const badge = document.getElementById('m1a-exp-progress');
    badge.textContent = `${count} / 3 experimentos probados`;
    badge.className = count === 3 ? 'badge badge-ok' : 'badge';

    ['transfer', 'double-spend', 'contention'].forEach((key) => {
      const li = document.getElementById(`m1a-check-${key}`);
      const done = completedExps.has(key);
      li.classList.toggle('done', done);
      li.querySelector('.status-icon').textContent = done ? '✓' : '○';
    });
  }

  function render() {
    const meta = EXPERIMENTS[state.exp];
    document.getElementById('m1a-exp-title').textContent = meta.title;
    document.getElementById('m1a-exp-desc').innerHTML = meta.desc;
    document.getElementById('m1a-acc-sql').textContent = meta.sql;
    document.getElementById('m1a-utxo-rule').textContent = meta.rule;
    document.getElementById('m1a-acc-nonce').textContent =
      state.exp === 'contention' ? 'Bloque #1042' : `Nonce Alice: ${state.nonceAlice}`;

    const activeUtxos = state.utxos.filter((u) => u.status !== 'spent').length;
    document.getElementById('m1a-utxo-count').textContent = `UTXOs activos: ${activeUtxos}`;

    // Tabla de cuentas
    const tbody = document.getElementById('m1a-acc-tbody');
    tbody.innerHTML = state.accounts
      .map(
        (acc) => `
        <tr class="${acc.flash}">
          <td><strong>${acc.id}</strong></td>
          <td class="mono">${fmt(acc.balance)}</td>
          <td>${acc.lastOp}</td>
        </tr>`
      )
      .join('');

    // Tablero UTXO
    const board = document.getElementById('m1a-utxo-board');
    board.innerHTML = state.utxos
      .map((u) => {
        const cls = u.status === 'spent' ? 'spent' : u.status === 'new' ? 'new-born' : '';
        const label =
          u.status === 'spent' ? 'Consumido' : u.status === 'new' ? 'Nuevo Output' : 'UTXO Activo';
        return `
          <div class="utxo-card ${cls}">
            <div class="utxo-top">
              <span>${u.id}</span>
            </div>
            <div class="utxo-owner">${u.owner}</div>
            <div class="utxo-amount">${fmt(u.amount)}</div>
            <span class="utxo-state">${label}</span>
          </div>`;
      })
      .join('');

    window.CardanoHub.TxFlow.render(document.getElementById('m1a-flow'), flowModels());
    document.getElementById('m1a-flow-status').textContent = flowStatusText();

    // Logs
    document.getElementById('m1a-acc-log').innerHTML = state.accLog
      .map((l) => `<div class="log-entry ${l.type}">${l.text}</div>`)
      .join('');

    document.getElementById('m1a-utxo-log').innerHTML = state.utxoLog
      .map((l) => `<div class="log-entry ${l.type}">${l.text}</div>`)
      .join('');

    renderControls();
    renderTakeaways();
  }

  function switchExperiment(exp) {
    document.querySelectorAll('.exp-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.exp === exp);
    });
    state = initialState(exp);
    render();
  }

  function init(savedExps, progressCallback) {
    onProgressChange = progressCallback;
    completedExps = new Set(Array.isArray(savedExps) ? savedExps : []);

    document.querySelectorAll('.exp-pill').forEach((btn) => {
      btn.addEventListener('click', () => switchExperiment(btn.dataset.exp));
    });

    document.getElementById('m1a-reset').addEventListener('click', () => {
      state = initialState(state.exp);
      render();
    });

    state = initialState('transfer');
    render();
  }

  function resetProgress() {
    completedExps.clear();
    renderTakeaways();
  }

  return { init, resetProgress };
})();
