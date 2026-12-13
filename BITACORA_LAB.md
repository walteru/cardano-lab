# Bitácora del laboratorio: Cardano en una Devnet local

Cinco experimentos hechos a mano con `cardano-cli` sobre una blockchain Cardano local: levantar la red, explorar el ledger, transferir ADA, intentar un doble gasto y ubicar el pago en un bloque. Los resultados son los observados en diciembre de 2026. Si los repetís, los números y hashes de los bloques serán distintos; el identificador de la transacción solo coincide si su cuerpo es idéntico.

> Todo ocurre en una red privada de prueba. Las cuentas son las predeterminadas de Yaci DevKit y sus claves son de conocimiento público: nunca les envíes ADA real ni las uses en otra red.

## Entorno

| Componente | Versión |
|---|---|
| Yaci DevKit | 0.12.0 |
| cardano-cli | 11.0.0.0 |
| Docker / Docker Compose | 29.9.3 / v5.7.1 |

Con la Devnet activa, los dos contenedores usaron cerca de 1 GiB de RAM.

### Instalación

```bash
curl -fL -o yaci-devkit-0.12.0.zip \
  https://github.com/bloxbean/yaci-devkit/releases/download/v0.12.0/yaci-devkit-0.12.0.zip
unzip yaci-devkit-0.12.0.zip -d yaci-devkit
cd yaci-devkit/yaci-devkit-0.12.0
./bin/devkit.sh start
```

Dentro de Yaci CLI, la red se crea con:

```text
create-node -o --start
```

La opción `-o` sobrescribe una red existente: usala solo la primera vez o cuando quieras empezar de cero.

### Arquitectura

```mermaid
flowchart TD
    APP[Aplicación / SDK local] --> STORE[Yaci Store REST :8080]
    APP --> SUBMIT[Submit API :8090]
    APP --> WALLET[Wallet demo :10000]
    CLI[cardano-cli] --> SOCK[Unix socket node.sock]
    STORE <--> SOCK
    SUBMIT --> SOCK
    SOCK <--> NODE[Cardano Node]
    VIEW[Yaci Viewer :5173] --> STORE
```

El nodo que produce los bloques es un `cardano-node` real, no un emulador.

| Puerto | Uso |
|---|---|
| 8080 | Yaci Store: API REST compatible con Blockfrost, en `/api/v1/` |
| 8090 | Cardano Submit API |
| 5173 | Yaci Viewer, el explorador web |
| 10000 | Administración y wallet demo |
| 3001 | Comunicación entre nodos |

### Parámetros de la red

| Parámetro | Valor |
|---|---|
| Protocol Magic | 42 |
| Era | Conway |
| Duración de slot / bloque | 1 segundo / 1 segundo |
| Epoch | 600 slots (10 minutos) |
| `txFeeFixed` | 155381 lovelace |
| `txFeePerByte` | 44 lovelace |
| `maxTxSize` | 16384 bytes |
| `collateralPercentage` | 150 |

## Preparar la terminal

```bash
cardano() {
    docker exec node1-yaci-cli-1 /app/cardano-bin/cardano-cli "$@"
}
SOCKET="/clusters/nodes/default/node/node.sock"
MAGIC=42
LAB="/clusters/lab/experiment-01"
ALICE="addr_test1qryvgass5dsrf2kxl3vgfz76uhp83kv5lagzcp29tcana68ca5aqa6swlq6llfamln09tal7n5kvt4275ckwedpt4v7q48uhex"
BOB="addr_test1qpqy3lufef8c3en9nrnzp2svwy5vy9zangvp46dy4qw23clgfxhn3pqv243d6wptud7fuaj5tjqer7wc7m036gx0emsqaqa8te"

docker exec node1-yaci-cli-1 mkdir -p "$LAB"
```

`LAB` es una carpeta dentro del contenedor, no de tu máquina.

## Experimento 1: levantar la blockchain

```bash
cardano --version
cardano query tip --testnet-magic "$MAGIC" --socket-path "$SOCKET"
```

`query tip` mostró la era Conway y `syncProgress: 100.00`. Al repetirlo, la altura y el slot avanzan: la red está produciendo bloques.

## Experimento 2: explorar el ledger

Yaci trae 20 cuentas de desarrollo derivadas de una misma raíz; `default-addresses` las lista. Usamos dos:

| Nombre | Cuenta | Ruta de derivación |
|---|---|---|
| Alice | #0 | `m/1852'/1815'/0'/0/0` |
| Bob | #1 | `m/1852'/1815'/1'/0/0` |

Consultamos lo mismo por dos caminos, el nodo y el indexador:

```bash
cardano query utxo --address "$ALICE" --testnet-magic "$MAGIC" --socket-path "$SOCKET"
curl -fsS "http://localhost:8080/api/v1/addresses/${ALICE}/utxos" | jq
```

Ambos coincidieron: Alice y Bob tenían **un único UTXO de 10.000 ADA** cada uno, creado en el génesis. No hay un campo "saldo" en ningún lado: el saldo es la suma de los UTXOs de la dirección.

### Obtener la clave de Alice

Para firmar hace falta su clave. `cardano-cli` 11 puede derivarla de la frase de desarrollo que muestra Yaci:

```bash
docker exec -it node1-yaci-cli-1 /app/cardano-bin/cardano-cli key derive-from-mnemonic \
  --key-output-text-envelope --account-number 0 --payment-key-with-number 0 \
  --mnemonic-from-interactive-prompt --signing-key-file "$LAB/alice.skey"
# Ingresá la frase y después Enter en una línea vacía.

cardano key verification-key --signing-key-file "$LAB/alice.skey" --verification-key-file "$LAB/alice.vkey"
cardano address key-hash --payment-verification-key-file "$LAB/alice.vkey"
```

Para comprobar que es la clave correcta, el hash tiene que coincidir con la credencial de pago de la dirección:

```bash
cardano address info --address "$ALICE" | jq -r '.base16[2:58]'
```

## Experimento 3: transferir 100 ADA

El ciclo completo es consultar, construir, inspeccionar, firmar, enviar y volver a consultar.

```bash
# El UTXO de Alice que se va a gastar: reemplazalo por el que te devolvió la consulta
TX_IN="<txHash>#<índice>"

# Construir: calcula la comisión y el cambio
cardano conway transaction build --tx-in "$TX_IN" --tx-out "$BOB+100000000" \
  --change-address "$ALICE" --testnet-magic "$MAGIC" --socket-path "$SOCKET" --out-file "$LAB/tx.body"

# Inspeccionar antes de firmar
cardano debug transaction view --tx-body-file "$LAB/tx.body"
cardano conway transaction txid --tx-body-file "$LAB/tx.body"

# Firmar
cardano conway transaction sign --tx-body-file "$LAB/tx.body" --signing-key-file "$LAB/alice.skey" \
  --testnet-magic "$MAGIC" --out-file "$LAB/tx.signed"
cardano conway transaction txid --tx-file "$LAB/tx.signed"

# Enviar
cardano conway transaction submit --tx-file "$LAB/tx.signed" --testnet-magic "$MAGIC" --socket-path "$SOCKET"
```

Resultado de la transacción `d7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19`:

| Concepto | Lovelace | ADA |
|---|---:|---:|
| Input de Alice | 10000000000 | 10.000 |
| Output #0 para Bob | 100000000 | 100 |
| Output #1, cambio para Alice | 9899827283 | 9.899,827283 |
| Comisión | 172717 | 0,172717 |

Qué muestra:

- **El valor se conserva:** input = outputs + comisión, hasta el último lovelace.
- **Un UTXO se gasta entero:** para enviar 100 ADA se consumieron los 10.000 y volvió un cambio.
- **Firmar no cambia el ID:** el identificador depende del cuerpo de la transacción, no de la firma.
- **La comisión depende del tamaño, no del monto.** La transacción firmada ocupó 294 bytes, con un mínimo de 155381 + 44 × 294 = 168317 lovelace. Se cobraron 4400 más y no investigamos por qué.

Los UTXOs quedaron así:

| Cuenta | UTXO | Lovelace |
|---|---|---:|
| Alice | `d7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19#1` | 9899827283 |
| Bob | `d7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19#0` | 100000000 |
| Bob | `dc0d0d0a13e683e443c575147ec12136e5ac6a4f994cd4189d4d25bed541c44d#0` | 10000000000 |

Bob no tiene "10.100 ADA" en un solo lugar: tiene dos UTXOs.

## Experimento 4: intentar un doble gasto

Enviamos otra vez el mismo archivo `tx.signed`, con su firma válida:

```bash
cardano conway transaction submit --tx-file "$LAB/tx.signed" --testnet-magic "$MAGIC" --socket-path "$SOCKET"
```

El nodo lo rechazó:

```text
ShelleyTxValidationError ShelleyBasedEraConway
ConwayApplyTxError (ConwayMempoolFailure
"All inputs are spent. Transaction has probably already been included" :| [])
```

**Una firma válida no alcanza si el input ya se gastó.** Esto también explica la concurrencia en Cardano: si dos transacciones compiten por el mismo UTXO, solo una puede confirmarse. Por eso conviene diseñar las dApps con UTXOs independientes por operación.

## Experimento 5: encontrar el pago en un bloque

El 13 de diciembre de 2026 repetimos el experimento 3 en una Devnet nueva, con la misma versión de Yaci DevKit. La transacción tuvo **el mismo identificador** (`d7c44c23…bf19`): usó el mismo UTXO del génesis, las mismas salidas y la misma comisión, así que el cuerpo era idéntico.

```bash
API="http://localhost:8080/api/v1"
TX="d7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19"

# ¿En qué bloque quedó el pago?
N=$(curl -fsS "$API/txs/$TX" | jq .block_height)

# Ese bloque, dos anteriores y dos posteriores (esperá unos segundos a que se produzcan)
for i in $(seq $((N - 2)) $((N + 2))); do
    curl -fsS "$API/blocks/$i" | jq -c '{number, slot, epoch, hash, previous_block, block_body_hash, tx_count, size}'
done

# Entradas, salidas y comisión del pago
curl -fsS "$API/txs/$TX" | jq '{hash, block_height, fees, inputs, outputs}'
```

| Bloque | Slot | Transacciones | Hash | Anterior |
|---|---|---:|---|---|
| 94 | 1886 | 0 | `0d088edb6b06eb885d01738b9dd336c5ced723cf2c22a7126cf0ae13c8c44454` | `71efb044bc9a13a75074929c650b7fa6f643dde55b69af509e51f0a092ecc750` |
| 95 | 1887 | 1 | `1831e11a9d7e4aa0f4045aa11c8857be1efab65aae74acf0ef76af29dc6d58fe` | `0d088edb6b06eb885d01738b9dd336c5ced723cf2c22a7126cf0ae13c8c44454` |
| 96 | 1888 | 0 | `07836f7b834cd6fbd51de18db2584008a6f0bf89106afd3423b70d0522f74758` | `1831e11a9d7e4aa0f4045aa11c8857be1efab65aae74acf0ef76af29dc6d58fe` |

**Cada bloque guarda el hash del anterior.** El pago está en el cuerpo del 95, y los bloques vacíos que siguen también le suman confirmaciones.

Los bloques 93 a 97 son la captura que usa el visor 4A del hub, en [`hub-cardano/js/captura-devnet.js`](hub-cardano/js/captura-devnet.js).

## Problemas que encontramos

- **`./bin/devkit.sh cli --version` falla.** El script agrega `--testnet-magic` a cualquier comando. Se evita llamando al binario con `docker exec`, como hace la función `cardano` de arriba.
- **`cardano conway transaction view` no sirve en esta versión.** Usá `cardano debug transaction view`.
- **Las claves de `utxo-keys/` no son las de Alice.** Son claves de génesis con otros hashes. La de Alice se deriva de la frase, como en el experimento 2.

## Referencias

- [Yaci DevKit](https://devkit.yaci.xyz/) y su [repositorio](https://github.com/bloxbean/yaci-devkit)
- [cardano-cli](https://github.com/IntersectMBO/cardano-cli)
- [MeshJS](https://meshjs.dev/)
- [Aiken](https://aiken-lang.org/)
- [CIP-30: API de wallets](https://cips.cardano.org/cip/CIP-0030)
