import { createMemo, createSignal, For, Show } from 'solid-js'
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
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from '@ui-sdk/solid/meter'
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from '@ui-sdk/solid/password-input'
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from '@ui-sdk/solid/slider'
import { Switch, SwitchThumb } from '@ui-sdk/solid/switch'
import { Textarea } from '@ui-sdk/solid/textarea'
import { createId, estimateStrength, generatePassword } from '../lib/crypto'
import { copySensitiveText } from '../lib/merge'
import type { PasswordEntry } from '../lib/types'
import {
  CloseIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  PlusIcon,
  SearchIcon,
  SparkleIcon,
  TrashIcon,
} from './Icons'
import { ServiceLogo } from './ServiceLogo'

interface PasswordsViewProps {
  entries: PasswordEntry[]
  addOpen: boolean
  onAddOpenChange: (open: boolean) => void
  onSave: (entry: PasswordEntry) => void
  onDelete: (id: string) => void
  onNotify: (title: string, description?: string) => void
}

export function PasswordsView(props: PasswordsViewProps) {
  const [query, setQuery] = createSignal('')
  const [editing, setEditing] = createSignal<PasswordEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = createSignal<PasswordEntry | null>(null)

  const [title, setTitle] = createSignal('')
  const [username, setUsername] = createSignal('')
  const [password, setPassword] = createSignal('')
  const [url, setUrl] = createSignal('')
  const [notes, setNotes] = createSignal('')
  const [showGen, setShowGen] = createSignal(false)
  const [genLength, setGenLength] = createSignal(20)
  const [genUpper, setGenUpper] = createSignal(true)
  const [genNumbers, setGenNumbers] = createSignal(true)
  const [genSymbols, setGenSymbols] = createSignal(true)

  const dialogOpen = () => props.addOpen || Boolean(editing())
  const strength = createMemo(() => estimateStrength(password()))

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase()
    const sorted = [...props.entries].sort((a, b) => a.title.localeCompare(b.title))
    if (!q) return sorted
    return sorted.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q) ||
        e.url.toLowerCase().includes(q),
    )
  })

  const openEditor = (entry: PasswordEntry | null) => {
    setEditing(entry)
    setTitle(entry?.title ?? '')
    setUsername(entry?.username ?? '')
    setPassword(entry?.password ?? '')
    setUrl(entry?.url ?? '')
    setNotes(entry?.notes ?? '')
    setShowGen(false)
    if (!entry) props.onAddOpenChange(true)
  }

  const closeEditor = () => {
    setEditing(null)
    props.onAddOpenChange(false)
    setShowGen(false)
  }

  const handleGenerate = () => {
    const next = generatePassword({
      length: genLength(),
      uppercase: genUpper(),
      lowercase: true,
      numbers: genNumbers(),
      symbols: genSymbols(),
    })
    setPassword(next)
  }

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault()
    if (!title().trim()) return
    const now = Date.now()
    const existing = editing()
    props.onSave({
      id: existing?.id ?? createId(),
      title: title().trim(),
      username: username().trim(),
      password: password(),
      url: url().trim(),
      notes: notes(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    })
    props.onNotify(existing ? 'Password updated' : 'Password saved', title().trim())
    closeEditor()
  }

  const copyField = async (label: string, value: string, autoClear: boolean) => {
    if (!value) return
    try {
      await copySensitiveText(value, autoClear ? 25_000 : 0)
      props.onNotify(
        `${label} copied`,
        autoClear ? 'Clipboard clears automatically after 25s.' : undefined,
      )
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
          aria-label="Search passwords"
          placeholder="Search passwords…"
          value={query()}
          onValueChange={setQuery}
        />
      </div>

      <Show
        when={filtered().length > 0}
        fallback={
          <div class="empty-state">
            <div class="empty-state-icon">
              <KeyIcon size={24} />
            </div>
            <h2>{query() ? 'No matches' : 'No passwords'}</h2>
            <p>
              {query()
                ? 'Try another search.'
                : 'Save logins and generate strong passwords.'}
            </p>
            <Show when={!query()}>
              <Button data-variant="solid" onClick={() => openEditor(null)}>
                <PlusIcon size={18} />
                <span>Add Password</span>
              </Button>
            </Show>
          </div>
        }
      >
        <div class="grouped-list">
          <For each={filtered()}>
            {(entry) => (
              <div class="list-row">
                <button
                  type="button"
                  class="list-row-main"
                  style={{ background: 'transparent', border: 0, padding: 0, 'text-align': 'left', cursor: 'pointer', display: 'flex', 'flex-direction': 'row', 'align-items': 'center', gap: '12px' }}
                  onClick={() => openEditor(entry)}
                >
                  <ServiceLogo name={entry.title} url={entry.url} />
                  <div class="list-row-main">
                    <span class="list-row-title">{entry.title}</span>
                    <span class="list-row-subtitle">
                      {entry.username || entry.url || 'Tap to view details'}
                    </span>
                  </div>
                </button>
                <div class="list-row-actions">
                  <Button
                    data-variant="icon"
                    aria-label={`Copy password for ${entry.title}`}
                    onClick={() => void copyField('Password', entry.password, true)}
                  >
                    <CopyIcon size={18} />
                  </Button>
                  <Button
                    data-variant="icon"
                    aria-label={`Delete ${entry.title}`}
                    onClick={() => setDeleteTarget(entry)}
                  >
                    <TrashIcon size={18} />
                  </Button>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>

      <Dialog
        open={dialogOpen()}
        onOpenChange={(open) => {
          if (!open) closeEditor()
        }}
      >
        <DialogBackdrop />
        <DialogContent>
          <div class="dialog-header">
            <div class="stack" style={{ gap: '4px' }}>
              <DialogTitle>{editing() ? 'Edit Password' : 'Add Password'}</DialogTitle>
            </div>
            <DialogClose data-variant="icon" aria-label="Close">
              <CloseIcon size={18} />
            </DialogClose>
          </div>

          <form class="form-grid" onSubmit={handleSubmit}>
            <Field name="pw-title">
              <FieldLabel>Name</FieldLabel>
              <Input
                placeholder="Apple, GitHub, Bank…"
                value={title()}
                onValueChange={setTitle}
                required
              />
            </Field>

            <Field name="pw-username">
              <div class="row-between">
                <FieldLabel>Username or Email</FieldLabel>
                <Show when={username()}>
                  <Button
                    type="button"
                    data-variant="ghost"
                    style={{ 'min-height': '28px', padding: '0 8px' }}
                    onClick={() => void copyField('Username', username(), false)}
                  >
                    Copy
                  </Button>
                </Show>
              </div>
              <Input
                placeholder="you@example.com"
                value={username()}
                onValueChange={setUsername}
                autocomplete="off"
              />
            </Field>

            <Field name="pw-password">
              <div class="row-between">
                <FieldLabel>Password</FieldLabel>
                <div class="row" style={{ gap: '4px' }}>
                  <Button
                    type="button"
                    data-variant="ghost"
                    style={{ 'min-height': '28px', padding: '0 8px' }}
                    onClick={() => setShowGen((v) => !v)}
                  >
                    <SparkleIcon size={15} />
                    <span>Generate</span>
                  </Button>
                  <Show when={password()}>
                    <Button
                      type="button"
                      data-variant="ghost"
                      style={{ 'min-height': '28px', padding: '0 8px' }}
                      onClick={() => void copyField('Password', password(), true)}
                    >
                      Copy
                    </Button>
                  </Show>
                </div>
              </div>
              <PasswordInput
                autoComplete="new-password"
                value={password()}
                onValueChange={setPassword}
              >
                <PasswordInputControl class="mono" placeholder="Enter or generate password" />
                <PasswordInputToggle aria-label="Show password">
                  {(state) => (state.visible ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />)}
                </PasswordInputToggle>
              </PasswordInput>
            </Field>

            <Show when={password()}>
              <div class={strength().className}>
                <Meter value={strength().score} max={100}>
                  <MeterLabel>Strength</MeterLabel>
                  <MeterValue>{strength().label}</MeterValue>
                  <MeterTrack>
                    <MeterIndicator />
                  </MeterTrack>
                </Meter>
              </div>
            </Show>

            <Show when={showGen()}>
              <div class="grouped-list" style={{ padding: '14px', gap: '12px' }}>
                <Slider
                  min={10}
                  max={48}
                  step={1}
                  value={genLength()}
                  onValueChange={(v) => setGenLength(typeof v === 'number' ? v : v[0])}
                >
                  <div class="row-between">
                    <span class="muted">Length</span>
                    <SliderValue />
                  </div>
                  <SliderControl>
                    <SliderTrack>
                      <SliderIndicator />
                      <SliderThumb aria-label="Password length" />
                    </SliderTrack>
                  </SliderControl>
                </Slider>

                <div class="row-between">
                  <span style={{ 'font-size': '0.9rem' }}>Uppercase (A–Z)</span>
                  <Switch checked={genUpper()} onCheckedChange={setGenUpper} aria-label="Include uppercase">
                    <SwitchThumb />
                  </Switch>
                </div>
                <div class="row-between">
                  <span style={{ 'font-size': '0.9rem' }}>Numbers (0–9)</span>
                  <Switch checked={genNumbers()} onCheckedChange={setGenNumbers} aria-label="Include numbers">
                    <SwitchThumb />
                  </Switch>
                </div>
                <div class="row-between">
                  <span style={{ 'font-size': '0.9rem' }}>Symbols (!@#$)</span>
                  <Switch checked={genSymbols()} onCheckedChange={setGenSymbols} aria-label="Include symbols">
                    <SwitchThumb />
                  </Switch>
                </div>
                <Button type="button" onClick={handleGenerate}>
                  Generate Password
                </Button>
              </div>
            </Show>

            <Field name="pw-url">
              <FieldLabel>Website</FieldLabel>
              <Input
                type="url"
                placeholder="https://example.com"
                value={url()}
                onValueChange={setUrl}
              />
            </Field>

            <Field name="pw-notes">
              <FieldLabel>Notes</FieldLabel>
              <Textarea
                rows={3}
                placeholder="Security questions, recovery hints…"
                value={notes()}
                onValueChange={setNotes}
              />
            </Field>

            <div class="dialog-footer">
              <DialogClose>Cancel</DialogClose>
              <Button type="submit" data-variant="solid">
                Save Password
              </Button>
            </div>
          </form>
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
          <AlertDialogTitle>Delete {deleteTarget()?.title}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes this saved login from your vault.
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
                  props.onNotify('Password deleted', target.title)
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
