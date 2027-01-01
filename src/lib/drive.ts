import type { EncryptedEnvelope } from './types'
import { isEncryptedEnvelope } from './crypto'

export const GOOGLE_OAUTH_CLIENT_ID =
  '904665786175-s48ctpmg8scvmnncjprve7l8uq78o1cr.apps.googleusercontent.com'

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const DRIVE_FILE_NAME = 'vaultic-encrypted-vault.json'
const GSI_SRC = 'https://accounts.google.com/gsi/client'

interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface TokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}

interface GoogleAccounts {
  oauth2: {
    initTokenClient: (config: {
      client_id: string
      scope: string
      callback: (resp: TokenResponse) => void
      error_callback?: (err: { type?: string; message?: string }) => void
    }) => TokenClient
    revoke?: (token: string, done?: () => void) => void
  }
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleAccounts
    }
  }
}

let gsiLoadingPromise: Promise<void> | null = null

// Kept only in memory so OAuth access tokens are never written to disk.
let memoryToken: string | null = null
let tokenExpiresAt = 0

function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (gsiLoadingPromise) return gsiLoadingPromise

  gsiLoadingPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GSI_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gsiLoadingPromise = null
      reject(new Error('Could not load Google Identity Services. Check your connection.'))
    }
    document.head.appendChild(script)
  })
  return gsiLoadingPromise
}

export function hasActiveDriveToken(): boolean {
  return Boolean(memoryToken && Date.now() < tokenExpiresAt - 30_000)
}

export function clearDriveToken(): void {
  const token = memoryToken
  memoryToken = null
  tokenExpiresAt = 0
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token)
    } catch {
      // Ignore revoke failures while offline.
    }
  }
}

export async function requestDriveToken(interactive = true): Promise<string> {
  if (!navigator.onLine) {
    throw new Error('You are offline. Google Drive sync will work once you reconnect.')
  }
  if (hasActiveDriveToken() && memoryToken) {
    return memoryToken
  }

  await loadGsiScript()
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) {
    throw new Error('Google Identity Services failed to initialize.')
  }

  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: GOOGLE_OAUTH_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in was cancelled.'))
          return
        }
        memoryToken = resp.access_token
        tokenExpiresAt = Date.now() + (resp.expires_in ?? 3600) * 1000
        resolve(resp.access_token)
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google sign-in failed.'))
      },
    })
    client.requestAccessToken({ prompt: interactive ? '' : 'none' })
  })
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  })
  if (res.status === 401) {
    memoryToken = null
    tokenExpiresAt = 0
    throw new Error('Google Drive session expired. Reconnect and try again.')
  }
  return res
}

async function driveErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } }
    if (json?.error?.message) return `${fallback} (${res.status}): ${json.error.message}`
  } catch {
    // Non-JSON error body.
  }
  return `${fallback} (${res.status}).`
}

export async function findDriveVaultFile(
  token: string,
): Promise<{ id: string; modifiedTime?: string } | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${DRIVE_FILE_NAME}' and trashed = false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '1',
  })
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token,
  )
  if (!res.ok) {
    throw new Error(await driveErrorMessage(res, 'Google Drive search failed'))
  }
  const json = (await res.json()) as { files?: Array<{ id: string; modifiedTime?: string }> }
  return json.files?.[0] ?? null
}

export async function downloadDriveEnvelope(
  token: string,
  fileId: string,
): Promise<EncryptedEnvelope> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token,
  )
  if (!res.ok) {
    throw new Error(await driveErrorMessage(res, 'Google Drive download failed'))
  }
  const json: unknown = await res.json()
  if (!isEncryptedEnvelope(json)) {
    throw new Error('Remote Drive file is not a valid Vaultic encrypted vault.')
  }
  return json
}

export async function uploadDriveEnvelope(
  token: string,
  envelope: EncryptedEnvelope,
  existingFileId?: string | null,
): Promise<string> {
  const boundary = `vaultic_${crypto.randomUUID().replace(/-/g, '')}`
  const metadata = existingFileId
    ? { name: DRIVE_FILE_NAME, mimeType: 'application/json' }
    : { name: DRIVE_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(envelope)}\r\n` +
    `--${boundary}--`

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id'

  const res = await driveFetch(url, token, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })

  if (!res.ok) {
    throw new Error(await driveErrorMessage(res, 'Google Drive upload failed'))
  }
  const json = (await res.json()) as { id?: string }
  if (!json.id) throw new Error('Google Drive did not return a file ID.')
  return json.id
}
