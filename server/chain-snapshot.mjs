import { createSolanaRpc, getAddressEncoder, getProgramDerivedAddress, isAddress } from '@solana/kit'
import { ORCA_PROGRAM, requireValid } from '../src/accounts.mjs'
import { decodeLpPosition, decodePositionAccount } from '../src/lp-position.mjs'

const TOKEN_PROGRAMS = new Set([
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
])
const VENUE_ADDRESSES = {
  jlpPool: '5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq',
  solCustody: '7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz',
  usdcCustody: 'G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa',
  edgeOracle: 'FYq2BWQ1V5P1WFBqr3qB2Kb5yHVvSv7upzKodgQE5zXh',
}
const accountConfig = { encoding: 'base64', commitment: 'confirmed' }
const addressEncoder = getAddressEncoder()

export async function readChainSnapshot(rpcUrl, identifier) {
  const input = identifier?.trim()
  requireValid(input && isAddress(input), 'INVALID_ADDRESS', 'Enter a valid Solana Position address or position NFT mint.')
  const rpc = createSolanaRpc(rpcUrl)
  const abortSignal = AbortSignal.timeout(12_000)

  // Discovery reads identify the accounts to request. Only the final batch contributes snapshot bytes.
  async function discover(address, minContextSlot) {
    const { context, value } = await rpc
      .getAccountInfo(address, { ...accountConfig, minContextSlot })
      .send({ abortSignal })
    return { slot: context.slot, account: asRecordedAccount(address, value) }
  }

  const supplied = await discover(input)
  requireValid(supplied.account, 'MISSING_ACCOUNT', 'The address does not exist on Solana mainnet.')
  const fromMint = TOKEN_PROGRAMS.has(supplied.account.owner)
  requireValid(
    fromMint || supplied.account.owner === ORCA_PROGRAM,
    'UNSUPPORTED_ACCOUNT', 'The address is neither an Orca Position account nor an Orca position NFT mint.',
  )
  let positionAddress = input
  let positionRead = supplied
  if (fromMint) {
    positionAddress = await orcaPda('position', addressEncoder.encode(input))
    positionRead = await discover(positionAddress, supplied.slot)
    requireValid(positionRead.account, 'UNSUPPORTED_ACCOUNT', 'This address does not resolve to an Orca position NFT.')
  }

  const position = positionRead.account
  const positionInfo = decodePositionAccount(position)
  requireValid(!fromMint || positionInfo.positionMint === input,
    'MINT_MISMATCH', 'The Orca Position links to a different mint.')
  const whirlpoolRead = await discover(positionInfo.poolAddress, positionRead.slot)
  const whirlpool = whirlpoolRead.account
  const lp = decodeLpPosition({ position, whirlpool })
  const [tickArrayLower, tickArrayUpper] = await Promise.all([
    tickArray(lp.poolAddress, lp.lowerTick, lp.tickSpacing),
    tickArray(lp.poolAddress, lp.upperTick, lp.tickSpacing),
  ])
  const addresses = Object.entries({
    position: positionAddress, whirlpool: lp.poolAddress, tickArrayLower, tickArrayUpper,
    ...VENUE_ADDRESSES,
  })
  // Both bounds can be in the same array.
  const uniqueAddresses = [...new Set(addresses.map(([, address]) => address))]
  const fetchedAt = new Date().toISOString()
  const { value, context } = await rpc
    .getMultipleAccounts(uniqueAddresses, { ...accountConfig, minContextSlot: whirlpoolRead.slot })
    .send({ abortSignal })
  if (!Array.isArray(value) || value.length !== uniqueAddresses.length) {
    throw new Error('Unexpected account batch response')
  }
  const batch = new Map(uniqueAddresses.map((address, index) =>
    [address, asRecordedAccount(address, value[index])]))
  const accounts = Object.fromEntries(addresses.map(([name, address]) => [name, batch.get(address)]))
  const finalPosition = decodePositionAccount(accounts.position)
  const finalLp = decodeLpPosition(accounts)
  requireValid(
    finalPosition.positionMint === positionInfo.positionMint && finalLp.lowerTick === lp.lowerTick
      && finalLp.upperTick === lp.upperTick && finalLp.tickSpacing === lp.tickSpacing,
    'POSITION_CHANGED', 'The LP position changed during the read. Try again.',
  )

  const blockTime = await rpc.getBlockTime(context.slot).send({ abortSignal })
  if (blockTime == null) throw new Error('The snapshot block time is unavailable')
  return {
    schemaVersion: 1, slot: Number(context.slot), blockTime: Number(blockTime),
    fetchedAt, accounts, candles: [],
  }
}

async function orcaPda(...seeds) {
  const [address] = await getProgramDerivedAddress({ programAddress: ORCA_PROGRAM, seeds })
  return address
}

function tickArray(whirlpool, tickIndex, tickSpacing) {
  const width = 88 * tickSpacing
  const start = Math.floor(tickIndex / width) * width
  return orcaPda('tick_array', addressEncoder.encode(whirlpool), String(start))
}

function asRecordedAccount(address, account) {
  if (account === null) return null
  if (!isAddress(account?.owner) || account.data?.[1] !== 'base64' || typeof account.data[0] !== 'string') {
    throw new Error('Unexpected account response')
  }
  return { address, owner: account.owner, data: account.data[0] }
}
