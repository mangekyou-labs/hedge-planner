import { tickIndexToSqrtPrice } from '#whirlpools-core'
import {
  ORCA_PROGRAM, SOL_MINT, USDC_MINT, discriminatorIs,
  readAccount, readAddress, readU128, requireValid,
} from './accounts.mjs'

const POSITION = [170, 188, 143, 228, 122, 64, 247, 208]
const WHIRLPOOL = [63, 149, 209, 12, 225, 128, 99, 9]
const Q64 = 1n << 64n
const MIN_TICK = -443636
const MAX_TICK = 443636

function readOrcaAccount(account, label, size, discriminator) {
  const data = readAccount(account, label, ORCA_PROGRAM)
  requireValid(data.byteLength === size, 'INVALID_ACCOUNT_LENGTH', `${label} account must contain ${size} bytes.`)
  requireValid(discriminatorIs(data, discriminator), 'INVALID_DISCRIMINATOR', `${label} account has the wrong discriminator.`)
  return data
}

// Orca layouts: https://github.com/orca-so/whirlpools/tree/main/ts-sdk/client/src/generated/accounts
export function decodePositionAccount(account) {
  const position = readOrcaAccount(account, 'Position', 216, POSITION)
  return {
    position,
    poolAddress: readAddress(position, 8),
    positionMint: readAddress(position, 40),
    lowerTick: position.getInt32(88, true),
    upperTick: position.getInt32(92, true),
  }
}

export function decodeLpPosition(accounts) {
  const { position, poolAddress, lowerTick, upperTick } = decodePositionAccount(accounts.position)
  const pool = readOrcaAccount(accounts.whirlpool, 'Whirlpool', 653, WHIRLPOOL)
  requireValid(poolAddress === accounts.whirlpool.address, 'WHIRLPOOL_MISMATCH', 'The LP position links to a different Whirlpool.')
  requireValid(
    readAddress(pool, 101) === SOL_MINT && readAddress(pool, 181) === USDC_MINT,
    'UNSUPPORTED_PAIR', 'The Whirlpool must pair wSOL (token A) with USDC (token B).',
  )

  const liquidity = readU128(position, 72)
  const currentTick = pool.getInt32(81, true)
  const tickSpacing = pool.getUint16(41, true)
  const sqrtPrice = readU128(pool, 65)
  requireValid(
    lowerTick >= MIN_TICK && upperTick <= MAX_TICK && lowerTick < upperTick
      && tickSpacing > 0 && lowerTick % tickSpacing === 0 && upperTick % tickSpacing === 0,
    'INVALID_POSITION_RANGE', 'The LP position has invalid range ticks for its Whirlpool.',
  )
  requireValid(
    currentTick >= MIN_TICK && currentTick <= MAX_TICK
      && sqrtPrice >= 4295048016n && sqrtPrice <= 79226673515401279992447579055n,
    'INVALID_WHIRLPOOL_PRICE', 'The Whirlpool has an invalid current price.',
  )
  const sqrtLower = tickIndexToSqrtPrice(lowerTick)
  const sqrtUpper = tickIndexToSqrtPrice(upperTick)
  const currentPrice = priceFromSqrt(sqrtPrice)
  const lowerPrice = priceFromSqrt(sqrtLower)
  const upperPrice = priceFromSqrt(sqrtUpper)
  const rangeStatus = currentTick < lowerTick ? 'below' : currentTick >= upperTick ? 'above' : 'in-range'

  return {
    startingPoint: {
      lowerPrice, upperPrice, currentPrice, rangeStatus,
      ...inventoryAtSqrt(liquidity, sqrtLower, sqrtUpper, sqrtPrice),
    },
    rangeBoundaries: {
      lower: { price: lowerPrice, ...inventoryAtSqrt(liquidity, sqrtLower, sqrtUpper, sqrtLower) },
      upper: { price: upperPrice, ...inventoryAtSqrt(liquidity, sqrtLower, sqrtUpper, sqrtUpper) },
    },
    position, pool, poolAddress, liquidity, lowerTick, upperTick, currentTick, tickSpacing,
    inventoryAtPrice(price) {
      const sqrtPriceAtEndpoint = BigInt(Math.round(Math.sqrt(price / 1000) * Number(Q64)))
      return inventoryAtSqrt(liquidity, sqrtLower, sqrtUpper, sqrtPriceAtEndpoint, price)
    },
  }
}

function priceFromSqrt(sqrtPrice) {
  return (Number(sqrtPrice) / Number(Q64)) ** 2 * 1000
}

function inventoryAtSqrt(liquidity, lower, upper, sqrtPrice, price = priceFromSqrt(sqrtPrice)) {
  const clamped = sqrtPrice < lower ? lower : sqrtPrice > upper ? upper : sqrtPrice
  const lamports = liquidity * (upper - clamped) * Q64 / (clamped * upper)
  const microUsdc = liquidity * (clamped - lower) / Q64
  const solBalance = Number(lamports) / 1e9
  const usdcBalance = Number(microUsdc) / 1e6
  const solExposureUsdc = solBalance * price
  return {
    solBalance, usdcBalance, solExposure: solBalance, solExposureUsdc,
    valueUsdc: solExposureUsdc + usdcBalance,
  }
}
