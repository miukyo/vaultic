import { createEffect, createMemo, createSignal, onCleanup, onSettled, Show } from 'solid-js'
import { Button } from '@ui-sdk/solid/button'
import {
  Toast,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  createToaster,
} from '@ui-sdk/solid/toast'
import {
  createEmptyVault,
  decryptVault,
  decryptVaultWithKey,
  deriveKey,
  encryptVault,
  generateSalt,
  PBKDF2_ITERATIONS,
} from './lib/crypto'
import {
  clearDriveToken,
  downloadDriveEnvelope,
  findDriveVaultFile,
  hasActiveDriveToken,
  requestDriveToken,
  uploadDriveEnvelope,
} from './lib/drive'
import { activeItems, mergeVaultData } from './lib/merge'
import {
  clearEncryptedVault,
  DEFAULT_SETTINGS,
  downloadEncryptedBackup,
  loadEncryptedVault,
  loadSettings,
  saveEncryptedVault,
  saveSettings,
} from './lib/storage'
import type {
  ActiveTab,
  AppSettings,
  EncryptedEnvelope,
  NoteEntry,
  PasswordEntry,
  TotpEntry,
  VaultData,
} from './lib/types'
import {
  DownloadIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  WifiOffIcon,
} from './components/Icons'
import { LandingPage } from './components/LandingPage'
import { LockScreen } from './components/LockScreen'
import { LiquidTabBar } from './components/LiquidTabBar'
import { NotesView } from './components/NotesView'
import { PasswordsView } from './components/PasswordsView'
import { SettingsView } from './components/SettingsView'
import { TotpView } from './components/TotpView'

const TAB_TITLES: Record<ActiveTab, string> = {
  totp: '2FA Codes',
  passwords: 'Passwords',
  notes: 'Notes',
  settings: 'Settings',
}

export function App() {
  const toaster = createToaster()
  onCleanup(() => toaster.dismiss())

  const notify = (title: string, description?: string) => {
    toaster(title, description ? { description } : undefined)
  }

  const [booted, setBooted] = createSignal(false)
  const [hasVault, setHasVault] = createSignal(false)
  const [onboardingStarted, setOnboardingStarted] = createSignal(false)
  const [envelope, setEnvelope] = createSignal<EncryptedEnvelope | null>(null)
  const [vaultKey, setVaultKey] = createSignal<CryptoKey | null>(null)
  const [vaultSalt, setVaultSalt] = createSignal<Uint8Array<ArrayBuffer> | null>(null)
  const [vault, setVault] = createSignal<VaultData | null>(null)

  const [settings, setSettings] = createSignal<AppSettings>(DEFAULT_SETTINGS)
  const [activeTab, setActiveTab] = createSignal<ActiveTab>('totp')
  const [online, setOnline] = createSignal(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [scrolled, setScrolled] = createSignal(false)
  const [driveConnected, setDriveConnected] = createSignal(false)
  const [syncing, setSyncing] = createSignal(false)
  const [installPrompt, setInstallPrompt] = createSignal<
    (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null
  >(null)
  const [installed, setInstalled] = createSignal(
    typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as { standalone?: boolean }).standalone === true),
  )

  const [totpAddOpen, setTotpAddOpen] = createSignal(false)
  const [pwAddOpen, setPwAddOpen] = createSignal(false)
  let triggerNewNote: (() => void) | undefined

  let saveTimer: number | undefined
  let idleTimer: number | undefined

  const isUnlocked = () => Boolean(vault() && vaultKey() && vaultSalt())

  onSettled(() => {
    void (async () => {
      try {
        const [storedEnvelope, storedSettings] = await Promise.all([
          loadEncryptedVault(),
          loadSettings(),
        ])
        setEnvelope(storedEnvelope)
        setHasVault(Boolean(storedEnvelope))
        setSettings(storedSettings)
      } catch {
        notify('Storage unavailable', 'Could not open local encrypted storage.')
      } finally {
        setBooted(true)
      }
    })()

    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    const onScroll = () => setScrolled(window.scrollY > 4)
    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(
        e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> },
      )
    }
    const onAppInstalled = () => {
      setInstalled(true)
      setInstallPrompt(null)
      notify('Vaultic installed')
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onAppInstalled)

    const onVisibility = () => {
      if (document.hidden && settings().lockOnHidden && isUnlocked()) {
        lockVault()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    const resetIdle = () => {
      if (idleTimer !== undefined) window.clearTimeout(idleTimer)
      const mins = settings().autoLockMinutes
      if (!isUnlocked() || mins <= 0) return
      idleTimer = window.setTimeout(() => {
        lockVault()
        notify('Vault locked', 'Locked automatically after inactivity.')
      }, mins * 60_000)
    }

    const activityEvents = ['pointerdown', 'keydown', 'scroll'] as const
    for (const ev of activityEvents) {
      window.addEventListener(ev, resetIdle, { passive: true })
    }

    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onAppInstalled)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const ev of activityEvents) {
        window.removeEventListener(ev, resetIdle)
      }
      if (idleTimer !== undefined) window.clearTimeout(idleTimer)
      if (saveTimer !== undefined) window.clearTimeout(saveTimer)
    }
  })

  createEffect(
    () => [settings().autoLockMinutes, isUnlocked()] as const,
    ([mins, unlocked]) => {
      if (idleTimer !== undefined) window.clearTimeout(idleTimer)
      if (unlocked && mins > 0) {
        idleTimer = window.setTimeout(() => {
          lockVault()
          notify('Vault locked', 'Locked automatically after inactivity.')
        }, mins * 60_000)
      }
    },
  )

  const persistNow = async (data: VaultData) => {
    const key = vaultKey()
    const salt = vaultSalt()
    if (!key || !salt) return
    const nextEnv = await encryptVault(data, key, salt, PBKDF2_ITERATIONS)
    await saveEncryptedVault(nextEnv)
    setEnvelope(nextEnv)
    setHasVault(true)
  }

  const commitVault = (updater: (current: VaultData) => VaultData) => {
    const current = vault()
    if (!current) return
    const next = updater(current)
    next.updatedAt = Date.now()
    setVault(next)
    if (saveTimer !== undefined) window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
      void persistNow(next)
    }, 220)
  }

  const lockVault = () => {
    if (saveTimer !== undefined) {
      window.clearTimeout(saveTimer)
      saveTimer = undefined
      const current = vault()
      if (current) void persistNow(current)
    }
    setVault(null)
    setVaultKey(null)
    setVaultSalt(null)
    setTotpAddOpen(false)
    setPwAddOpen(false)
    clearDriveToken()
    setDriveConnected(false)
  }

  const handleCreate = async (password: string) => {
    const salt = generateSalt()
    const key = await deriveKey(password, salt, PBKDF2_ITERATIONS)
    const empty = createEmptyVault()
    const nextEnv = await encryptVault(empty, key, salt, PBKDF2_ITERATIONS)
    await saveEncryptedVault(nextEnv)
    setEnvelope(nextEnv)
    setHasVault(true)
    setVaultSalt(salt)
    setVaultKey(key)
    setVault(empty)
    notify('Vault created', 'Encrypted locally with AES-256-GCM.')
  }

  const handleUnlock = async (password: string) => {
    const env = envelope()
    if (!env) throw new Error('No vault found.')
    const { data, key, salt } = await decryptVault(env, password)
    setVaultSalt(salt)
    setVaultKey(key)
    setVault(data)
  }

  const handleChangePassword = async (currentPw: string, newPw: string) => {
    const env = envelope()
    const current = vault()
    if (!env || !current) throw new Error('Vault is locked.')
    // Re-verify current master password before re-keying.
    await decryptVault(env, currentPw)
    const newSalt = generateSalt()
    const newKey = await deriveKey(newPw, newSalt, PBKDF2_ITERATIONS)
    const updated: VaultData = { ...current, updatedAt: Date.now() }
    const nextEnv = await encryptVault(updated, newKey, newSalt, PBKDF2_ITERATIONS)
    await saveEncryptedVault(nextEnv)
    setVaultSalt(newSalt)
    setVaultKey(newKey)
    setVault(updated)
    setEnvelope(nextEnv)
  }

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    const next = { ...settings(), ...patch }
    setSettings(next)
    void saveSettings(next)
  }

  const handleConnectDrive = async () => {
    await requestDriveToken(true)
    setDriveConnected(hasActiveDriveToken())
  }

  const handleDisconnectDrive = () => {
    clearDriveToken()
    setDriveConnected(false)
    notify('Google Drive disconnected')
  }

  const handleSyncDrive = async () => {
    const current = vault()
    const key = vaultKey()
    const salt = vaultSalt()
    if (!current || !key || !salt) return

    setSyncing(true)
    try {
      const token = await requestDriveToken(false)
      setDriveConnected(true)

      const found = await findDriveVaultFile(token)
      let fileId = found?.id ?? settings().driveFileId
      let merged = current

      if (found?.id) {
        const remoteEnv = await downloadDriveEnvelope(token, found.id)
        try {
          const remoteData = await decryptVaultWithKey(remoteEnv, key)
          merged = mergeVaultData(current, remoteData)
        } catch {
          throw new Error(
            'Remote Drive vault was encrypted with a different master password or salt.',
          )
        }
      }

      const nextEnv = await encryptVault(merged, key, salt, PBKDF2_ITERATIONS)
      fileId = await uploadDriveEnvelope(token, nextEnv, fileId)
      await saveEncryptedVault(nextEnv)
      setEnvelope(nextEnv)
      setVault(merged)
      handleUpdateSettings({ driveFileId: fileId, lastSyncedAt: Date.now() })
    } finally {
      setSyncing(false)
    }
  }

  const handleExportBackup = async () => {
    const current = vault()
    if (current) await persistNow(current)
    const env = envelope()
    if (!env) return
    downloadEncryptedBackup(env)
    notify('Encrypted backup exported', 'Store this file somewhere safe.')
  }

  const handleRestoreFromDrive = async () => {
    const token = await requestDriveToken(true)
    setDriveConnected(hasActiveDriveToken())
    const found = await findDriveVaultFile(token)
    if (!found?.id) {
      throw new Error('No Vaultic backup found in your Google Drive app data folder.')
    }
    const remoteEnv = await downloadDriveEnvelope(token, found.id)
    await saveEncryptedVault(remoteEnv)
    setEnvelope(remoteEnv)
    setHasVault(true)
    setOnboardingStarted(false)
    handleUpdateSettings({ driveFileId: found.id, lastSyncedAt: Date.now() })
    notify('Backup restored', 'Enter your PIN to unlock.')
  }

  const handleImportBackup = async (imported: EncryptedEnvelope) => {
    await saveEncryptedVault(imported)
    setEnvelope(imported)
    setHasVault(true)
    if (isUnlocked()) {
      lockVault()
    }
    notify('Backup loaded', 'Unlock with the backup PIN.')
  }

  const handleResetVault = async () => {
    lockVault()
    await clearEncryptedVault()
    setEnvelope(null)
    setHasVault(false)
    handleUpdateSettings({ driveFileId: null, lastSyncedAt: null })
    notify('Local vault erased')
  }

  const saveTotp = (entry: TotpEntry) => {
    commitVault((v) => {
      const idx = v.totp.findIndex((i) => i.id === entry.id)
      const list = [...v.totp]
      if (idx >= 0) list[idx] = entry
      else list.push(entry)
      return { ...v, totp: list }
    })
  }

  const saveTotpMany = (entries: TotpEntry[]) => {
    if (entries.length === 0) return
    commitVault((v) => {
      const list = [...v.totp]
      for (const entry of entries) {
        const idx = list.findIndex((i) => i.id === entry.id)
        if (idx >= 0) list[idx] = entry
        else list.push(entry)
      }
      return { ...v, totp: list }
    })
  }

  const deleteTotp = (id: string) => {
    commitVault((v) => ({
      ...v,
      totp: v.totp.map((i) =>
        i.id === id ? { ...i, deletedAt: Date.now(), updatedAt: Date.now() } : i,
      ),
    }))
  }

  const savePassword = (entry: PasswordEntry) => {
    commitVault((v) => {
      const idx = v.passwords.findIndex((i) => i.id === entry.id)
      const list = [...v.passwords]
      if (idx >= 0) list[idx] = entry
      else list.push(entry)
      return { ...v, passwords: list }
    })
  }

  const deletePassword = (id: string) => {
    commitVault((v) => ({
      ...v,
      passwords: v.passwords.map((i) =>
        i.id === id ? { ...i, deletedAt: Date.now(), updatedAt: Date.now() } : i,
      ),
    }))
  }

  const saveNote = (entry: NoteEntry) => {
    commitVault((v) => {
      const idx = v.notes.findIndex((i) => i.id === entry.id)
      const list = [...v.notes]
      if (idx >= 0) list[idx] = entry
      else list.push(entry)
      return { ...v, notes: list }
    })
  }

  const deleteNote = (id: string) => {
    commitVault((v) => ({
      ...v,
      notes: v.notes.map((i) =>
        i.id === id ? { ...i, deletedAt: Date.now(), updatedAt: Date.now() } : i,
      ),
    }))
  }

  const totpEntries = createMemo(() => activeItems(vault()?.totp ?? []))
  const passwordEntries = createMemo(() => activeItems(vault()?.passwords ?? []))
  const noteEntries = createMemo(() => activeItems(vault()?.notes ?? []))

  const handlePrimaryAdd = () => {
    const tab = activeTab()
    if (tab === 'totp') setTotpAddOpen(true)
    else if (tab === 'passwords') setPwAddOpen(true)
    else if (tab === 'notes') triggerNewNote?.()
  }

  return (
    <>
      <Show when={booted()}>
        <Show
          when={isUnlocked()}
          fallback={
            <Show
              when={hasVault() || onboardingStarted()}
              fallback={
                <LandingPage
                  online={online()}
                  onGetStarted={() => setOnboardingStarted(true)}
                  onRestoreDrive={handleRestoreFromDrive}
                  onImportBackup={handleImportBackup}
                  onNotify={notify}
                />
              }
            >
              <LockScreen
                hasVault={hasVault()}
                onCreate={handleCreate}
                onUnlock={handleUnlock}
                onImportBackup={handleImportBackup}
              />
            </Show>
          }
        >
          <div class="app-shell">
            <div class="app-main">
              <header class={`app-toolbar ${scrolled() ? 'app-toolbar--scrolled' : ''}`}>
                <div class="toolbar-leading">
                  <img src="/icon.svg" alt="" width="28" height="28" class="toolbar-logo" />
                  <h1 class="toolbar-title">{TAB_TITLES[activeTab()]}</h1>
                  <Show when={!online()}>
                    <span class="status-pill status-pill--warn">
                      <WifiOffIcon size={13} />
                      <span>Offline</span>
                    </span>
                  </Show>
                </div>

                <div class="toolbar-actions">
                  
                  <Show when={driveConnected() && online()}>
                    <Button
                      data-variant="icon"
                      aria-label="Sync with Google Drive"
                      disabled={syncing()}
                      onClick={() => void handleSyncDrive().then(() => notify('Synced with Google Drive')).catch((e) => notify('Sync failed', e instanceof Error ? e.message : undefined))}
                    >
                      <RefreshIcon size={18} />
                    </Button>
                  </Show>
                  <Button
                    data-variant="icon"
                    aria-label="Lock vault"
                    onClick={lockVault}
                  >
                    <LockIcon size={18} />
                  </Button>
                  <Show when={activeTab() !== 'settings'}>
                    <Button data-variant="solid" onClick={handlePrimaryAdd}>
                      <PlusIcon size={18} />
                      <span>Add</span>
                    </Button>
                  </Show>
                  <Show when={!installed() && installPrompt()}>
                    <Button
                      aria-label="Install Vaultic app"
                      onClick={async () => {
                        const evt = installPrompt()
                        if (!evt) return
                        await evt.prompt()
                        const choice = await evt.userChoice
                        if (choice.outcome === 'accepted') {
                          setInstallPrompt(null)
                        }
                      }}
                    >
                      <DownloadIcon size={16} />
                      <span class="toolbar-label-hide-xs">Install</span>
                    </Button>
                  </Show>
                </div>
              </header>

              <main
                class={`content-container ${activeTab() === 'notes' ? 'content-container--wide' : ''}`}
              >
                <Show when={activeTab() === 'totp'}>
                  <div class="view-enter">
                    <TotpView
                      entries={totpEntries()}
                      addOpen={totpAddOpen()}
                      onAddOpenChange={setTotpAddOpen}
                      onSave={saveTotp}
                      onSaveMany={saveTotpMany}
                      onDelete={deleteTotp}
                      onNotify={notify}
                    />
                  </div>
                </Show>

                <Show when={activeTab() === 'passwords'}>
                  <div class="view-enter">
                    <PasswordsView
                      entries={passwordEntries()}
                      addOpen={pwAddOpen()}
                      onAddOpenChange={setPwAddOpen}
                      onSave={savePassword}
                      onDelete={deletePassword}
                      onNotify={notify}
                    />
                  </div>
                </Show>

                <Show when={activeTab() === 'notes'}>
                  <div class="view-enter">
                    <NotesView
                      entries={noteEntries()}
                      onSave={saveNote}
                      onDelete={deleteNote}
                      onNotify={notify}
                      onRegisterNewTrigger={(fn) => {
                        triggerNewNote = fn
                      }}
                    />
                  </div>
                </Show>

                <Show when={activeTab() === 'settings'}>
                  <div class="view-enter">
                    <SettingsView
                      settings={settings()}
                      driveConnected={driveConnected()}
                      syncing={syncing()}
                      online={online()}
                      onUpdateSettings={handleUpdateSettings}
                      onChangePassword={handleChangePassword}
                      onLock={lockVault}
                      onConnectDrive={handleConnectDrive}
                      onDisconnectDrive={handleDisconnectDrive}
                      onSyncDrive={handleSyncDrive}
                      onExportBackup={handleExportBackup}
                      onImportBackup={handleImportBackup}
                      onResetVault={handleResetVault}
                      onNotify={notify}
                    />
                  </div>
                </Show>
              </main>
            </div>

            <LiquidTabBar activeTab={activeTab()} onChange={setActiveTab} />
          </div>
        </Show>
      </Show>

      <ToastRegion toaster={toaster}>
        {() => (
          <Toast>
            <div class="stack" style={{ gap: '2px' }}>
              <ToastTitle />
              <ToastDescription />
            </div>
          </Toast>
        )}
      </ToastRegion>
    </>
  )
}

export default App
