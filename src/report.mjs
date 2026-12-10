import { requireValid } from './accounts.mjs'
import { decodeLpPosition } from './lp-position.mjs'
import { quoteUncollectedFees } from './uncollected-fees.mjs'
import { resolveScenarioParameters, modelUnhedged, modelHedged } from './scenarios.mjs'
import { readVenue, quoteHedge } from './venue.mjs'
import { sizeHedge } from './sizing.mjs'
import { replayWindow } from './replay.mjs'

export function buildReport(recordedInputs, parameters = {}) {
  requireValid(recordedInputs?.schemaVersion === 1, 'INVALID_SCHEMA', 'Recorded inputs must use schema version 1.')
  const { accounts, slot, blockTime, fetchedAt } = recordedInputs
  const fetchedAtMs = Date.parse(fetchedAt)
  requireValid(
    Number.isSafeInteger(slot) && slot > 0
      && Number.isSafeInteger(blockTime) && blockTime > 0
      && Number.isFinite(fetchedAtMs) && Number.isFinite(new Date(blockTime * 1000).getTime()),
    'INVALID_CAPTURE', 'Recorded inputs must include a slot, block time and fetch time.',
  )
  const lp = decodeLpPosition(accounts ?? {})
  const scenarioParameters = resolveScenarioParameters(parameters, lp.startingPoint.valueUsdc)
  const venue = readVenue(accounts ?? {}, blockTime, lp.startingPoint.currentPrice)
  const unhedged = modelUnhedged(lp, scenarioParameters)
  const { hedgeSizeUsd, collateralCapUsdc } = scenarioParameters
  const { hedge, sizing } = hedgeSizeUsd === undefined
    ? sizeHedge(venue, lp.startingPoint.solExposureUsdc, unhedged, scenarioParameters)
    : { hedge: quoteHedge(venue, hedgeSizeUsd, collateralCapUsdc) }
  const lagSeconds = Math.abs(fetchedAtMs / 1000 - blockTime)
  return {
    startingPoint: { ...lp.startingPoint, uncollectedFees: quoteUncollectedFees(lp, accounts) },
    parameters: scenarioParameters,
    unhedged,
    sizing,
    hedged: modelHedged(hedge, unhedged, scenarioParameters),
    replay: replayWindow(recordedInputs.candles, lp, hedge, scenarioParameters, recordedInputs.replayFailure),
    source: {
      slot, blockTime, fetchedAt,
      freshnessAtCapture: lagSeconds >= 60 ? 'stale' : 'fresh',
      lagSeconds,
      accounts: Object.fromEntries(Object.entries(accounts).filter(([, account]) => account)
        .map(([name, account]) => [name, account.address])),
    },
  }
}
