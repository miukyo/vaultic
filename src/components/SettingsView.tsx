import { createSignal, For, Show } from 'solid-js'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@ui-sdk/solid/alert-dialog'
import { Button } from '@ui-sdk/solid/button'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/solid/dialog'
import { Field, FieldLabel } from '@ui-sdk/solid/field'
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSlot,
} from '@ui-sdk/solid/otp-input'
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/solid/segmented-control'
import { Switch, SwitchThumb } from '@ui-sdk/solid/switch'
import { isEncryptedEnvelope } from '../lib/crypto'
import type { AppSettings, EncryptedEnvelope } from '../lib/types'
import {
  CloseIcon,
  CloudIcon,
  DownloadIcon,
  LockIcon,
  RefreshIcon,
  UploadIcon,
} from './Icons'

const PIN_SLOTS = [0, 1, 2, 3, 4, 5] as const

interface SettingsViewProps {
  settings: AppSettings
  driveConnected: boolean
  syncing: boolean
  online: boolean
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onChangePassword: (currentPw: string, newPw: string) => Promise<void>
  onLock: () => void
  onConnectDrive: () => Promise<void>
  onDisconnectDrive: () => void
  onSyncDrive: () => Promise<void>
  onExportBackup: () => Promise<void>
  onImportBackup: (envelope: EncryptedEnvelope) => Promise<void>
  onResetVault: () => Promise<void>
  onNotify: (title: string, description?: string) => void
}

export function SettingsView(props: SettingsViewProps) {
  const [pwOpen, setPwOpen] = createSignal(false)
  const [currentPin, setCurrentPin] = createSignal('')
  const [newPin, setNewPin] = createSignal('')
  const [confirmPin, setConfirmPin] = createSignal('')
  const [pwError, setPwError] = createSignal('')
  const [pwBusy, setPwBusy] = createSignal(false)
  const [driveError, setDriveError] = createSignal('')

  const lastSyncedLabel = () => {
    if (!props.settings.lastSyncedAt) return 'Not synced yet'
    return new Date(props.settings.lastSyncedAt).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const handlePasswordSubmit = async (e: SubmitEvent) => {
    e.preventDefault()
    setPwError('')
    if (currentPin().length !== 6) {
      setPwError('Enter your current 6-digit PIN.')
      return
    }
    if (newPin().length !== 6) {
      setPwError('Enter a new 6-digit PIN.')
      return
    }
    if (newPin() !== confirmPin()) {
      setConfirmPin('')
      setPwError('New PINs do not match.')
      return
    }
    setPwBusy(true)
    try {
      await props.onChangePassword(currentPin(), newPin())
      setCurrentPin('')
      setNewPin('')
      setConfirmPin('')
      setPwOpen(false)
      props.onNotify('PIN updated', 'Vault re-encrypted with a new salt.')
    } catch (err) {
      setPwError(
        err instanceof Error && err.name === 'OperationError'
          ? 'Current PIN is incorrect.'
          : err instanceof Error
            ? err.message
            : 'Could not update PIN.',
      )
    } finally {
      setPwBusy(false)
    }
  }

  const handleDriveConnect = async () => {
    setDriveError('')
    try {
      await props.onConnectDrive()
      props.onNotify('Google Drive connected', 'Only the encrypted vault file is synced.')
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Failed to connect Google Drive.')
    }
  }

  const handleDriveSync = async () => {
    setDriveError('')
    try {
      await props.onSyncDrive()
      props.onNotify('Synced with Google Drive', 'Encrypted vault is up to date.')
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Sync failed.')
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
        props.onNotify('Invalid backup file', 'Choose a Vaultic encrypted JSON backup.')
        return
      }
      await props.onImportBackup(parsed)
    } catch (err) {
      props.onNotify('Import failed', err instanceof Error ? err.message : 'Could not read file.')
    }
  }

  return (
    <div class="stack" style={{ gap: '24px' }}>
      <section class="section-group">
        <h2 class="section-label">Security</h2>
        <div class="grouped-list">
          <div class="list-row" style={{ 'flex-wrap': 'wrap' }}>
            <div class="list-row-main">
              <span class="list-row-title">Auto-lock</span>
            </div>
            <SegmentedControl
              value={String(props.settings.autoLockMinutes)}
              onValueChange={(v) =>
                v && props.onUpdateSettings({ autoLockMinutes: Number(v) })
              }
            >
              <SegmentedControlIndicator />
              <SegmentedControlItem value="1">1m</SegmentedControlItem>
              <SegmentedControlItem value="5">5m</SegmentedControlItem>
              <SegmentedControlItem value="15">15m</SegmentedControlItem>
              <SegmentedControlItem value="0">Never</SegmentedControlItem>
            </SegmentedControl>
          </div>

          <div class="list-row">
            <div class="list-row-main">
              <span class="list-row-title">Lock on Background</span>
            </div>
            <Switch
              checked={props.settings.lockOnHidden}
              onCheckedChange={(checked) =>
                props.onUpdateSettings({ lockOnHidden: checked })
              }
              aria-label="Lock when backgrounded"
            >
              <SwitchThumb />
            </Switch>
          </div>

          <div class="list-row" style={{ 'flex-wrap': 'wrap' }}>
            <div class="list-row-main">
              <span class="list-row-title">Vault PIN</span>
            </div>
            <div class="row">
              <Dialog open={pwOpen()} onOpenChange={setPwOpen}>
                <DialogTrigger>Change PIN</DialogTrigger>
                <DialogBackdrop />
                <DialogContent>
                  <div class="dialog-header">
                    <div class="stack" style={{ gap: '4px' }}>
                      <DialogTitle>Change PIN</DialogTitle>
                      <DialogDescription>Not recoverable if forgotten.</DialogDescription>
                    </div>
                    <DialogClose data-variant="icon" aria-label="Close">
                      <CloseIcon size={18} />
                    </DialogClose>
                  </div>
                  <form class="form-grid" onSubmit={handlePasswordSubmit}>
                    <Field class="pin-field">
                      <FieldLabel>Current PIN</FieldLabel>
                      <OTPInput
                        maxLength={6}
                        pattern="digits"
                        value={currentPin()}
                        onValueChange={setCurrentPin}
                      >
                        <OTPInputGroup>
                          <For each={PIN_SLOTS}>
                            {(index) => <OTPInputSlot index={index} />}
                          </For>
                        </OTPInputGroup>
                      </OTPInput>
                    </Field>
                    <Field class="pin-field">
                      <FieldLabel>New PIN</FieldLabel>
                      <OTPInput
                        maxLength={6}
                        pattern="digits"
                        value={newPin()}
                        onValueChange={setNewPin}
                      >
                        <OTPInputGroup>
                          <For each={PIN_SLOTS}>
                            {(index) => <OTPInputSlot index={index} />}
                          </For>
                        </OTPInputGroup>
                      </OTPInput>
                    </Field>
                    <Field class="pin-field">
                      <FieldLabel>Confirm New PIN</FieldLabel>
                      <OTPInput
                        maxLength={6}
                        pattern="digits"
                        value={confirmPin()}
                        onValueChange={setConfirmPin}
                      >
                        <OTPInputGroup>
                          <For each={PIN_SLOTS}>
                            {(index) => <OTPInputSlot index={index} />}
                          </For>
                        </OTPInputGroup>
                      </OTPInput>
                    </Field>
                    <Show when={pwError()}>
                      <div class="error-banner" role="alert" style={{ 'text-align': 'center' }}>
                        {pwError()}
                      </div>
                    </Show>
                    <div class="dialog-footer">
                      <DialogClose>Cancel</DialogClose>
                      <Button type="submit" data-variant="solid" disabled={pwBusy()}>
                        {pwBusy() ? 'Updating…' : 'Update PIN'}
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>

              <Button onClick={props.onLock}>
                <LockIcon size={16} />
                <span>Lock Now</span>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section class="section-group">
        <h2 class="section-label">Google Drive Sync</h2>
        <div class="grouped-list" style={{ padding: '16px', gap: '14px' }}>
          <div class="row-between">
            <div class="row">
              <CloudIcon size={20} />
              <div class="stack" style={{ gap: '2px' }}>
                <span class="list-row-title">App Data Folder</span>
                <span class="list-row-subtitle">{lastSyncedLabel()}</span>
              </div>
            </div>
            <span class={`status-pill ${props.driveConnected ? 'status-pill--ok' : ''}`}>
              {!props.online
                ? 'Offline'
                : props.driveConnected
                  ? 'Connected'
                  : 'Not connected'}
            </span>
          </div>

          <Show when={driveError()}>
            <div class="error-banner" role="alert">
              {driveError()}
            </div>
          </Show>

          <div class="row">
            <Show
              when={props.driveConnected}
              fallback={
                <Button
                  data-variant="solid"
                  disabled={!props.online}
                  onClick={() => void handleDriveConnect()}
                >
                  <CloudIcon size={16} />
                  <span>Connect Google Drive</span>
                </Button>
              }
            >
              <Button
                data-variant="solid"
                disabled={!props.online || props.syncing}
                onClick={() => void handleDriveSync()}
              >
                <RefreshIcon size={16} />
                <span>{props.syncing ? 'Syncing…' : 'Sync Now'}</span>
              </Button>
              <Button onClick={props.onDisconnectDrive}>Disconnect</Button>
            </Show>
          </div>
        </div>
      </section>

      <section class="section-group">
        <h2 class="section-label">Backup &amp; Data</h2>
        <div class="grouped-list">
          <div class="list-row" style={{ 'flex-wrap': 'wrap' }}>
            <div class="list-row-main">
              <span class="list-row-title">Encrypted Backup</span>
            </div>
            <div class="row">
              <Button onClick={() => void props.onExportBackup()}>
                <DownloadIcon size={16} />
                <span>Export</span>
              </Button>
              <label
                data-slot="button"
                style={{ cursor: 'pointer' }}
              >
                <UploadIcon size={16} />
                <span>Import</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  class="sr-only"
                  onChange={handleImportFile}
                />
              </label>
            </div>
          </div>

          <div class="list-row" style={{ 'flex-wrap': 'wrap' }}>
            <div class="list-row-main">
              <span class="list-row-title">Reset Local Vault</span>
            </div>
            <AlertDialog>
              <AlertDialogTrigger data-variant="danger-soft">Reset</AlertDialogTrigger>
              <AlertDialogBackdrop />
              <AlertDialogContent>
                <AlertDialogTitle>Erase local vault?</AlertDialogTitle>
                <AlertDialogDescription>
                  Deletes your local vault. Export a backup or sync first.
                </AlertDialogDescription>
                <div class="dialog-footer">
                  <AlertDialogClose>Cancel</AlertDialogClose>
                  <AlertDialogClose
                    data-variant="danger"
                    value="confirm"
                    onClick={() => void props.onResetVault()}
                  >
                    Erase
                  </AlertDialogClose>
                </div>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </section>

      <section class="section-group">
        <h2 class="section-label">Legal</h2>
        <div class="grouped-list">
          <a
            href="/privacy.html"
            class="list-row list-row--interactive"
            style={{ 'text-decoration': 'none', color: 'inherit' }}
          >
            <div class="list-row-main">
              <span class="list-row-title">Privacy Policy</span>
            </div>
          </a>
          <a
            href="/terms.html"
            class="list-row list-row--interactive"
            style={{ 'text-decoration': 'none', color: 'inherit' }}
          >
            <div class="list-row-main">
              <span class="list-row-title">Terms of Service</span>
            </div>
          </a>
        </div>
      </section>
    </div>
  )
}
