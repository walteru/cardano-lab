window.CardanoHub = window.CardanoHub || {};

// Captura real de una Devnet de Yaci DevKit 0.12.0, tomada el 13/12/2026 con GET /blocks/{n} y GET /txs/{hash}.
// Conserva solo los campos que usa el visor. Procedimiento: BITACORA_LAB.md, experimento 5.
window.CardanoHub.DEVNET_CAPTURE = {
  blocks: [
    {
      number: 93,
      slot: 1885,
      epoch: 3,
      hash: '71efb044bc9a13a75074929c650b7fa6f643dde55b69af509e51f0a092ecc750',
      previous_block: '61b38abdaa62a8a75505edc7d08bcf65c3c75d49777ccfcdf397a83996887183',
      block_body_hash: '29571d16f081709b3c48651860077bebf9340abb3fc7133443c54f1f5a5edcf1',
      tx_count: 0,
      size: 4
    },
    {
      number: 94,
      slot: 1886,
      epoch: 3,
      hash: '0d088edb6b06eb885d01738b9dd336c5ced723cf2c22a7126cf0ae13c8c44454',
      previous_block: '71efb044bc9a13a75074929c650b7fa6f643dde55b69af509e51f0a092ecc750',
      block_body_hash: '29571d16f081709b3c48651860077bebf9340abb3fc7133443c54f1f5a5edcf1',
      tx_count: 0,
      size: 4
    },
    {
      number: 95,
      slot: 1887,
      epoch: 3,
      hash: '1831e11a9d7e4aa0f4045aa11c8857be1efab65aae74acf0ef76af29dc6d58fe',
      previous_block: '0d088edb6b06eb885d01738b9dd336c5ced723cf2c22a7126cf0ae13c8c44454',
      block_body_hash: '8b2cbd427da18fad0ac7c067a95fa1190939efc1093ca8a43be3730306bb33b6',
      tx_count: 1,
      size: 295
    },
    {
      number: 96,
      slot: 1888,
      epoch: 3,
      hash: '07836f7b834cd6fbd51de18db2584008a6f0bf89106afd3423b70d0522f74758',
      previous_block: '1831e11a9d7e4aa0f4045aa11c8857be1efab65aae74acf0ef76af29dc6d58fe',
      block_body_hash: '29571d16f081709b3c48651860077bebf9340abb3fc7133443c54f1f5a5edcf1',
      tx_count: 0,
      size: 4
    },
    {
      number: 97,
      slot: 1889,
      epoch: 3,
      hash: '4882db91c1246eb4ba06d11c9e3bfc4db76536152eac9b576192c28a480501df',
      previous_block: '07836f7b834cd6fbd51de18db2584008a6f0bf89106afd3423b70d0522f74758',
      block_body_hash: '29571d16f081709b3c48651860077bebf9340abb3fc7133443c54f1f5a5edcf1',
      tx_count: 0,
      size: 4
    }
  ],
  txs: [
    {
      hash: 'd7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19',
      block_height: 95,
      fees: 172717,
      inputs: [
        {
          tx_hash: '6d36c0e2f304a5c27b85b3f04e95fc015566d35aef5f061c17c70e3e8b9ee508',
          output_index: 0,
          address: 'addr_test1qryvgass5dsrf2kxl3vgfz76uhp83kv5lagzcp29tcana68ca5aqa6swlq6llfamln09tal7n5kvt4275ckwedpt4v7q48uhex',
          amount: [
            {
              unit: 'lovelace',
              quantity: '10000000000'
            }
          ]
        }
      ],
      outputs: [
        {
          tx_hash: 'd7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19',
          output_index: 0,
          address: 'addr_test1qpqy3lufef8c3en9nrnzp2svwy5vy9zangvp46dy4qw23clgfxhn3pqv243d6wptud7fuaj5tjqer7wc7m036gx0emsqaqa8te',
          amount: [
            {
              unit: 'lovelace',
              quantity: '100000000'
            }
          ]
        },
        {
          tx_hash: 'd7c44c23a226cefd0d609e50e132c4aa63c895c53fda9d290f58bb77d136bf19',
          output_index: 1,
          address: 'addr_test1qryvgass5dsrf2kxl3vgfz76uhp83kv5lagzcp29tcana68ca5aqa6swlq6llfamln09tal7n5kvt4275ckwedpt4v7q48uhex',
          amount: [
            {
              unit: 'lovelace',
              quantity: '9899827283'
            }
          ]
        }
      ]
    }
  ]
};
