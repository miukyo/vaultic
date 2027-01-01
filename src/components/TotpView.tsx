import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@ui-sdk/solid/alert-dialog'
import { Button } from '@ui-sdk/solid/button'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/solid/dialog'
import { Field, FieldLabel } from '@ui-sdk/solid/field'
import { Input } from '@ui-sdk/solid/input'
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/solid/segmented-control'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/solid/tabs'
import { createId } from '../lib/crypto'
import { copySensitiveText } from '../lib/merge'
import { decodeQrFromImageFile, decodeQrFromVideoFrame } from '../lib/qr'
import { formatTotpCode, generateTotp, normalizeSecret } from '../lib/totp'
import { parseAny2faImport } from '../lib/totpImport'
import type { TotpAlgorithm, TotpEntry } from '../lib/types'
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  KeyIcon,
  PlusIcon,
  QrIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
  UploadIcon,
} from './Icons'
import { ServiceLogo } from './ServiceLogo'

interface TotpViewProps {
  entries: TotpEntry[]
  addOpen: boolean
  onAddOpenChange: (open: boolean) => void
  onSave: (entry: TotpEntry) => void
  onSaveMany: (entries: TotpEntry[]) => void
  onDelete: (id: string) => void
  onNotify: (title: string, description?: string) => void
}

function CountdownRing(props: { remaining: number; period: number }) {
  const radius = 11
  const circumference = 2 * Math.PI * radius
  const progress = () => Math.max(0, Math.min(1, props.remaining / Math.max(props.period, 1)))
  const expiring = () => props.remaining <= 5

  return (
    <svg class="totp-ring" viewBox="0 0 28 28" aria-hidden="true">
      <circle
        cx="14"
        cy="14"
        r={radius}
        fill="none"
        stroke="var(--fill-3)"
        stroke-width="2.5"
      />
      <circle
        cx="14"
        cy="14"
        r={radius}
        fill="none"
        stroke={expiring() ? 'var(--danger-fill)' : 'var(--accent-fill)'}
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-dasharray={`${circumference}`}
        stroke-dashoffset={`${circumference * (1 - progress())}`}
        transform="rotate(-90 14 14)"
      />
      <text
        x="14"
        y="17.5"
        text-anchor="middle"
        font-size="9"
        font-weight="700"
        fill={expiring() ? 'var(--danger-text)' : 'var(--label-2)'}
      >
        {props.remaining}
      </text>
    </svg>
  )
}

export function TotpView(props: TotpViewProps) {
  const [query, setQuery] = createSignal('')
  const [nowMs, setNowMs] = createSignal(Date.now())
  const [codes, setCodes] = createSignal<Record<string, string>>({})
  const [copiedId, setCopiedId] = createSignal<string | null>(null)
  const [deleteTarget, setDeleteTarget] = createSignal<TotpEntry | null>(null)

  // Add dialog state
  const [addTab, setAddTab] = createSignal<string>('scan')
  const [issuer, setIssuer] = createSignal('')
  const [label, setLabel] = createSignal('')
  const [secret, setSecret] = createSignal('')
  const [algorithm, setAlgorithm] = createSignal<TotpAlgorithm>('SHA-1')
  const [digits, setDigits] = createSignal<'6' | '8'>('6')
  const [period, setPeriod] = createSignal('30')
  const [formError, setFormError] = createSignal('')
  const [scanStatus, setScanStatus] = createSignal('')
  const [importText, setImportText] = createSignal('')
  const [dragActive, setDragActive] = createSignal(false)
  const [importDragActive, setImportDragActive] = createSignal(false)

  let videoRef: HTMLVideoElement | undefined
  let scanTimer: number | undefined
  let activeStream: MediaStream | null = null

  const stopCamera = () => {
    if (scanTimer !== undefined) {
      window.clearInterval(scanTimer)
      scanTimer = undefined
    }
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop())
      activeStream = null
    }
    if (videoRef) {
      videoRef.srcObject = null
    }
  }

  onCleanup(() => {
    stopCamera()
  })

  // Tick every second for TOTP countdown and refresh codes when step changes
  const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
  onCleanup(() => window.clearInterval(timer))

  createEffect(
    () => {
      const entries = props.entries
      const currentNow = nowMs()
      const bucket = entries.map((e) => `${e.id}:${Math.floor(currentNow / 1000 / e.period)}`).join('|')
      return { entries, currentNow, bucket }
    },
    ({ entries, currentNow, bucket }) => {
      if (!bucket) {
        setCodes({})
        return
      }
      let cancelled = false
      Promise.all(
        entries.map(async (entry) => {
          try {
            const code = await generateTotp(entry.secret, {
              algorithm: entry.algorithm,
              digits: entry.digits,
              period: entry.period,
              timestampMs: currentNow,
            })
            return [entry.id, code] as const
          } catch {
            return [entry.id, '------'] as const
          }
        }),
      ).then((pairs) => {
        if (cancelled) return
        const next: Record<string, string> = {}
        for (const [id, code] of pairs) next[id] = code
        setCodes(next)
      })
      return () => {
        cancelled = true
      }
    },
  )

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase()
    const sorted = [...props.entries].sort((a, b) =>
      `${a.issuer} ${a.label}`.localeCompare(`${b.issuer} ${b.label}`),
    )
    if (!q) return sorted
    return sorted.filter(
      (e) =>
        e.issuer.toLowerCase().includes(q) ||
        e.label.toLowerCase().includes(q),
    )
  })

  const resetForm = () => {
    setIssuer('')
    setLabel('')
    setSecret('')
    setAlgorithm('SHA-1')
    setDigits('6')
    setPeriod('30')
    setFormError('')
    setScanStatus('')
    setImportText('')
  }

  const commitImported = (raw: string) => {
    const { entries, skipped } = parseAny2faImport(raw)
    const existingSecrets = new Set(props.entries.map((e) => normalizeSecret(e.secret)))
    const toAdd: TotpEntry[] = []
    let dupes = 0

    for (const entry of entries) {
      if (existingSecrets.has(entry.secret)) {
        dupes++
        continue
      }
      existingSecrets.add(entry.secret)
      toAdd.push(entry)
    }

    if (toAdd.length > 0) {
      props.onSaveMany(toAdd)
    }

    stopCamera()
    resetForm()
    props.onAddOpenChange(false)

    if (toAdd.length === 0) {
      props.onNotify('Already in vault', `${dupes} duplicate${dupes === 1 ? '' : 's'} skipped.`)
      return
    }

    const totalSkipped = skipped + dupes
    props.onNotify(
      toAdd.length === 1 ? '2FA account added' : `Imported ${toAdd.length} accounts`,
      totalSkipped > 0 ? `${totalSkipped} skipped.` : undefined,
    )
  }

  const applyScannedUri = (raw: string) => {
    commitImported(raw)
  }

  const startCamera = async () => {
    stopCamera()
    setFormError('')
    setScanStatus('Starting camera…')

    if (!navigator.mediaDevices?.getUserMedia) {
      setScanStatus('')
      setFormError('Camera access is not available in this browser. Upload a QR screenshot or enter the key manually.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      activeStream = stream
      if (!videoRef) {
        stopCamera()
        return
      }
      videoRef.srcObject = stream
      await videoRef.play()
      setScanStatus('Point your camera at a 2FA QR code.')

      const canvas = document.createElement('canvas')
      scanTimer = window.setInterval(() => {
        if (!videoRef) return
        const decoded = decodeQrFromVideoFrame(videoRef, canvas)
        if (!decoded) return
        try {
          applyScannedUri(decoded)
        } catch (err) {
          setFormError(err instanceof Error ? err.message : 'Unsupported QR code.')
        }
      }, 280)
    } catch {
      setScanStatus('')
      setFormError('Camera permission denied or unavailable. Upload a QR screenshot instead.')
    }
  }

  createEffect(
    () => props.addOpen && addTab() === 'scan',
    (shouldScan) => {
      if (shouldScan) {
        queueMicrotask(() => {
          void startCamera()
        })
      } else {
        stopCamera()
      }
    },
  )

  const handleUploadQr = async (file: File | undefined) => {
    if (!file) return
    setFormError('')
    setScanStatus('Scanning screenshot…')
    try {
      const raw = await decodeQrFromImageFile(file)
      applyScannedUri(raw)
    } catch (err) {
      setScanStatus('')
      setFormError(err instanceof Error ? err.message : 'Could not decode QR code.')
    }
  }

  const handleManualSave = (e: SubmitEvent) => {
    e.preventDefault()
    setFormError('')
    const cleaned = normalizeSecret(secret())
    if (!issuer().trim()) {
      setFormError('Enter a service name (for example, GitHub).')
      return
    }
    if (cleaned.length < 8) {
      setFormError('Enter a valid Base32 secret key.')
      return
    }
    const pNum = Math.max(10, Math.min(120, Number(period()) || 30))
    const now = Date.now()
    props.onSave({
      id: createId(),
      issuer: issuer().trim(),
      label: label().trim() || issuer().trim(),
      secret: cleaned,
      algorithm: algorithm(),
      digits: digits() === '8' ? 8 : 6,
      period: pNum,
      createdAt: now,
      updatedAt: now,
    })
    resetForm()
    props.onAddOpenChange(false)
    props.onNotify('2FA account added', issuer().trim())
  }

  const handleCopy = async (entry: TotpEntry) => {
    const code = codes()[entry.id]
    if (!code || code.includes('-')) return
    try {
      await copySensitiveText(code, 25_000)
      setCopiedId(entry.id)
      props.onNotify('Code copied', 'Clipboard clears automatically after 25s.')
      window.setTimeout(() => {
        if (copiedId() === entry.id) setCopiedId(null)
      }, 1800)
    } catch {
      props.onNotify('Copy failed', 'Clipboard permission is blocked.')
    }
  }

  return (
    <div class="stack">
      <div class="search-wrap">
        <SearchIcon />
        <Input
          type="search"
          aria-label="Search 2FA accounts"
          placeholder="Search 2FA accounts…"
          value={query()}
          onValueChange={setQuery}
        />
      </div>

      <Show
        when={filtered().length > 0}
        fallback={
          <div class="empty-state">
            <div class="empty-state-icon">
              <ShieldIcon size={24} />
            </div>
            <h2>{query() ? 'No matches' : 'No 2FA accounts'}</h2>
            <p>
              {query()
                ? 'Try another search.'
                : 'Scan a QR code, upload a screenshot, or add a key.'}
            </p>
            <Show when={!query()}>
              <Button data-variant="solid" onClick={() => props.onAddOpenChange(true)}>
                <PlusIcon size={18} />
                <span>Add 2FA Account</span>
              </Button>
            </Show>
          </div>
        }
      >
        <div class="grouped-list">
          <For each={filtered()}>
            {(entry) => {
              const remaining = () =>
                entry.period - (Math.floor(nowMs() / 1000) % entry.period)
              const code = () => codes()[entry.id] ?? '------'
              return (
                <div class="list-row totp-row">
                  <div class="totp-row-head">
                    <ServiceLogo name={entry.issuer} />
                    <div class="list-row-main">
                      <span class="list-row-title">{entry.issuer}</span>
                      <span class="list-row-subtitle">{entry.label}</span>
                    </div>
                  </div>
                  <div class="totp-row-controls">
                    <div class="totp-code-group">
                      <span
                        class={`totp-code ${remaining() <= 5 ? 'totp-code--expiring' : ''}`}
                        aria-live="off"
                      >
                        {formatTotpCode(code())}
                      </span>
                      <CountdownRing remaining={remaining()} period={entry.period} />
                    </div>
                    <div class="list-row-actions">
                      <Button
                        data-variant="icon"
                        aria-label={`Copy code for ${entry.issuer}`}
                        onClick={() => void handleCopy(entry)}
                      >
                        {copiedId() === entry.id ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                      </Button>
                      <Button
                        data-variant="icon"
                        aria-label={`Delete ${entry.issuer}`}
                        onClick={() => setDeleteTarget(entry)}
                      >
                        <TrashIcon size={18} />
                      </Button>
                    </div>
                  </div>
                </div>
              )
            }}
          </For>
        </div>
      </Show>

      <Dialog
        open={props.addOpen}
        onOpenChange={(open) => {
          props.onAddOpenChange(open)
          if (!open) {
            stopCamera()
            resetForm()
          }
        }}
      >
        <DialogBackdrop />
        <DialogContent>
          <div class="dialog-header">
            <div class="stack" style={{ gap: '4px' }}>
              <DialogTitle>Add 2FA Account</DialogTitle>
            </div>
            <DialogClose data-variant="icon" aria-label="Close">
              <CloseIcon size={18} />
            </DialogClose>
          </div>

          <Tabs value={addTab()} onValueChange={(v) => v && setAddTab(v)}>
            <TabsList aria-label="Add 2FA method">
              <TabsTab value="scan">
                <QrIcon size={16} />
                <span>Scan</span>
              </TabsTab>
              <TabsTab value="upload">
                <UploadIcon size={16} />
                <span>QR File</span>
              </TabsTab>
              <TabsTab value="import">
                <DownloadIcon size={16} />
                <span>Import</span>
              </TabsTab>
              <TabsTab value="manual">
                <KeyIcon size={16} />
                <span>Manual</span>
              </TabsTab>
            </TabsList>

            <TabsPanel value="scan">
              <div class="stack">
                <div class="qr-scanner-box">
                  <video ref={videoRef} playsinline muted />
                  <div class="qr-reticle" />
                </div>
                <Show when={scanStatus()}>
                  <p class="muted" style={{ margin: 0, 'text-align': 'center' }}>
                    {scanStatus()}
                  </p>
                </Show>
              </div>
            </TabsPanel>

            <TabsPanel value="upload">
              <label
                class={`qr-dropzone ${dragActive() ? 'qr-dropzone--active' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  void handleUploadQr(e.dataTransfer?.files?.[0])
                }}
              >
                <UploadIcon size={28} />
                <strong>Choose QR screenshot</strong>
                <span class="muted">Single or Google Authenticator export QR</span>
                <input
                  type="file"
                  accept="image/*"
                  class="sr-only"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0]
                    e.currentTarget.value = ''
                    void handleUploadQr(file)
                  }}
                />
              </label>
            </TabsPanel>

            <TabsPanel value="import">
              <div class="stack">
                <label
                  class={`qr-dropzone ${importDragActive() ? 'qr-dropzone--active' : ''}`}
                  style={{ 'min-height': '116px' }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setImportDragActive(true)
                  }}
                  onDragLeave={() => setImportDragActive(false)}
                  onDrop={async (e) => {
                    e.preventDefault()
                    setImportDragActive(false)
                    const file = e.dataTransfer?.files?.[0]
                    if (!file) return
                    setFormError('')
                    try {
                      commitImported(await file.text())
                    } catch (err) {
                      setFormError(err instanceof Error ? err.message : 'Import failed.')
                    }
                  }}
                >
                  <UploadIcon size={24} />
                  <strong>Drop or choose backup file</strong>
                  <span class="muted">.2fas, .json, or plaintext otpauth:// .txt</span>
                  <input
                    type="file"
                    accept=".2fas,.json,.txt,application/json,text/plain"
                    class="sr-only"
                    onChange={async (e) => {
                      const file = e.currentTarget.files?.[0]
                      e.currentTarget.value = ''
                      if (!file) return
                      setFormError('')
                      try {
                        commitImported(await file.text())
                      } catch (err) {
                        setFormError(err instanceof Error ? err.message : 'Import failed.')
                      }
                    }}
                  />
                </label>

                <Field name="totp-import-text">
                  <FieldLabel>Or paste URIs / JSON</FieldLabel>
                  <textarea
                    data-slot="textarea"
                    rows={4}
                    class="mono"
                    style={{ 'font-size': '0.8rem' }}
                    placeholder={'otpauth://totp/...\notpauth-migration://offline?data=...'}
                    value={importText()}
                    onInput={(e) => setImportText(e.currentTarget.value)}
                  />
                </Field>

                <div class="dialog-footer">
                  <DialogClose>Cancel</DialogClose>
                  <Button
                    type="button"
                    data-variant="solid"
                    disabled={!importText().trim()}
                    onClick={() => {
                      setFormError('')
                      try {
                        commitImported(importText())
                      } catch (err) {
                        setFormError(err instanceof Error ? err.message : 'Import failed.')
                      }
                    }}
                  >
                    Import Accounts
                  </Button>
                </div>
              </div>
            </TabsPanel>

            <TabsPanel value="manual">
              <form class="form-grid" onSubmit={handleManualSave}>
                <Field name="totp-issuer">
                  <FieldLabel>Service</FieldLabel>
                  <Input
                    placeholder="GitHub"
                    value={issuer()}
                    onValueChange={setIssuer}
                    required
                  />
                </Field>
                <Field name="totp-label">
                  <FieldLabel>Account</FieldLabel>
                  <Input
                    placeholder="you@example.com"
                    value={label()}
                    onValueChange={setLabel}
                  />
                </Field>
                <Field name="totp-secret">
                  <FieldLabel>Secret Key (Base32)</FieldLabel>
                  <Input
                    class="mono"
                    placeholder="JBSWY3DPEHPK3PXP"
                    value={secret()}
                    onValueChange={setSecret}
                    required
                  />
                </Field>
                <div class="row-between">
                  <Field>
                    <FieldLabel>Algorithm</FieldLabel>
                    <SegmentedControl
                      value={algorithm()}
                      onValueChange={(v) => v && setAlgorithm(v as TotpAlgorithm)}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="SHA-1">SHA-1</SegmentedControlItem>
                      <SegmentedControlItem value="SHA-256">SHA-256</SegmentedControlItem>
                      <SegmentedControlItem value="SHA-512">SHA-512</SegmentedControlItem>
                    </SegmentedControl>
                  </Field>
                </div>
                <div class="row" style={{ 'justify-content': 'space-between' }}>
                  <Field>
                    <FieldLabel>Digits</FieldLabel>
                    <SegmentedControl
                      value={digits()}
                      onValueChange={(v) => (v === '8' || v === '6') && setDigits(v)}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="6">6</SegmentedControlItem>
                      <SegmentedControlItem value="8">8</SegmentedControlItem>
                    </SegmentedControl>
                  </Field>
                  <Field name="totp-period" style={{ 'max-width': '120px' }}>
                    <FieldLabel>Period (s)</FieldLabel>
                    <Input
                      type="number"
                      min="10"
                      max="120"
                      value={period()}
                      onValueChange={setPeriod}
                    />
                  </Field>
                </div>
                <div class="dialog-footer">
                  <DialogClose>Cancel</DialogClose>
                  <Button type="submit" data-variant="solid">
                    Save Account
                  </Button>
                </div>
              </form>
            </TabsPanel>
          </Tabs>

          <Show when={formError()}>
            <div class="error-banner" role="alert">
              {formError()}
            </div>
          </Show>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget())}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Delete {deleteTarget()?.issuer}?</AlertDialogTitle>
          <AlertDialogDescription>
            Removes this 2FA secret from your vault.
          </AlertDialogDescription>
          <div class="dialog-footer">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <AlertDialogClose
              data-variant="danger"
              value="confirm"
              onClick={() => {
                const target = deleteTarget()
                if (target) {
                  props.onDelete(target.id)
                  props.onNotify('2FA account deleted', target.issuer)
                }
                setDeleteTarget(null)
              }}
            >
              Delete
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
