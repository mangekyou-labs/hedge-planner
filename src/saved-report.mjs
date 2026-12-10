import { requireValid } from './accounts.mjs'
import { CANDLE_RESOLUTIONS, DAY_SECONDS, MAX_REPLAY_FAILURE_LENGTH } from './candles.mjs'

export const MAX_SAVED_REPORT_BYTES = 48 * 1024 * 1024
const VERSION = 1
const ACCOUNT_NAMES = new Set([
  'position', 'whirlpool', 'tickArrayLower', 'tickArrayUpper',
  'jlpPool', 'solCustody', 'usdcCustody', 'edgeOracle',
])
const PARAMETER_NAMES = ['declinePercent', 'horizonDays', 'lossBudgetUsdc', 'collateralCapUsdc']
const windows = ['latest', 'rally', 'decline']
const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isTimestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))

export function writeSavedReport(recording, parameters, captureKind) {
  return JSON.stringify({ version: VERSION, recording, parameters, captureKind })
}

export function readSavedReport(contents) {
  requireValid(typeof contents === 'string' && contents.length <= MAX_SAVED_REPORT_BYTES,
    'INVALID_SAVED_REPORT', 'The saved report file is too large.')
  let saved
  try {
    saved = JSON.parse(contents)
  } catch {
    requireValid(false, 'INVALID_SAVED_REPORT', 'The file must contain a saved report in JSON format.')
  }
  requireValid(isRecord(saved) && saved.version === VERSION && ['live', 'recorded'].includes(saved.captureKind),
    'INVALID_SAVED_REPORT', 'The file must be a supported LP Hedge Planner saved report.')
  const { recording, parameters } = saved
  requireValid(isRecord(recording) && recording.schemaVersion === 1 && isTimestamp(recording.fetchedAt)
      && isRecord(recording.accounts) && isRecord(recording.accounts.position) && isRecord(recording.accounts.whirlpool)
      && Object.entries(recording.accounts).every(([name, account]) => ACCOUNT_NAMES.has(name)
        && (account === null || (isRecord(account) && typeof account.address === 'string'
          && addressPattern.test(account.address) && typeof account.owner === 'string'
          && typeof account.data === 'string' && account.data.length <= 64 * 1024))),
    'INVALID_SAVED_REPORT', 'The saved report has invalid recorded account data.')
  requireValid(isRecord(parameters) && PARAMETER_NAMES.every((name) => Number.isFinite(parameters[name]))
      && Object.keys(parameters).every((name) => PARAMETER_NAMES.includes(name) || name === 'replayWindow')
      && (parameters.replayWindow === undefined || windows.includes(parameters.replayWindow)),
    'INVALID_SAVED_REPORT', 'The saved report has invalid calculator inputs.')
  const { candles, replayFailure } = recording
  requireValid(replayFailure === undefined || (isRecord(replayFailure) && windows.includes(replayFailure.window)
      && Number.isInteger(replayFailure.horizonDays) && replayFailure.horizonDays >= 1 && replayFailure.horizonDays <= 30
      && typeof replayFailure.reason === 'string' && replayFailure.reason.trim()
      && replayFailure.reason.length <= MAX_REPLAY_FAILURE_LENGTH),
    'INVALID_SAVED_REPORT', 'The saved report has invalid replay failure data.')
  requireValid(candles === undefined || (Array.isArray(candles) && candles.length <= 15 && candles.every(validSeries)),
    'INVALID_SAVED_REPORT', 'The saved report has invalid candle data.')
  return { recording, parameters, captureKind: saved.captureKind }
}

function validSeries(series) {
  if (!isRecord(series)) return false
  const { window, pool, baseMint, quoteMint, source, sourceUrl, fetchedAt,
    startTime, endTime, resolutionSeconds, candles } = series
  if (!Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime)) return false
  const duration = endTime - startTime
  return (window === undefined || windows.includes(window))
    && [pool, baseMint, quoteMint].every((address) => typeof address === 'string' && addressPattern.test(address))
    && typeof source === 'string' && source.length <= 120
    && (sourceUrl === undefined || (typeof sourceUrl === 'string' && sourceUrl.length <= 500))
    && isTimestamp(fetchedAt) && CANDLE_RESOLUTIONS.includes(resolutionSeconds)
    && startTime > 0
    && Number.isFinite(new Date(endTime * 1000).getTime())
    && Number.isInteger(duration / DAY_SECONDS) && duration > 0 && duration <= 30 * DAY_SECONDS
    && Array.isArray(candles) && candles.length <= duration / resolutionSeconds
    && candles.every((row) => Array.isArray(row) && row.length === 6 && row.every(Number.isFinite))
}
