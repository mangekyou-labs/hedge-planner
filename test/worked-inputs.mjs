// Synthetic accounts for an independently worked concentrated-liquidity example.
// The bounds are ticks -24,000 and -20,000, liquidity is 10^12, and
// the three sqrt prices are floor(2^64 × 1.0001^(currentTick / 2)).
const owner = 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'
const positionAddress = '11111111111111111111111111111111'
const poolAddress = '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi'
const poolBytes = Buffer.alloc(32, 1)
const solMintBytes = Buffer.from('069b8857feab8184fb687f634618c035dac439dc1aeb3b5598a0f00000000001', 'hex')
const usdcMintBytes = Buffer.from('c6fa7af3bedbad3a3d65f36aabc97431b1bbe4c2d2f6e0e47ca60203452f5d61', 'hex')
const prices = {
  '-24400': 5446367528226752477n,
  '-22000': 6140725398613005608n,
  '-19600': 6923607014352210933n,
}

function encode(address, bytes) {
  return { address, owner, data: bytes.toString('base64') }
}

export function workedInputs(tick = -22000, liquidity = 10n ** 12n) {
  const position = Buffer.alloc(216)
  Buffer.from('aabc8fe47a40f7d0', 'hex').copy(position)
  poolBytes.copy(position, 8)
  position.writeBigUInt64LE(liquidity, 72)
  position.writeInt32LE(-24000, 88)
  position.writeInt32LE(-20000, 92)

  const pool = Buffer.alloc(653)
  Buffer.from('3f95d10ce1806309', 'hex').copy(pool)
  pool.writeUInt16LE(4, 41)
  pool.writeBigUInt64LE(prices[tick], 65)
  pool.writeInt32LE(tick, 81)
  solMintBytes.copy(pool, 101)
  usdcMintBytes.copy(pool, 181)

  return {
    schemaVersion: 1,
    slot: 123456,
    blockTime: 1796900000,
    fetchedAt: new Date(1796900003000).toISOString(),
    accounts: {
      position: encode(positionAddress, position),
      whirlpool: encode(poolAddress, pool),
    },
    candles: [],
  }
}
