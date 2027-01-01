import type { TotpAlgorithm } from './types'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function normalizeSecret(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z2-7]/g, '')
}

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let output = ''

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

export function decodeBase32(input: string): Uint8Array<ArrayBuffer> {
  const cleaned = normalizeSecret(input)
  if (!cleaned) {
    throw new Error('Secret key is empty or invalid Base32.')
  }

  let bits = 0
  let value = 0
  const out: number[] = []

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i])
    if (idx === -1) {
      throw new Error(`Invalid Base32 character: ${cleaned[i]}`)
    }
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }

  const buf = new ArrayBuffer(out.length)
  const bytes = new Uint8Array(buf)
  bytes.set(out)
  return bytes
}

export async function generateTotp(
  secret: string,
  options: {
    algorithm?: TotpAlgorithm
    digits?: 6 | 7 | 8
    period?: number
    timestampMs?: number
  } = {},
): Promise<string> {
  const algorithm = options.algorithm ?? 'SHA-1'
  const digits = options.digits ?? 6
  const period = options.period ?? 30
  const timestampMs = options.timestampMs ?? Date.now()

  const keyBytes = decodeBase32(secret)
  const counter = Math.floor(timestampMs / 1000 / period)

  const counterBuf = new ArrayBuffer(8)
  const view = new DataView(counterBuf)
  view.setUint32(0, Math.floor(counter / 0x100000000), false)
  view.setUint32(4, counter >>> 0, false)

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign'],
  )

  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, counterBuf))
  const offset = sig[sig.length - 1] & 0x0f
  const binCode =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff)

  const otp = binCode % Math.pow(10, digits)
  return otp.toString().padStart(digits, '0')
}

export function formatTotpCode(code: string): string {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`
  return code
}

export interface ParsedOtpAuth {
  issuer: string
  label: string
  secret: string
  algorithm: TotpAlgorithm
  digits: 6 | 7 | 8
  period: number
}

export function parseOtpAuthUri(raw: string): ParsedOtpAuth {
  const trimmed = raw.trim()
  if (trimmed.startsWith('otpauth-migration://')) {
    throw new Error(
      'Google Authenticator bulk migration QR codes are not supported yet. Export each account individually.',
    )
  }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error('QR code does not contain a valid otpauth:// URI.')
  }

  if (url.protocol !== 'otpauth:' || url.hostname.toLowerCase() !== 'totp') {
    throw new Error('Only TOTP (otpauth://totp/) QR codes are supported.')
  }

  const secretRaw = url.searchParams.get('secret')
  if (!secretRaw) {
    throw new Error('QR code is missing a secret key.')
  }
  const secret = normalizeSecret(secretRaw)
  // Validate Base32 immediately.
  decodeBase32(secret)

  const rawPath = decodeURIComponent(url.pathname.replace(/^\//, ''))
  let issuer = url.searchParams.get('issuer')?.trim() ?? ''
  let label = rawPath.trim()

  if (rawPath.includes(':')) {
    const colon = rawPath.indexOf(':')
    const pathIssuer = rawPath.slice(0, colon).trim()
    label = rawPath.slice(colon + 1).trim()
    if (!issuer) issuer = pathIssuer
  }

  const algParam = (url.searchParams.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '')
  let algorithm: TotpAlgorithm = 'SHA-1'
  if (algParam === 'SHA256') algorithm = 'SHA-256'
  else if (algParam === 'SHA512') algorithm = 'SHA-512'

  const digitsParam = Number(url.searchParams.get('digits') ?? 6)
  const digits: 6 | 7 | 8 =
    digitsParam === 7 ? 7 : digitsParam === 8 ? 8 : 6

  const periodParam = Number(url.searchParams.get('period') ?? 30)
  const period =
    Number.isFinite(periodParam) && periodParam >= 10 && periodParam <= 120
      ? Math.round(periodParam)
      : 30

  return {
    issuer: issuer || label || 'Account',
    label: label || issuer || 'Account',
    secret,
    algorithm,
    digits,
    period,
  }
}
