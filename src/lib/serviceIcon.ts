const DB_NAME = 'vaultic-icons'
const DB_VERSION = 2
const STORE_NAME = 'icons'
const MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000

export type IconTheme = 'light' | 'dark'

interface CachedIcon {
  slug: string
  dataUrl: string | null
  cachedAt: number
}

const memoryCache = new Map<string, CachedIcon>()
const inFlight = new Map<string, Promise<string | null>>()

function openIconDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slug' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Icon cache unavailable'))
  })
}

async function readCached(key: string): Promise<CachedIcon | null> {
  const mem = memoryCache.get(key)
  if (mem) return mem

  try {
    const db = await openIconDb()
    return await new Promise<CachedIcon | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => {
        const result = (req.result as CachedIcon | undefined) ?? null
        if (result) memoryCache.set(key, result)
        resolve(result)
      }
      req.onerror = () => resolve(null)
      tx.oncomplete = () => db.close()
    })
  } catch {
    return null
  }
}

async function writeCached(entry: CachedIcon): Promise<void> {
  memoryCache.set(entry.slug, entry)
  try {
    const db = await openIconDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(entry)
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        resolve()
      }
    })
  } catch {
    // Ignore cache write errors; icon still renders in memory.
  }
}

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function getCandidateSlugs(name: string, url?: string): string[] {
  const candidates: string[] = []
  const push = (s: string) => {
    const clean = slugify(s)
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean)
    }
  }

  if (name) {
    push(name)
    push(name.replace(/\s+/g, ''))
    const firstWord = name.trim().split(/[\s:/()-]+/)[0]
    if (firstWord && firstWord.length >= 2) push(firstWord)
  }

  if (url) {
    try {
      const parsed = new URL(url.startsWith('http') ? url : `https://${url}`)
      const host = parsed.hostname.replace(/^www\./, '')
      const root = host.split('.')[0]
      if (root && root.length >= 2) push(root)
    } catch {
      // Ignore malformed URLs.
    }
  }

  return candidates
}

function svgToDataUrl(rawSvg: string): string | null {
  const trimmed = rawSvg.trim()
  if (!trimmed.startsWith('<svg') || /<script[\s>]/i.test(trimmed)) {
    return null
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`
}

async function fetchVariant(slug: string, variant: 'light' | 'dark' | 'default'): Promise<string | null> {
  const key = `${slug}:${variant}`
  const cached = await readCached(key)
  if (cached) {
    if (cached.dataUrl) return cached.dataUrl
    if (Date.now() - cached.cachedAt < MISS_TTL_MS) return null
  }

  if (!navigator.onLine) return null

  const existing = inFlight.get(key)
  if (existing) return existing

  const promise = (async () => {
    try {
      const res = await fetch(
        `https://thesvg.org/icons/${encodeURIComponent(slug)}/${variant}.svg`,
        { mode: 'cors' },
      )
      if (!res.ok) {
        await writeCached({ slug: key, dataUrl: null, cachedAt: Date.now() })
        return null
      }
      const text = await res.text()
      const dataUrl = svgToDataUrl(text)
      await writeCached({ slug: key, dataUrl, cachedAt: Date.now() })
      return dataUrl
    } catch {
      return null
    } finally {
      inFlight.delete(key)
    }
  })()

  inFlight.set(key, promise)
  return promise
}

export async function resolveServiceIcon(
  name: string,
  url: string | undefined,
  theme: IconTheme,
): Promise<string | null> {
  const slugs = getCandidateSlugs(name, url)
  for (const slug of slugs) {
    const themed = await fetchVariant(slug, theme)
    if (themed) return themed
    const fallback = await fetchVariant(slug, 'default')
    if (fallback) return fallback
  }
  return null
}
