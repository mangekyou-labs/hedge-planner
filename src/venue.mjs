import { discriminatorIs, readAccount, readAddress, readU128, requireValid, SOL_MINT, USDC_MINT } from './accounts.mjs'

const JUPITER_PROGRAM = 'PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu'
const JLP_POOL = '5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq'
const SOL_CUSTODY = '7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz'
const USDC_CUSTODY = 'G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa'
const EDGE_ORACLE = 'FYq2BWQ1V5P1WFBqr3qB2Kb5yHVvSv7upzKodgQE5zXh'
const EDGE_PROGRAM = 'DoVEsk76QybCEHQGzkvYPWLQu9gzNoZZZt3TPiL597e'
const EDGE_TYPE = [112, 249, 139, 217, 215, 208, 249, 54]
const ORACLE_MAX_AGE_SECONDS = 30
const ORACLE_MAX_DIVERGENCE = 0.01
export const INTERFACE_LIMITS = Object.freeze({ minLeverage: 1.1, maxLeverage: 250, minCollateralUsdc: 10 })

const CUSTODY_TYPE = [1, 184, 48, 81, 93, 131, 63, 145]
const USD_MICROS = 1_000_000
const BASIS_POINTS = 10_000n
const DEBT_SCALE = 1_000_000_000n
const HOURS_PER_YEAR = 365 * 24
const RING_SECONDS = 60

function custody(account, address, mint, label) {
  const bytes = readAccount(account, label, JUPITER_PROGRAM)
  requireValid(
    account.address === address && bytes.byteLength === 2000 && discriminatorIs(bytes, CUSTODY_TYPE)
      && readAddress(bytes, 8) === JLP_POOL && readAddress(bytes, 40) === mint
      && bytes.getUint8(104) === (mint === SOL_MINT ? 9 : 6),
    'INVALID_CUSTODY', `${label} account does not match the recorded Jupiter JLP layout.`,
  )
  return bytes
}

function activeImbalance(bytes, blockTime) {
  const updated = bytes.getBigInt64(896, true)
  requireValid(updated >= 0n && updated <= BigInt(blockTime), 'INVALID_IMPACT_RING',
    'Additive impact is unavailable because the SOL custody impact ring has an invalid update time.')
  if (updated === 0n || BigInt(blockTime) - updated >= BigInt(RING_SECONDS)) return 0n

  // The ring is indexed by timestamp modulo 60. Keep only the buckets
  // which remain active at block time and were present at the last update.
  const oldest = blockTime - RING_SECONDS + 1
  let imbalance = 0n
  for (let second = Math.max(0, oldest); second <= Number(updated); second += 1) {
    imbalance += bytes.getBigInt64(416 + 8 * (second % RING_SECONDS), true)
  }
  return imbalance
}

function readFeeConditions(account, blockTime) {
  const sol = custody(account, SOL_CUSTODY, SOL_MINT, 'Jupiter SOL custody')
  const raw = (offset) => sol.getBigUint64(offset, true)
  const factor = raw(904)
  const exponent = sol.getFloat32(912, true)
  const threshold = raw(916)
  const impact = estimate(() => {
    requireValid(factor === 0n || (threshold > 0n && Number.isFinite(exponent) && exponent >= 0),
      'INVALID_IMPACT_PARAMETERS', 'Additive impact is unavailable because its SOL custody parameters are invalid.')
    return { factor, exponent, threshold, imbalance: activeImbalance(sol, blockTime) }
  })
  return {
    open: raw(296),
    close: raw(304),
    scalar: raw(151),
    cap: raw(924),
    liquidationLeverage: Number(raw(175)) / Number(BASIS_POINTS),
    impact,
  }
}

function additiveImpact(sizeMicros, { imbalance, threshold, factor, exponent }) {
  if (factor === 0n) return 0n
  const post = imbalance + sizeMicros
  const abs = (value) => value < 0n ? -value : value
  const flips = (imbalance > 0n && post < 0n) || (imbalance < 0n && post > 0n)
  if (abs(post) <= threshold || (!flips && abs(post) <= abs(imbalance))) return 0n
  const penalty = Math.ceil((Number(abs(post)) / Number(threshold)) ** exponent)
  requireValid(Number.isSafeInteger(penalty), 'INVALID_IMPACT_ESTIMATE',
    'Additive impact is unavailable because its calculated penalty is out of range.')
  return ceilDiv(BigInt(penalty), factor)
}

const ceilDiv = (numerator, denominator) => (numerator + denominator - 1n) / denominator

function feeQuote(conditions, sizeMicros) {
  const { scalar, open, close, cap, impact } = conditions
  const linear = scalar === 0n ? 0n : ceilDiv(sizeMicros * BASIS_POINTS, scalar)
  const inUsdc = (bps) => Number(sizeMicros * bps) / (USD_MICROS * Number(BASIS_POINTS))
  function action(base, additive) {
    const components = { baseUsdc: inUsdc(base), linearUsdc: inUsdc(linear) }
    if (additive === undefined) return components
    const uncapped = base + linear + additive
    const charged = uncapped > cap ? cap : uncapped
    return {
      ...components,
      additiveUsdc: inUsdc(additive),
      capDiscountUsdc: inUsdc(uncapped - charged),
      totalUsdc: inUsdc(charged),
      rateBps: charged.toString(),
    }
  }

  const additive = impact.status === 'available' ? estimate(() => ({
    open: additiveImpact(-sizeMicros, impact),
    close: additiveImpact(sizeMicros, impact),
  })) : impact

  return {
    status: additive.status,
    reason: additive.reason,
    open: action(open, additive.open),
    close: { ...action(close, additive.close), estimateAt: 'recorded-venue-conditions' },
    maxFeeBps: Number(cap),
    imbalanceUsdc: impact.imbalance === undefined ? null : Number(impact.imbalance) / USD_MICROS,
    liquidationCloseUsdc: inUsdc(close + linear),
    liquidationCloseBps: (close + linear).toString(),
  }
}

function readBorrowRate(account) {
  const usdc = custody(account, USDC_CUSTODY, USDC_MINT, 'Jupiter USDC custody')
  const raw = (offset) => usdc.getBigUint64(offset, true)
  const owned = raw(222)
  const locked = raw(230)
  const debtRaw = readU128(usdc, 1004)
  const denominator = owned * DEBT_SCALE + debtRaw
  const targetUtilization = Number(raw(376)) / Number(DEBT_SCALE)
  const [minApr, targetApr, maxApr] = [352, 368, 360].map((offset) => Number(raw(offset)) / Number(BASIS_POINTS))
  requireValid(denominator > 0n && locked <= owned && targetUtilization > 0 && targetUtilization < 1
    && minApr <= targetApr && targetApr <= maxApr, 'INVALID_BORROW_RATE',
    'The USDC custody utilization or jump rate parameters are invalid.')
  const utilization = Number(locked * DEBT_SCALE + debtRaw) / Number(denominator)
  const apr = utilization <= targetUtilization
    ? minApr + (targetApr - minApr) * utilization / targetUtilization
    : targetApr + (maxApr - targetApr) * (utilization - targetUtilization) / (1 - targetUtilization)
  return {
    ownedRaw: String(owned),
    lockedRaw: String(locked),
    debtRaw: String(debtRaw),
    utilization,
    targetUtilization,
    minApr,
    targetApr,
    maxApr,
    apr,
    hourlyRate: apr / HOURS_PER_YEAR,
    minimumInterestFeeBps: Number(raw(1044)),
    minimumInterestGraceSeconds: Number(raw(1052)),
    fundingUsdc: 0,
  }
}

export function borrowCarry(sizeUsd, hourlyRate, elapsedHours) {
  return sizeUsd * hourlyRate * elapsedHours
}

function estimate(operation) {
  try {
    return { status: 'available', ...operation() }
  } catch (error) {
    if (error.name !== 'RecordedInputsError') throw error
    return { status: 'unavailable', reason: error.message }
  }
}

function entryPrice(account, blockTime, whirlpoolPrice) {
  const fallback = (fallbackCode, fallbackReason) =>
    ({ price: whirlpoolPrice, source: 'whirlpool-fallback', fallbackCode, fallbackReason })
  if (!account) return fallback('missing', 'The Edge oracle account is missing.')
  if (account.owner !== EDGE_PROGRAM) return fallback('wrong-owner', 'The Edge oracle account has the wrong owner.')

  const decoded = estimate(() => ({ bytes: readAccount(account, 'Edge SOL oracle', EDGE_PROGRAM) }))
  if (decoded.status === 'unavailable') return fallback('malformed', decoded.reason)
  const { bytes } = decoded
  if (bytes.byteLength !== 394) return fallback('wrong-length', 'The Edge oracle account has an unexpected length.')
  if (account.address !== EDGE_ORACLE || !discriminatorIs(bytes, EDGE_TYPE)) {
    return fallback('malformed', 'The Edge oracle account does not match the recorded layout.')
  }

  // The layout is inferred from mainnet observations; reject data that cannot
  // describe an oracle price and a publish time at the recorded slot.
  const price = Number(bytes.getBigUint64(168, true)) * 10 ** bytes.getInt8(176)
  const publishTime = Number(bytes.getBigInt64(177, true))
  if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(publishTime) || publishTime <= 0) {
    return fallback('malformed', 'The Edge oracle price or publish time is invalid.')
  }
  const ageSeconds = blockTime - publishTime
  if (ageSeconds < 0) return fallback('future-publish-time', 'The Edge oracle publish time is after the snapshot block time.')
  if (ageSeconds > ORACLE_MAX_AGE_SECONDS) return fallback('stale', 'The Edge oracle was more than 30 seconds old at capture.')
  if (Math.abs(price - whirlpoolPrice) / whirlpoolPrice > ORACLE_MAX_DIVERGENCE + Number.EPSILON) {
    return fallback('divergent', 'The Edge oracle differed from the Whirlpool price by more than 1% at capture.')
  }
  return { price, source: 'edge-oracle', publishTime, ageSeconds }
}

export function readVenue(accounts, blockTime, whirlpoolPrice) {
  return {
    feeConditions: estimate(() => readFeeConditions(accounts.solCustody, blockTime)),
    borrow: estimate(() => readBorrowRate(accounts.usdcCustody)),
    entry: entryPrice(accounts.edgeOracle, blockTime, whirlpoolPrice),
  }
}

function quoteFees(venue, sizeMicros) {
  if (venue.feeConditions.status === 'unavailable') return venue.feeConditions
  return feeQuote(venue.feeConditions, sizeMicros)
}

export function quoteHedge(venue, requestedSizeUsd, collateralCapUsdc) {
  const sizeMicros = Number.isSafeInteger(requestedSizeUsd)
    ? BigInt(requestedSizeUsd) * BigInt(USD_MICROS)
    : BigInt(Math.round(requestedSizeUsd * USD_MICROS))
  const sizeUsd = Number.isSafeInteger(requestedSizeUsd) ? requestedSizeUsd : Number(sizeMicros) / USD_MICROS
  const fees = quoteFees(venue, sizeMicros)
  const { entry, borrow } = venue
  if (sizeUsd === 0) return { status: 'available', sizeUsd, entry, fees, borrow, plan: null }
  if (fees.status === 'unavailable') {
    return { status: 'unavailable', reason: fees.reason, sizeUsd, entry, fees, borrow }
  }

  const { minLeverage, maxLeverage, minCollateralUsdc } = INTERFACE_LIMITS
  const maxDepositUsdc = sizeUsd / minLeverage
  const depositUsdc = Math.min(collateralCapUsdc, maxDepositUsdc)
  const collateralUsdc = depositUsdc - fees.open.totalUsdc
  const leverage = collateralUsdc > 0 ? sizeUsd / collateralUsdc : null
  const violations = []
  if (collateralUsdc < minCollateralUsdc) violations.push('minimum-collateral')
  if (leverage === null || leverage > maxLeverage) violations.push('maximum-leverage')
  if (leverage !== null && leverage + Number.EPSILON < minLeverage) violations.push('minimum-leverage')
  const liquidationLeverage = venue.feeConditions.liquidationLeverage
  const plan = {
    maxDepositUsdc, depositUsdc, collateralUsdc, leverage, violations,
    maintenanceUsdc: liquidationLeverage > 0 ? sizeUsd / liquidationLeverage : null,
  }
  if (borrow.status === 'unavailable' || plan.maintenanceUsdc === null) {
    const reason = borrow.reason ?? 'The SOL custody liquidation leverage is invalid.'
    return { status: 'unavailable', reason, sizeUsd, entry, fees, borrow, plan }
  }
  return { status: 'available', sizeUsd, entry, fees, borrow, plan }
}

export function markHedge(hedge, move, elapsedHours) {
  const { sizeUsd, fees, entry, borrow, plan } = hedge
  const hedgeMarkPrice = entry.price * (1 + move)
  if (sizeUsd === 0) {
    return { hedgeMarkPrice, hedgePnlUsdc: 0, borrowUsdc: 0, hedgeNetUsdc: 0, breach: false }
  }
  const borrowUsdc = borrowCarry(sizeUsd, borrow.hourlyRate, elapsedHours)
  const hedgePnlUsdc = move === 0 ? 0 : -sizeUsd * move
  const availableAtEntry = plan.collateralUsdc - fees.liquidationCloseUsdc - borrowUsdc
  const liquidationMove = (availableAtEntry - plan.maintenanceUsdc) / sizeUsd
  const liquidationPrice = entry.price * (1 + liquidationMove)
  const remainingCollateralUsdc = availableAtEntry + hedgePnlUsdc
  // Use the same price boundary for the displayed threshold and the breach
  // test, including equality, rather than subtracting the fees a second way.
  const breach = hedgeMarkPrice >= liquidationPrice
  return {
    hedgeMarkPrice, hedgePnlUsdc, borrowUsdc, liquidationPrice,
    hedgeNetUsdc: hedgePnlUsdc - fees.open.totalUsdc - fees.close.totalUsdc - borrowUsdc,
    remainingCollateralUsdc, breach, breachPrice: breach ? hedgeMarkPrice : null,
  }
}
