import { createSignal } from 'solid-js'
import { Button } from '@ui-sdk/solid/button'
import { isEncryptedEnvelope } from '../lib/crypto'
import type { EncryptedEnvelope } from '../lib/types'
import { CloudIcon, KeyIcon, NoteIcon, ShieldIcon, UploadIcon } from './Icons'

interface LandingPageProps {
  online: boolean
  onGetStarted: () => void
  onRestoreDrive: () => Promise<void>
  onImportBackup: (envelope: EncryptedEnvelope) => Promise<void>
  onNotify: (title: string, description?: string) => void
}

export function LandingPage(props: LandingPageProps) {
  const [restoring, setRestoring] = createSignal(false)

  const handleRestoreDrive = async () => {
    setRestoring(true)
    try {
      await props.onRestoreDrive()
    } catch (err) {
      props.onNotify(
        'Drive restore failed',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRestoring(false)
    }
  }

  const handleImportFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      if (!isEncryptedEnvelope(parsed)) {
        props.onNotify('Invalid backup', 'Choose a Vaultic encrypted JSON file.')
        return
      }
      await props.onImportBackup(parsed)
    } catch (err) {
      props.onNotify('Import failed', err instanceof Error ? err.message : undefined)
    }
  }

  return (
    <main class="lock-screen">
      <div class="landing-shell view-enter">
        <div class="landing-hero">
          <img src="/icon.svg" alt="" width="64" height="64" />
          <h1>Vaultic</h1>
          <p>2FA codes, passwords, and notes — encrypted offline on your device.</p>
        </div>

        <div class="grouped-list landing-features">
          <div class="list-row">
            <div class="avatar-monogram" aria-hidden="true">
              <ShieldIcon size={20} />
            </div>
            <div class="list-row-main">
              <span class="list-row-title">2FA Codes</span>
              <span class="list-row-subtitle">Scan QR or import .2fas &amp; Google Auth</span>
            </div>
          </div>

          <div class="list-row">
            <div class="avatar-monogram" aria-hidden="true">
              <KeyIcon size={20} />
            </div>
            <div class="list-row-main">
              <span class="list-row-title">Passwords</span>
              <span class="list-row-subtitle">Strong generator &amp; auto-clearing copy</span>
            </div>
          </div>

          <div class="list-row">
            <div class="avatar-monogram" aria-hidden="true">
              <NoteIcon size={20} />
            </div>
            <div class="list-row-main">
              <span class="list-row-title">Notes</span>
              <span class="list-row-subtitle">Notion-style Markdown editor</span>
            </div>
          </div>
        </div>

        <div class="stack" style={{ gap: '10px' }}>
          <Button data-variant="solid" onClick={props.onGetStarted}>
            Get Started
          </Button>
          <Button
            disabled={!props.online || restoring()}
            onClick={() => void handleRestoreDrive()}
          >
            <CloudIcon size={16} />
            <span>{restoring() ? 'Restoring…' : 'Restore from Google Drive'}</span>
          </Button>
          <label
            data-slot="button"
            style={{ cursor: 'pointer', 'justify-content': 'center' }}
          >
            <UploadIcon size={16} />
            <span>Restore Backup File</span>
            <input
              type="file"
              accept="application/json,.json"
              class="sr-only"
              onChange={handleImportFile}
            />
          </label>
        </div>

        <div class="row" style={{ 'justify-content': 'center', gap: '14px' }}>
          <a href="/privacy.html" class="muted" style={{ 'text-decoration': 'none', 'font-size': '0.75rem' }}>
            Privacy Policy
          </a>
          <a href="/terms.html" class="muted" style={{ 'text-decoration': 'none', 'font-size': '0.75rem' }}>
            Terms of Service
          </a>
        </div>
      </div>
    </main>
  )
}
