import { collectFeesQuote } from '#whirlpools-core'
import {
  ORCA_PROGRAM, RecordedInputsError, discriminatorIs,
  readAccount, readAddress, readU128, requireValid,
} from './accounts.mjs'

const FIXED_ARRAY = [69, 97, 189, 190, 110, 7, 66, 187]
const DYNAMIC_ARRAY = [17, 216, 246, 142, 225, 199, 218, 56]
const TICKS_PER_ARRAY = 88

export function quoteUncollectedFees(lp, accounts) {
  if (!accounts.tickArrayLower || !accounts.tickArrayUpper) {
    const missing = [!accounts.tickArrayLower && 'lower', !accounts.tickArrayUpper && 'upper']
      .filter(Boolean).join(' and ')
    return { status: 'unavailable', reason: `The ${missing} tick array data is missing.` }
  }
  const lower = readTick(accounts.tickArrayLower, lp, lp.lowerTick)
  const upper = readTick(accounts.tickArrayUpper, lp, lp.upperTick)
  const { pool, position } = lp

  let quote
  try {
    quote = collectFeesQuote(
      {
        feeTierIndexSeed: [pool.getUint8(43), pool.getUint8(44)],
        tickSpacing: lp.tickSpacing,
        feeRate: pool.getUint16(45, true),
        protocolFeeRate: pool.getUint16(47, true),
        liquidity: readU128(pool, 49),
        sqrtPrice: readU128(pool, 65),
        tickCurrentIndex: lp.currentTick,
        feeGrowthGlobalA: readU128(pool, 165),
        feeGrowthGlobalB: readU128(pool, 245),
        rewardLastUpdatedTimestamp: pool.getBigUint64(261, true),
        rewardInfos: Array.from({ length: 3 }, () => ({ emissionsPerSecondX64: 0n, growthGlobalX64: 0n })),
      },
      {
        liquidity: lp.liquidity,
        tickLowerIndex: lp.lowerTick,
        tickUpperIndex: lp.upperTick,
        feeGrowthCheckpointA: readU128(position, 96),
        feeOwedA: position.getBigUint64(112, true),
        feeGrowthCheckpointB: readU128(position, 120),
        feeOwedB: position.getBigUint64(136, true),
        rewardInfos: Array.from({ length: 3 }, () => ({ growthInsideCheckpoint: 0n, amountOwed: 0n })),
      },
      lower, upper,
    )
  } catch {
    throw new RecordedInputsError('INVALID_FEE_GROWTH', 'The snapshot contains inconsistent Orca fee growth.')
  }
  const sol = Number(quote.feeOwedA) / 1e9
  const usdc = Number(quote.feeOwedB) / 1e6
  return { status: 'available', sol, usdc, valueUsdc: sol * lp.startingPoint.currentPrice + usdc }
}

function readTick(account, lp, tickIndex) {
  const data = readAccount(account, 'Tick array', ORCA_PROGRAM)
  const fixed = discriminatorIs(data, FIXED_ARRAY)
  const dynamic = discriminatorIs(data, DYNAMIC_ARRAY)
  requireValid(fixed || dynamic, 'INVALID_DISCRIMINATOR', 'Tick array account has the wrong discriminator.')
  requireValid(
    fixed ? data.byteLength === 9988 : data.byteLength >= 148 && data.byteLength <= 10004,
    'INVALID_ACCOUNT_LENGTH', 'Tick array account has the wrong data length.',
  )
  requireValid(
    readAddress(data, fixed ? 9956 : 12) === lp.poolAddress,
    'TICK_ARRAY_WHIRLPOOL_MISMATCH', 'Tick array links to a different Whirlpool.',
  )
  const start = data.getInt32(8, true)
  const index = (tickIndex - start) / lp.tickSpacing
  requireValid(
    Number.isInteger(index) && index >= 0 && index < TICKS_PER_ARRAY
      && start === Math.floor(tickIndex / (lp.tickSpacing * TICKS_PER_ARRAY)) * lp.tickSpacing * TICKS_PER_ARRAY,
    'TICK_OUTSIDE_ARRAY', 'The LP position tick is outside its tick array.',
  )
  const tagOffset = fixed ? 12 + index * 113 : dynamicTickOffset(data, index)
  const tag = data.getUint8(tagOffset)
  requireValid(
    tag <= 1 && (tag === 1 || lp.liquidity === 0n),
    'INVALID_TICK', 'Tick array contains an invalid or uninitialized range tick.',
  )
  const offset = tagOffset + 1
  return {
    initialized: tag === 1,
    liquidityNet: tag ? BigInt.asIntN(128, readU128(data, offset)) : 0n,
    liquidityGross: tag ? readU128(data, offset + 16) : 0n,
    feeGrowthOutsideA: tag ? readU128(data, offset + 32) : 0n,
    feeGrowthOutsideB: tag ? readU128(data, offset + 48) : 0n,
    rewardGrowthsOutside: [64, 80, 96].map((field) => tag ? readU128(data, offset + field) : 0n),
  }
}

function dynamicTickOffset(data, index) {
  let offset = 60
  let match
  const bitmap = readU128(data, 44)
  for (let i = 0; i < TICKS_PER_ARRAY; i += 1) {
    requireValid(offset < data.byteLength, 'INVALID_ACCOUNT_LENGTH', 'Dynamic tick array data is truncated.')
    const tag = data.getUint8(offset)
    requireValid(tag === Number((bitmap >> BigInt(i)) & 1n), 'INVALID_TICK', 'Dynamic tick array has an inconsistent tick bitmap.')
    if (i === index) match = offset
    offset += tag ? 113 : 1
  }
  requireValid(offset === data.byteLength, 'INVALID_ACCOUNT_LENGTH', 'Dynamic tick array data has the wrong length.')
  return match
}
