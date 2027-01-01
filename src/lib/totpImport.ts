import { createId } from './crypto'
import { decodeBase32, encodeBase32, normalizeSecret, parseOtpAuthUri } from './totp'
import type { TotpAlgorithm, TotpEntry } from './types'

export interface ImportResult {
  entries: TotpEntry[]
  skipped: number
}

function toAlgorithm(raw: unknown): TotpAlgorithm {
  const s = String(raw ?? 'SHA1').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (s === 'SHA256' || raw === 2) return 'SHA-256'
  if (s === 'SHA512' || raw === 3) return 'SHA-512'
  return 'SHA-1'
}

function toDigits(raw: unknown): 6 | 7 | 8 {
  if (raw === 7 || raw === '7') return 7
  if (raw === 8 || raw === '8' || raw === 2) return 8
  return 6
}

function toPeriod(raw: unknown): number {
  const n = Number(raw)
  return Number.isFinite(n) && n >= 10 && n <= 120 ? Math.round(n) : 30
}

function makeEntry(input: {
  issuer: string
  label: string
  secret: string
  algorithm: TotpAlgorithm
  digits: 6 | 7 | 8
  period: number
}): TotpEntry {
  const now = Date.now()
  return {
    id: createId(),
    issuer: input.issuer.trim() || input.label.trim() || 'Account',
    label: input.label.trim() || input.issuer.trim() || 'Account',
    secret: input.secret,
    algorithm: input.algorithm,
    digits: input.digits,
    period: input.period,
    createdAt: now,
    updatedAt: now,
  }
}

/* =====================================================================
   Minimal Protobuf wire decoder for Google Authenticator MigrationPayload
   ===================================================================== */

function readVarint(buf: Uint8Array, pos: number): [number, number] {
  let result = 0
  let shift = 0
  let offset = pos
  while (offset < buf.length) {
    const byte = buf[offset++]
    result += (byte & 0x7f) * Math.pow(2, shift)
    if ((byte & 0x80) === 0) {
      return [result, offset]
    }
    shift += 7
    if (shift > 56) throw new Error('Invalid protobuf varint.')
  }
  throw new Error('Unexpected end of protobuf data.')
}

function skipField(buf: Uint8Array, pos: number, wireType: number): number {
  if (wireType === 0) {
    const [, next] = readVarint(buf, pos)
    return next
  }
  if (wireType === 1) return pos + 8
  if (wireType === 2) {
    const [len, start] = readVarint(buf, pos)
    return start + len
  }
  if (wireType === 5) return pos + 4
  throw new Error(`Unsupported protobuf wire type: ${wireType}`)
}

function parseOtpParameters(buf: Uint8Array): { entry: TotpEntry | null; skipped: boolean } {
  const decoder = new TextDecoder()
  let pos = 0
  let secretBytes: Uint8Array | null = null
  let name = ''
  let issuer = ''
  let algorithm = 1 // 1=SHA1, 2=SHA256, 3=SHA512
  let digits = 1 // 1=SIX, 2=EIGHT
  let type = 2 // 1=HOTP, 2=TOTP

  while (pos < buf.length) {
    const [tag, afterTag] = readVarint(buf, pos)
    pos = afterTag
    const fieldNumber = tag >>> 3
    const wireType = tag & 0x07

    if (fieldNumber === 1 && wireType === 2) {
      const [len, start] = readVarint(buf, pos)
      secretBytes = buf.slice(start, start + len)
      pos = start + len
    } else if (fieldNumber === 2 && wireType === 2) {
      const [len, start] = readVarint(buf, pos)
      name = decoder.decode(buf.slice(start, start + len))
      pos = start + len
    } else if (fieldNumber === 3 && wireType === 2) {
      const [len, start] = readVarint(buf, pos)
      issuer = decoder.decode(buf.slice(start, start + len))
      pos = start + len
    } else if (fieldNumber === 4 && wireType === 0) {
      const [val, next] = readVarint(buf, pos)
      algorithm = val
      pos = next
    } else if (fieldNumber === 5 && wireType === 0) {
      const [val, next] = readVarint(buf, pos)
      digits = val
      pos = next
    } else if (fieldNumber === 6 && wireType === 0) {
      const [val, next] = readVarint(buf, pos)
      type = val
      pos = next
    } else {
      pos = skipField(buf, pos, wireType)
    }
  }

  // Only TOTP (type === 2) is supported.
  if (type === 1 || !secretBytes || secretBytes.length === 0) {
    return { entry: null, skipped: true }
  }

  let finalIssuer = issuer.trim()
  let finalLabel = name.trim()
  if (finalLabel.includes(':')) {
    const colon = finalLabel.indexOf(':')
    const prefix = finalLabel.slice(0, colon).trim()
    finalLabel = finalLabel.slice(colon + 1).trim()
    if (!finalIssuer) finalIssuer = prefix
  }

  return {
    entry: makeEntry({
      issuer: finalIssuer || finalLabel || 'Account',
      label: finalLabel || finalIssuer || 'Account',
      secret: encodeBase32(secretBytes),
      algorithm: toAlgorithm(algorithm),
      digits: digits === 2 ? 8 : 6,
      period: 30,
    }),
    skipped: false,
  }
}

export function parseGoogleMigrationUri(raw: string): ImportResult {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new Error('Invalid Google Authenticator migration URI.')
  }

  const dataParam = url.searchParams.get('data')
  if (!dataParam) {
    throw new Error('Migration URI is missing its data parameter.')
  }

  const normalizedB64 = dataParam.replace(/\s+/g, '+').replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalizedB64)
  const buf = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    buf[i] = binary.charCodeAt(i)
  }

  const entries: TotpEntry[] = []
  let skipped = 0
  let pos = 0

  while (pos < buf.length) {
    const [tag, afterTag] = readVarint(buf, pos)
    pos = afterTag
    const fieldNumber = tag >>> 3
    const wireType = tag & 0x07

    if (fieldNumber === 1 && wireType === 2) {
      const [len, start] = readVarint(buf, pos)
      const parsed = parseOtpParameters(buf.slice(start, start + len))
      if (parsed.entry) entries.push(parsed.entry)
      else if (parsed.skipped) skipped++
      pos = start + len
    } else {
      pos = skipField(buf, pos, wireType)
    }
  }

  if (entries.length === 0 && skipped === 0) {
    throw new Error('No accounts found in migration QR code.')
  }
  return { entries, skipped }
}

/* =====================================================================
   2FAS Authenticator (.2fas) JSON backup parser
   ===================================================================== */

interface TwoFasService {
  name?: string
  secret?: string
  otp?: {
    label?: string
    account?: string
    issuer?: string
    digits?: number
    period?: number
    algorithm?: string
    tokenType?: string
  }
}

interface TwoFasBackup {
  services?: TwoFasService[]
  servicesEncrypted?: string
}

export function parseTwoFasJson(raw: string): ImportResult {
  let json: TwoFasBackup
  try {
    json = JSON.parse(raw) as TwoFasBackup
  } catch {
    throw new Error('Invalid JSON backup file.')
  }

  if (json.servicesEncrypted && (!Array.isArray(json.services) || json.services.length === 0)) {
    throw new Error(
      'This .2fas backup is encrypted. Export an unencrypted backup from 2FAS to import.',
    )
  }

  if (!Array.isArray(json.services)) {
    throw new Error('Unrecognized JSON format. Expected a 2FAS backup with a services array.')
  }

  const entries: TotpEntry[] = []
  let skipped = 0

  for (const svc of json.services) {
    const tokenType = (svc.otp?.tokenType ?? 'TOTP').toUpperCase()
    if (tokenType !== 'TOTP' || !svc.secret) {
      skipped++
      continue
    }

    const secret = normalizeSecret(svc.secret)
    try {
      decodeBase32(secret)
    } catch {
      skipped++
      continue
    }

    const issuer = svc.otp?.issuer?.trim() || svc.name?.trim() || 'Account'
    const label = svc.otp?.account?.trim() || svc.otp?.label?.trim() || svc.name?.trim() || issuer

    entries.push(
      makeEntry({
        issuer,
        label,
        secret,
        algorithm: toAlgorithm(svc.otp?.algorithm),
        digits: toDigits(svc.otp?.digits),
        period: toPeriod(svc.otp?.period),
      }),
    )
  }

  if (entries.length === 0) {
    throw new Error('No importable TOTP accounts found in this backup.')
  }
  return { entries, skipped }
}

/* =====================================================================
   Unified parser for QR strings, files, and pasted text
   ===================================================================== */

export function parseAny2faImport(raw: string): ImportResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('Nothing to import.')
  }

  if (trimmed.startsWith('{')) {
    return parseTwoFasJson(trimmed)
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))

  const entries: TotpEntry[] = []
  let skipped = 0

  for (const line of lines) {
    if (line.startsWith('otpauth-migration://')) {
      const migrated = parseGoogleMigrationUri(line)
      entries.push(...migrated.entries)
      skipped += migrated.skipped
      continue
    }

    if (line.startsWith('otpauth://')) {
      try {
        const parsed = parseOtpAuthUri(line)
        entries.push(makeEntry(parsed))
      } catch {
        skipped++
      }
      continue
    }

    skipped++
  }

  if (entries.length === 0) {
    throw new Error(
      'No supported 2FA accounts found. Use .2fas JSON, otpauth:// URIs, or a Google Authenticator migration URI.',
    )
  }

  return { entries, skipped }
}
