export const JUPITER_MARKET_ACCOUNTS = Object.freeze({
  jlpPool: '5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq',
  solCustody: '7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz',
  usdcCustody: 'G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa',
  edgeOracle: 'FYq2BWQ1V5P1WFBqr3qB2Kb5yHVvSv7upzKodgQE5zXh',
})

export const ORCA_PROGRAM = 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export class RecordedInputsError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RecordedInputsError'
    this.code = code
  }
}

export function requireValid(valid, code, message) {
  if (!valid) throw new RecordedInputsError(code, message)
}

export function readAccount(account, label, owner) {
  requireValid(account, 'MISSING_ACCOUNT', `${label} account is missing.`)
  requireValid(account.owner === owner, 'INVALID_OWNER', `${label} account has the wrong owner program.`)
  requireValid(isAddress(account.address), 'INVALID_ADDRESS', `${label} account has an invalid address.`)
  requireValid(typeof account.data === 'string', 'INVALID_ACCOUNT_DATA', `${label} account data must be base64.`)
  try {
    const decoded = atob(account.data)
    if (btoa(decoded) !== account.data) throw new Error('Noncanonical base64')
    const bytes = Uint8Array.from(decoded, (char) => char.charCodeAt(0))
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  } catch {
    throw new RecordedInputsError('INVALID_ACCOUNT_DATA', `${label} account data must be valid base64.`)
  }
}

export function discriminatorIs(data, bytes) {
  return data.byteLength >= bytes.length && bytes.every((byte, index) => data.getUint8(index) === byte)
}

export function readU128(data, offset) {
  return data.getBigUint64(offset, true) | (data.getBigUint64(offset + 8, true) << 64n)
}

export function readAddress(data, offset) {
  let zeros = 0
  while (zeros < 32 && data.getUint8(offset + zeros) === 0) zeros += 1
  let integer = 0n
  for (let index = zeros; index < 32; index += 1) {
    integer = (integer << 8n) | BigInt(data.getUint8(offset + index))
  }
  let encoded = ''
  while (integer > 0n) {
    encoded = BASE58[Number(integer % 58n)] + encoded
    integer /= 58n
  }
  return '1'.repeat(zeros) + encoded
}

function isAddress(address) {
  if (typeof address !== 'string' || address.length < 32 || address.length > 44) return false
  let integer = 0n
  for (const char of address) {
    const digit = BASE58.indexOf(char)
    if (digit === -1) return false
    integer = integer * 58n + BigInt(digit)
  }
  const zeros = address.match(/^1*/)[0].length
  const significantLength = integer === 0n ? 0 : Math.ceil(integer.toString(16).length / 2)
  return zeros + significantLength === 32
}
