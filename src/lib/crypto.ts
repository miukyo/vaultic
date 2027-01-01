import type { EncryptedEnvelope, VaultData } from './types'

export const PBKDF2_ITERATIONS = 600_000
const SALT_BYTES = 16
const IV_BYTES = 12
const ENVELOPE_AAD = new TextEncoder().encode('vaultic:v1:aes-256-gcm')

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64)
  const buf = new ArrayBuffer(binary.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

export async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function generateSalt(): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(SALT_BYTES)
  return crypto.getRandomValues(new Uint8Array(buf))
}

export async function encryptVault(
  data: VaultData,
  key: CryptoKey,
  salt: Uint8Array<ArrayBuffer>,
  iterations = PBKDF2_ITERATIONS,
): Promise<EncryptedEnvelope> {
  const ivBuf = new ArrayBuffer(IV_BYTES)
  const iv = crypto.getRandomValues(new Uint8Array(ivBuf))
  const plaintext = new TextEncoder().encode(JSON.stringify(data))

  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: ENVELOPE_AAD },
    key,
    plaintext,
  )

  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    updatedAt: data.updatedAt,
  }
}

export async function decryptVaultWithKey(
  envelope: EncryptedEnvelope,
  key: CryptoKey,
): Promise<VaultData> {
  const iv = base64ToBytes(envelope.iv)
  const ciphertext = base64ToBytes(envelope.ciphertext)

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: ENVELOPE_AAD },
    key,
    ciphertext,
  )

  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as VaultData
  if (!parsed || parsed.version !== 1) {
    throw new Error('Unsupported vault format.')
  }
  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    totp: Array.isArray(parsed.totp) ? parsed.totp : [],
    passwords: Array.isArray(parsed.passwords) ? parsed.passwords : [],
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
  }
}

export async function decryptVault(
  envelope: EncryptedEnvelope,
  password: string,
): Promise<{ data: VaultData; key: CryptoKey; salt: Uint8Array<ArrayBuffer> }> {
  if (!envelope || envelope.v !== 1 || envelope.alg !== 'AES-256-GCM') {
    throw new Error('Invalid or unsupported encrypted vault file.')
  }
  const salt = base64ToBytes(envelope.salt)
  const iterations = Math.max(100_000, envelope.iterations || PBKDF2_ITERATIONS)
  const key = await deriveKey(password, salt, iterations)
  const data = await decryptVaultWithKey(envelope, key)
  return { data, key, salt }
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    v.v === 1 &&
    v.alg === 'AES-256-GCM' &&
    v.kdf === 'PBKDF2-SHA256' &&
    typeof v.iterations === 'number' &&
    typeof v.salt === 'string' &&
    typeof v.iv === 'string' &&
    typeof v.ciphertext === 'string' &&
    typeof v.updatedAt === 'number'
  )
}

export function createId(): string {
  return crypto.randomUUID()
}

export interface GeneratorOptions {
  length: number
  uppercase: boolean
  lowercase: boolean
  numbers: boolean
  symbols: boolean
}

const CHARSETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{}:;,.?',
}

function randomIndex(max: number): number {
  const range = 0x100000000
  const limit = range - (range % max)
  const arr = new Uint32Array(1)
  let value: number
  do {
    crypto.getRandomValues(arr)
    value = arr[0]
  } while (value >= limit)
  return value % max
}

export function generatePassword(opts: GeneratorOptions): string {
  const pools: string[] = []
  if (opts.lowercase) pools.push(CHARSETS.lowercase)
  if (opts.uppercase) pools.push(CHARSETS.uppercase)
  if (opts.numbers) pools.push(CHARSETS.numbers)
  if (opts.symbols) pools.push(CHARSETS.symbols)
  if (pools.length === 0) pools.push(CHARSETS.lowercase, CHARSETS.numbers)

  const combined = pools.join('')
  const length = Math.max(8, Math.min(64, Math.round(opts.length)))
  const chars: string[] = []

  // Guarantee at least one character from each enabled set.
  for (const pool of pools) {
    if (chars.length < length) {
      chars.push(pool[randomIndex(pool.length)])
    }
  }
  while (chars.length < length) {
    chars.push(combined[randomIndex(combined.length)])
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }
  return chars.join('')
}

export interface PasswordStrength {
  score: number
  label: 'Weak' | 'Fair' | 'Good' | 'Strong'
  className: 'meter-weak' | 'meter-fair' | 'meter-good' | 'meter-strong'
}

export function estimateStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: 'Weak', className: 'meter-weak' }
  }
  let pool = 0
  if (/[a-z]/.test(password)) pool += 26
  if (/[A-Z]/.test(password)) pool += 26
  if (/\d/.test(password)) pool += 10
  if (/[^a-zA-Z0-9]/.test(password)) pool += 32

  const entropy = password.length * Math.log2(Math.max(pool, 1))
  const score = Math.min(100, Math.round((entropy / 110) * 100))

  if (entropy < 40) return { score, label: 'Weak', className: 'meter-weak' }
  if (entropy < 60) return { score, label: 'Fair', className: 'meter-fair' }
  if (entropy < 85) return { score, label: 'Good', className: 'meter-good' }
  return { score, label: 'Strong', className: 'meter-strong' }
}

export function createEmptyVault(): VaultData {
  return {
    version: 1,
    updatedAt: Date.now(),
    totp: [],
    passwords: [],
    notes: [],
  }
}
