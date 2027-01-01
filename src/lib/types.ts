export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512'

export interface TotpEntry {
  id: string
  issuer: string
  label: string
  secret: string
  algorithm: TotpAlgorithm
  digits: 6 | 7 | 8
  period: number
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

export interface PasswordEntry {
  id: string
  title: string
  username: string
  password: string
  url: string
  notes: string
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

export interface NoteEntry {
  id: string
  title: string
  content: string
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

export interface VaultData {
  version: 1
  updatedAt: number
  totp: TotpEntry[]
  passwords: PasswordEntry[]
  notes: NoteEntry[]
}

export interface EncryptedEnvelope {
  v: 1
  alg: 'AES-256-GCM'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
  updatedAt: number
}

export interface AppSettings {
  autoLockMinutes: number
  lockOnHidden: boolean
  driveFileId: string | null
  lastSyncedAt: number | null
}

export type ActiveTab = 'totp' | 'passwords' | 'notes' | 'settings'
