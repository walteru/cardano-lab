window.CardanoHub = window.CardanoHub || {};

window.CardanoHub.Mod2B = (function () {
  const LAYERS = {
    wallet: {
      title: '1. Frontend + Wallet (CIP-30)',
      zone: 'Off-Chain · Cliente',
      role: 'Interfaz del usuario y custodia de claves privadas. La wallet expone una API estándar (CIP-30) para leer la dirección del usuario y firmar transacciones sin revelar jamás la clave privada.',
      responsibilities: [
        'Conectar identidad del usuario (dirección bech32).',
        'Firmar el hash del TxBody (generar Witness Ed25519).',
        'Mostrar resumen legible antes de aprobar.'
      ],
      backendAnalogy: 'Frontend (SPA) + Proveedor de Auth/Identidad (OAuth / llave SSH local).',
      labTool: 'Wallet Demo Yaci (:10000/wallet) o Eternl / Lace en navegador.'
    },
    builder: {
      title: '2. Tx Builder (Código Off-Chain)',
      zone: 'Off-Chain · Lógica de aplicación',
      role: 'Es donde vive la mayor parte del código de una dApp. Selecciona qué UTXOs usar como inputs, construye los outputs, adjunta el Datum o Redeemer, calcula el fee exacto y balancea el cambio.',
      responsibilities: [
        'Elegir UTXOs de entrada (coin selection) y collateral.',
        'Armar Datum (al bloquear) o Redeemer (al desbloquear).',
        'Evaluar costos de ejecución (ExUnits) y balancear la tx.'
      ],
      backendAnalogy: 'Capa de Servicio / Command Handler en Symfony o PHP que arma una operación atómica antes de enviarla a la DB.',
      labTool: 'TypeScript + MeshJS / Lucid / Evolution SDK, o cardano-cli.'
    },
    indexer: {
      title: '3. Indexador / Provider (Lectura)',
      zone: 'Off-Chain · Consultas',
      role: 'El nodo Cardano no tiene consultas SQL ni índices por dirección. El indexador lee los bloques en tiempo real y expone endpoints REST rápidos para consultar UTXOs, Datums, historial y parámetros del protocolo.',
      responsibilities: [
        'Responder "qué UTXOs están en la dirección del script".',
        'Entregar parámetros del protocolo (fee A/B, cost models).',
        'Proveer historial de transacciones y bloques.'
      ],
      backendAnalogy: 'Read Replica / Elasticsearch / API REST de solo lectura (CQRS Query side).',
      labTool: 'Yaci Store REST en http://localhost:8080/api/v1/ (o Blockfrost / Kupo).'
    },
    node: {
      title: '4. Cardano Node + Ledger',
      zone: 'Red · Consenso Ouroboros',
      role: 'Recibe la transacción CBOR firmada, valida reglas estructurales (Phase-1: firmas, inputs existentes, conservación de valor, min-ADA) y dispara la máquina virtual de scripts (Phase-2) antes de incluirla en un bloque.',
      responsibilities: [
        'Verificar que los inputs no hayan sido gastados (anti doble gasto).',
        'Validar firmas criptográficas y ecuación Inputs = Outputs + Fee.',
        'Ejecutar validadores on-chain y propagar el bloque.'
      ],
      backendAnalogy: 'Motor transaccional de base de datos + consenso distribuido que garantiza ACID global.',
      labTool: 'cardano-node (Haskell) dentro de yaci-devkit + Submit API (:8090).'
    },
    validator: {
      title: '5. Validador On-Chain (Aiken / Plutus)',
      zone: 'On-Chain · Reglas inmutables',
      role: 'Código compilado a UPLC cuyo hash define la dirección del script. Solo se ejecuta cuando alguien intenta GASTAR un UTXO bloqueado en esa dirección. No guarda variables globales ni hace llamadas HTTP: únicamente devuelve True o False.',
      responsibilities: [
        'Inspeccionar (Datum, Redeemer, ScriptContext) de forma pura.',
        'Garantizar invariantes de seguridad (firmas, plazos, montos).',
        'Rechazar cualquier transacción que viole las reglas del protocolo.'
      ],
      backendAnalogy: 'CHECK Constraint / Trigger puro y determinístico que solo puede aprobar o abortar un COMMIT.',
      labTool: 'Aiken (on-chain/ en tu proyecto my-protocol) compilado a plutus.json.'
    }
  };

  const FLOWS = {
    lock: {
      title: 'Flujo 1: Lock (Alice deposita 100 ₳ en el Escrow)',
      desc: '<strong>Clave fundamental de eUTXO:</strong> al enviar fondos a una dirección de script, el <strong>Validador On-Chain NO se ejecuta</strong>. Solo se crea un UTXO común en esa dirección con el Inline Datum adjunto.',
      highlighted: ['wallet', 'builder', 'indexer', 'node'],
      skipped: ['validator'],
      focusLayer: 'validator'
    },
    unlock: {
      title: 'Flujo 2: Unlock (Bob reclama los 100 ₳ del Escrow)',
      desc: 'Ahora sí intervienen <strong>todas las capas</strong>: el Indexador encuentra <code>escrow#0</code>, el Tx Builder adjunta el <code>Redeemer</code> + <code>Collateral</code> + <code>validity_range</code>, la Wallet firma y el Nodo ejecuta el <strong>Validador On-Chain</strong> para aprobar el gasto.',
      highlighted: ['wallet', 'builder', 'indexer', 'node', 'validator'],
      skipped: [],
      focusLayer: 'validator'
    }
  };

  const QUIZ = [
    {
      id: 'q1',
      question: 'Buscar qué UTXOs tiene disponibles Alice y elegir cuáles usar para pagar.',
      answer: 'off',
      okText: '¡Exacto! Consultar UTXOs (Indexador) y elegir inputs (Tx Builder) siempre ocurre Off-Chain.',
      errText: 'No: el validador On-Chain no puede buscar UTXOs ni armar transacciones; solo valida la tx ya construida.'
    },
    {
      id: 'q2',
      question: 'Exigir que los 100 ₳ del Escrow solo puedan gastarse si firma Bob y pasó el deadline_slot.',
      answer: 'on',
      okText: '¡Correcto! Las reglas de seguridad que nadie puede saltear deben vivir en el Validador On-Chain.',
      errText: 'Cuidado: si esta regla solo estuviera Off-Chain, cualquiera podría armar otra tx manual y robar los fondos.'
    },
    {
      id: 'q3',
      question: 'Calcular el fee exacto en lovelace y generar el output de cambio hacia la wallet del usuario.',
      answer: 'off',
      okText: '¡Bien! El Tx Builder calcula el fee y construye el cambio Off-Chain; el nodo luego verifica la igualdad.',
      errText: 'No: un validador On-Chain no construye ni modifica outputs; eso lo hace el código Off-Chain.'
    },
    {
      id: 'q4',
      question: 'Garantizar que en un ArbiterRelease los fondos lleguen a la dirección de Bob y no a un atacante.',
      answer: 'on',
      okText: '¡Exacto! Verificar tx.outputs dentro del Validador On-Chain impide que alguien desvíe los fondos.',
      errText: 'Peligro: verificar el destinatario del output debe hacerse On-Chain, inspeccionando tx.outputs.'
    }
  ];

  let activeLayer = 'wallet';
  let activeFlow = null;
  let quizAnswers = {};
  let onProgressChange = null;

  function renderLayerDetail() {
    const data = LAYERS[activeLayer];
    const container = document.getElementById('m2b-layer-detail');
    container.innerHTML = `
      <div class="detail-box">
        <span class="tag ${data.zone.startsWith('On') ? 'tag-output' : 'tag-account'}">${data.zone}</span>
        <h4>${data.title}</h4>
        <p>${data.role}</p>
        <ul>
          ${data.responsibilities.map((r) => `<li>${r}</li>`).join('')}
        </ul>
      </div>
      <div class="detail-box">
        <h4>Puente con Backend tradicional</h4>
        <p>${data.backendAnalogy}</p>
        <h4 style="margin-top: 12px;">En tu laboratorio Cardano</h4>
        <p class="mono" style="font-size: 12px; color: var(--text);">${data.labTool}</p>
      </div>
    `;
  }

  function renderNodes() {
    document.querySelectorAll('#m2b-arch-nodes .arch-node').forEach((node) => {
      const layer = node.dataset.layer;
      node.classList.toggle('active', layer === activeLayer);

      if (activeFlow) {
        const flow = FLOWS[activeFlow];
        node.classList.toggle('flow-highlight', flow.highlighted.includes(layer));
        node.classList.toggle('flow-skipped', flow.skipped.includes(layer));
      } else {
        node.classList.remove('flow-highlight', 'flow-skipped');
      }
    });
  }

  function renderQuiz() {
    const list = document.getElementById('m2b-quiz-list');
    let correctCount = 0;

    list.innerHTML = QUIZ.map((item) => {
      const chosen = quizAnswers[item.id];
      const isCorrect = chosen === item.answer;
      if (isCorrect) correctCount += 1;

      const feedback = chosen
        ? `<div class="quiz-feedback ${isCorrect ? 'ok' : 'err'}">${isCorrect ? '✓ ' + item.okText : '✗ ' + item.errText}</div>`
        : '';

      return `
        <div class="quiz-item">
          <div class="quiz-top">
            <span class="quiz-question">${item.question}</span>
            <div class="quiz-actions">
              <button type="button" class="btn btn-sm ${chosen === 'off' ? 'btn-primary' : 'btn-secondary'}" data-qid="${item.id}" data-ans="off">Off-Chain</button>
              <button type="button" class="btn btn-sm ${chosen === 'on' ? 'btn-primary' : 'btn-secondary'}" data-qid="${item.id}" data-ans="on">On-Chain</button>
            </div>
          </div>
          ${feedback}
        </div>
      `;
    }).join('');

    list.querySelectorAll('button[data-qid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        quizAnswers[btn.dataset.qid] = btn.dataset.ans;
        renderQuiz();
        const allCorrect = QUIZ.every((q) => quizAnswers[q.id] === q.answer);
        if (typeof onProgressChange === 'function') {
          onProgressChange(allCorrect, { ...quizAnswers });
        }
      });
    });

    const badge = document.getElementById('m2b-quiz-progress');
    badge.textContent = `${correctCount} / ${QUIZ.length} aciertos`;
    badge.className = correctCount === QUIZ.length ? 'badge badge-ok' : 'badge';
  }

  function triggerFlow(flowKey) {
    activeFlow = flowKey;
    const flow = FLOWS[flowKey];
    activeLayer = flow.focusLayer;
    document.getElementById('m2b-flow-title').textContent = flow.title;
    document.getElementById('m2b-flow-desc').innerHTML = flow.desc;
    renderNodes();
    renderLayerDetail();
  }

  function resetView() {
    activeFlow = null;
    activeLayer = 'wallet';
    document.getElementById('m2b-flow-title').textContent = 'Exploración libre de capas';
    document.getElementById('m2b-flow-desc').textContent =
      'Hacé clic en cualquier capa del diagrama para ver su responsabilidad y su equivalencia en un backend tradicional (PHP/Symfony/SQL), o trazá un flujo real paso a paso.';
    renderNodes();
    renderLayerDetail();
  }

  function init(savedAnswers, progressCallback) {
    onProgressChange = progressCallback;
    quizAnswers = savedAnswers && typeof savedAnswers === 'object' ? { ...savedAnswers } : {};

    document.querySelectorAll('#m2b-arch-nodes .arch-node').forEach((node) => {
      node.addEventListener('click', () => {
        activeLayer = node.dataset.layer;
        renderNodes();
        renderLayerDetail();
      });
    });

    document.getElementById('m2b-flow-lock').addEventListener('click', () => triggerFlow('lock'));
    document.getElementById('m2b-flow-unlock').addEventListener('click', () => triggerFlow('unlock'));
    document.getElementById('m2b-reset').addEventListener('click', resetView);

    renderNodes();
    renderLayerDetail();
    renderQuiz();
  }

  function resetProgress() {
    quizAnswers = {};
    renderQuiz();
  }

  return { init, resetProgress };
})();
