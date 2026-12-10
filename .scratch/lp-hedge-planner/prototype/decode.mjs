// Session A throwaway. Use the installed Kit package or its standalone browser bundle.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const kit = process.env.PROTOTYPE_KIT_BUNDLE
  ? vm.runInThisContext(readFileSync(process.env.PROTOTYPE_KIT_BUNDLE, 'utf8') + '\nsolanaWeb3')
  : await import('@solana/kit')
const {
  getAddressDecoder, getF32Decoder, getI8Decoder, getI32Decoder,
  getI64Decoder, getU8Decoder, getU16Decoder, getU64Decoder, getU128Decoder,
} = kit
const program = 'PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu'
const orca = 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'
const pool = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE'
const jlp = '5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq'
const solMint = 'So11111111111111111111111111111111111111112'
const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const edge = 'FYq2BWQ1V5P1WFBqr3qB2Kb5yHVvSv7upzKodgQE5zXh'
const read = (file) => JSON.parse(readFileSync(new URL('fixtures/' + file + '.json', import.meta.url)))

function account({ context, value }, owner, length, discriminator) {
  assert.equal(value.owner, owner)
  assert.equal(value.data[1], 'base64')
  const bytes = Buffer.from(value.data[0], 'base64')
  assert.equal(bytes.length, length)
  assert.equal(bytes.subarray(0, 8).toString('hex'), discriminator)
  return { slot: context.slot, bytes }
}

function anchorType(name) {
  return createHash('sha256').update('account:' + name).digest('hex').slice(0, 16)
}

function custody(result, mint) {
  const { bytes, slot } = account(result, program, 2000, anchorType('Custody'))
  const integer = (offset) => Number(getU64Decoder().decode(bytes, offset))
  const signed = (offset) => Number(getI64Decoder().decode(bytes, offset))
  const large = (offset) => getU128Decoder().decode(bytes, offset)
  const address = (offset) => getAddressDecoder().decode(bytes, offset)
  assert.equal(address(8), jlp)
  assert.equal(address(40), mint)
  const debt = large(1004)
  const owned = integer(222)
  const locked = integer(230)
  const utilization = (locked + Number(debt) / 1e9) / (owned + Number(debt) / 1e9)
  const rateMin = integer(352) / 1e4
  const rateMax = integer(360) / 1e4
  const rateTarget = integer(368) / 1e4
  const utilizationTarget = integer(376) / 1e9
  const apr = utilization <= utilizationTarget
    ? rateMin + (rateTarget - rateMin) * utilization / utilizationTarget
    : rateTarget + (rateMax - rateTarget) * (utilization - utilizationTarget) / (1 - utilizationTarget)
  return {
    slot, mint, decimals: getU8Decoder().decode(bytes, 104), edge: address(384), owned, locked,
    debt: String(debt), utilization, utilizationTarget, rateMin, rateMax, rateTarget, apr,
    cumulativeInterestRate: String(large(262)), lastUpdate: signed(278),
    borrowLendIndex: String(large(972)), borrowLendLastUpdate: signed(988),
    openBps: integer(296), closeBps: integer(304), scalar: integer(151),
    maxLev: integer(175) / 1e4, impactLastUpdated: signed(896),
    impactSlots: Array.from({ length: 60 }, (_, index) => signed(416 + 8 * index)),
    factor: integer(904), exponent: getF32Decoder().decode(bytes, 912),
    thresholdRaw: integer(916), feeCap: integer(924),
    minInterestFeeBps: integer(1044), minInterestFeeGracePeriodSeconds: integer(1052),
  }
}

function oracle(result) {
  const { bytes, slot } = account(result, 'DoVEsk76QybCEHQGzkvYPWLQu9gzNoZZZt3TPiL597e', 394, '70f98bd9d7d0f936')
  const raw = getU64Decoder().decode(bytes, 168)
  const exponent = getI8Decoder().decode(bytes, 176)
  return { slot, raw: String(raw), exponent, price: Number(raw) * 10 ** exponent, timestamp: Number(getI64Decoder().decode(bytes, 177)) }
}

function lpPosition(positionResult, whirlpoolResult) {
  const { bytes, slot } = account(positionResult, orca, 216, anchorType('Position'))
  const { bytes: whirlpool, slot: poolSlot } = account(whirlpoolResult, orca, 653, anchorType('Whirlpool'))
  assert.equal(slot, poolSlot)
  assert.equal(getAddressDecoder().decode(bytes, 8), pool)
  assert.equal(getAddressDecoder().decode(whirlpool, 101), solMint)
  assert.equal(getAddressDecoder().decode(whirlpool, 181), usdcMint)
  assert.equal(getU16Decoder().decode(whirlpool, 41), 4)
  const lowerTick = getI32Decoder().decode(bytes, 88)
  const upperTick = getI32Decoder().decode(bytes, 92)
  const tick = getI32Decoder().decode(whirlpool, 81)
  const liquidity = getU128Decoder().decode(bytes, 72)
  assert(lowerTick <= tick && tick < upperTick)
  assert(liquidity > 0n)
  return {
    slot, tick, lowerTick, upperTick,
    liquidity: String(liquidity),
    sqrtPriceX64: String(getU128Decoder().decode(whirlpool, 65)),
    mint: getAddressDecoder().decode(bytes, 40),
  }
}

function summary(solResult, usdcStartResult, usdcEndResult, edgeResult, reference, lp) {
  const sol = custody(solResult, solMint)
  const before = custody(usdcStartResult, usdcMint)
  const after = custody(usdcEndResult, usdcMint)
  assert.equal(sol.edge, edge)
  const oraclePrice = oracle(edgeResult)
  const elapsed = after.lastUpdate - before.lastUpdate
  const drift = Number(BigInt(after.cumulativeInterestRate) - BigInt(before.cumulativeInterestRate))
  return {
    sol, before, after, oracle: oraclePrice, lp,
    priceComparison: reference && {
      candleTimestamp: reference[0], low: reference[3], high: reference[2], close: reference[4],
      closeDifferencePct: 100 * (oraclePrice.price / reference[4] - 1),
    },
    rateComparison: {
      elapsedSeconds: elapsed, observedIndexDelta: drift,
      expectedIndexDelta: before.apr * elapsed / (365 * 24 * 60 * 60) * 1e9,
      observedApr: drift / 1e9 * (365 * 24 * 60 * 60) / elapsed,
    },
  }
}

function cached() {
  const edgeResult = read('edge').result
  const decoded = oracle(edgeResult)
  const rows = read('orca-oracle-check').data.attributes.ohlcv_list
  const reference = rows.find(([time]) => time + 60 <= decoded.timestamp)
  return summary(read('sol').result, read('usdc-before').result, read('usdc-after').result, edgeResult, reference)
}

const json = (value) => JSON.stringify(value, (_, field) => typeof field === 'bigint' ? field.toString() : field, 2)
if (!process.argv.includes('--live')) {
  console.log(json(cached()))
} else {
  assert(process.env.SOLANA_RPC_URL, 'Set SOLANA_RPC_URL with a read-only mainnet RPC for the live experiment.')
  assert(process.env.ORCA_POSITION, 'Set ORCA_POSITION to an in-range Position account for the specified pool.')
  try {
    const rpc = kit.createSolanaRpc(process.env.SOLANA_RPC_URL)
    const addresses = [
      process.env.ORCA_POSITION, pool, '7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz',
      'G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa', edge,
    ].map(kit.address)
    async function snapshot() {
      const { context, value } = await rpc.getMultipleAccounts(addresses, { encoding: 'base64', commitment: 'confirmed' }).send()
      return value.map((item) => ({ context, value: item }))
    }
    const [position, whirlpool, sol, firstFunding, oracleAccount] = await snapshot()
    const decodedLp = lpPosition(position, whirlpool)
    await new Promise((resolve) => setTimeout(resolve, 60_000))
    const [, , , secondFunding] = await snapshot()
    const result = summary(sol, firstFunding, secondFunding, oracleAccount, undefined, decodedLp)
    const poolPrice = (Number(decodedLp.sqrtPriceX64) / 2 ** 64) ** 2 * 1000
    result.priceComparison = { poolPrice, closeDifferencePct: 100 * (result.oracle.price / poolPrice - 1) }
    console.log(json(result))
  } catch (error) {
    console.error('Live sample failed (' + error.name + '). Check RPC availability, account validation and position range.')
    process.exitCode = 1
  }
}
