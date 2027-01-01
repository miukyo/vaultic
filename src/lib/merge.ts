import type {
  NoteEntry,
  PasswordEntry,
  TotpEntry,
  VaultData,
} from './types'

function mergeByUpdatedAt<T extends { id: string; updatedAt: number }>(
  local: T[],
  remote: T[],
): T[] {
  const map = new Map<string, T>()
  for (const item of local) {
    map.set(item.id, item)
  }
  for (const item of remote) {
    const existing = map.get(item.id)
    if (!existing || item.updatedAt > existing.updatedAt) {
      map.set(item.id, item)
    }
  }
  return Array.from(map.values())
}

export function mergeVaultData(local: VaultData, remote: VaultData): VaultData {
  return {
    version: 1,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt, Date.now()),
    totp: mergeByUpdatedAt<TotpEntry>(local.totp, remote.totp),
    passwords: mergeByUpdatedAt<PasswordEntry>(local.passwords, remote.passwords),
    notes: mergeByUpdatedAt<NoteEntry>(local.notes, remote.notes),
  }
}

export function activeItems<T extends { deletedAt?: number }>(items: T[]): T[] {
  return items.filter((item) => !item.deletedAt)
}

export async function copySensitiveText(
  text: string,
  clearAfterMs = 25_000,
): Promise<void> {
  await navigator.clipboard.writeText(text)
  if (clearAfterMs > 0) {
    window.setTimeout(async () => {
      try {
        const current = await navigator.clipboard.readText()
        if (current === text) {
          await navigator.clipboard.writeText('')
        }
      } catch {
        // Clipboard read permission may be denied; skip silent clear.
      }
    }, clearAfterMs)
  }
}
