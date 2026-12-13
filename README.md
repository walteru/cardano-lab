# Cardano Lab

Laboratorio práctico, en español, para **comprender cómo funciona Cardano** antes de meterse con DeFi, dApps y otras soluciones construidas sobre la red. La idea es aprender probando: simulaciones en el navegador, una blockchain local y un smart contract de ejemplo.

## Cardano de un vistazo

**Cardano** es una red pública cuyos nodos mantienen un registro compartido, el *ledger*. En ese registro se pueden seguir pagos en **ADA**, la moneda nativa, y operaciones con activos y contratos inteligentes.

Un **bloque** es una unidad del registro. Tiene un cuerpo que puede contener transacciones y una cabecera que incluye el hash del bloque anterior, su huella digital. Ese enlace permite verificar cómo se encadenan los bloques. Los nodos verifican los bloques y aplican las reglas de Ouroboros para decidir qué cadena seguir. [Nodos y producción de bloques en Cardano Docs](https://docs.cardano.org/about-cardano/learn/cardano-node).

Empezá por la red, abrí un bloque de ejemplo y seguí la transferencia de Alice a Bob. Después podés armar la transacción en el laboratorio y contrastar el ejemplo con el visor de una red local.

- [Hub interactivo con introducción visual y 7 módulos](https://walteru.github.io/cardano-lab/hub-cardano/)
- [Simulación de una transferencia de ADA](https://walteru.github.io/cardano-lab/transferencia-ada.html)

## Qué hay en este repo

| Recurso | Qué es | Qué necesitás |
|---|---|---|
| [`hub-cardano/`](hub-cardano/) | Introducción visual, experimentos de eUTXO, contratos y staking, y visor de bloques | Un navegador |
| [`transferencia-ada.html`](transferencia-ada.html) | Simulación paso a paso de una transferencia de ADA entre Alice y Bob | Un navegador |
| [`my-protocol/`](my-protocol/) | Proyecto de ejemplo (gift card) con validadores en Aiken y código off-chain con MeshJS | Ver su [README](my-protocol/README.md) |
| [`BITACORA_LAB.md`](BITACORA_LAB.md) | Bitácora: cinco experimentos con `cardano-cli` sobre una Devnet local | Docker, si querés repetirlos |

## Empezar

```bash
git clone https://github.com/walteru/cardano-lab.git
cd cardano-lab
python3 -m http.server 8000 --directory hub-cardano
```

Abrí <http://localhost:8000>. El hub es HTML, CSS y JavaScript sin dependencias ni compilación, así que también podés abrir `hub-cardano/index.html` directamente. El progreso se guarda en tu navegador.

## Los 7 módulos

| Módulo | Qué vas a experimentar |
|---|---|
| **1A · Cuentas vs. eUTXO** | Una transferencia, un intento de doble gasto y la contención sobre un UTXO compartido, con el diagrama de entradas y salidas |
| **1B · Anatomía y ciclo de vida** | Armar una transacción: inputs, outputs, fee, min-ADA y su recorrido hasta el bloque |
| **2A · Validador: Datum y Redeemer** | Un escrow que aprueba o rechaza el gasto según firmas, plazos y destinatario |
| **2B · On-chain vs. off-chain** | El recorrido de un depósito y qué hace cada capa de una dApp, con equivalencias para quien viene de backend |
| **3A · Native Assets y NFTs** | Mint, transferencia y burn bajo distintas minting policies |
| **3B · Epochs, staking y casos de uso** | El ciclo de delegación, los turnos de los pools en cada slot y seis patrones reales del ecosistema |
| **4A · Visor de Devnet** | Bloques consecutivos, pagos y UTXOs de una Devnet local, o una captura incluida en el hub |

Leé primero la introducción del hub, donde podés probar qué pasa con un pago cuando la cadena se divide en dos ramas, y después recorré los módulos en orden. El visor 4A también sirve para volver al concepto de bloque con datos de una red local o de una captura de ejemplo.

### Módulo 4A con una Devnet real

El módulo 4A puede leer una Devnet local de [Yaci DevKit](https://github.com/bloxbean/yaci-devkit), que expone su API en `http://localhost:8080/api/v1`. Con la Devnet encendida, levantá el hub en tu máquina como se indica arriba (desde la versión en línea el navegador puede bloquear el acceso a `localhost`) y presioná **Conectar / Actualizar**. Si no tenés una, **Cargar Snapshot Demo** alcanza para recorrer el módulo.

## Alcance

- Es material educativo. Las simulaciones simplifican a propósito: el tamaño en bytes, el min-ADA y las recompensas son aproximados.
- El contrato de `my-protocol/` es un ejemplo sin auditar. No lo uses con fondos reales.
- Las direcciones del laboratorio son las cuentas de prueba públicas de Yaci DevKit. Nunca les envíes ADA real.
