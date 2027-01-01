import { createEffect, createSignal, For, Show } from 'solid-js'
import { Button } from '@ui-sdk/solid/button'
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/solid/field'
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSlot,
} from '@ui-sdk/solid/otp-input'
import { isEncryptedEnvelope } from '../lib/crypto'
import type { EncryptedEnvelope } from '../lib/types'
import { UploadIcon } from './Icons'

const PIN_SLOTS = [0, 1, 2, 3, 4, 5] as const

interface LockScreenProps {
  hasVault: boolean
  onCreate: (pin: string) => Promise<void>
  onUnlock: (pin: string) => Promise<void>
  onImportBackup: (envelope: EncryptedEnvelope) => Promise<void>
}

export function LockScreen(props: LockScreenProps) {
  const [step, setStep] = createSignal<'create' | 'confirm'>('create')
  const [pin, setPin] = createSignal('')
  const [confirm, setConfirm] = createSignal('')
  const [error, setError] = createSignal('')
  const [busy, setBusy] = createSignal(false)

  let formRef: HTMLFormElement | undefined

  const focusPinInput = () => {
    queueMicrotask(() => {
      formRef?.querySelector<HTMLInputElement>('input:not([type="file"])')?.focus()
    })
  }

  createEffect(
    () => [props.hasVault, step()] as const,
    () => {
      focusPinInput()
    },
  )

  const submitUnlock = async (value: string) => {
    if (busy() || value.length !== 6) return
    setError('')
    setBusy(true)
    try {
      await props.onUnlock(value)
      setPin('')
    } catch (err) {
      setPin('')
      setError(
        err instanceof Error && err.name === 'OperationError'
          ? 'Incorrect PIN. Try again.'
          : err instanceof Error
            ? err.message
            : 'Unable to open vault.',
      )
      focusPinInput()
    } finally {
      setBusy(false)
    }
  }

  const submitCreate = async (confirmValue: string) => {
    if (busy() || confirmValue.length !== 6) return
    if (pin() !== confirmValue) {
      setConfirm('')
      setError('PINs do not match.')
      focusPinInput()
      return
    }
    setError('')
    setBusy(true)
    try {
      await props.onCreate(pin())
      setPin('')
      setConfirm('')
      setStep('create')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create vault.')
    } finally {
      setBusy(false)
    }
  }

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault()
    setError('')

    if (props.hasVault) {
      if (pin().length !== 6) {
        setError('Enter your 6-digit PIN.')
        return
      }
      await submitUnlock(pin())
      return
    }

    if (step() === 'create') {
      if (pin().length !== 6) {
        setError('Enter a 6-digit PIN.')
        return
      }
      setConfirm('')
      setStep('confirm')
      return
    }

    if (confirm().length !== 6) {
      setError('Confirm your 6-digit PIN.')
      return
    }
    await submitCreate(confirm())
  }

  const handleImportFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    setError('')
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      if (!isEncryptedEnvelope(parsed)) {
        setError('This file is not a valid Vaultic encrypted backup.')
        return
      }
      await props.onImportBackup(parsed)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read backup file.')
    }
  }

  const subtitle = () => {
    if (props.hasVault) return 'Enter your 6-digit PIN.'
    return step() === 'create' ? 'Create a 6-digit PIN.' : 'Confirm your 6-digit PIN.'
  }

  return (
    <main class="lock-screen">
      <div class="lock-card">
        <div class="lock-hero">
          <img src="/icon.svg" alt="" width="64" height="64" />
          <h1>Vaultic</h1>
          <p>{subtitle()}</p>
        </div>

        <form ref={formRef} class="stack" onSubmit={handleSubmit}>
          <Show
            when={props.hasVault || step() === 'create'}
            fallback={
              <div class="view-enter">
                <Field class="pin-field" name="confirm-pin">
                  <FieldLabel>Confirm PIN</FieldLabel>
                  <OTPInput
                    maxLength={6}
                    pattern="digits"
                    value={confirm()}
                    onValueChange={(val) => {
                      setConfirm(val)
                      setError('')
                      if (val.length === 6) {
                        void submitCreate(val)
                      }
                    }}
                  >
                    <OTPInputGroup>
                      <For each={PIN_SLOTS}>
                        {(index) => <OTPInputSlot index={index} />}
                      </For>
                    </OTPInputGroup>
                  </OTPInput>
                </Field>
              </div>
            }
          >
            <div class="view-enter">
              <Field class="pin-field" name="vault-pin">
                <FieldLabel>{props.hasVault ? 'PIN' : 'New PIN'}</FieldLabel>
                <OTPInput
                  maxLength={6}
                  pattern="digits"
                  value={pin()}
                  onValueChange={(val) => {
                    setPin(val)
                    setError('')
                    if (val.length === 6) {
                      if (props.hasVault) {
                        void submitUnlock(val)
                      } else {
                        setConfirm('')
                        setStep('confirm')
                      }
                    }
                  }}
                >
                  <OTPInputGroup>
                    <For each={PIN_SLOTS}>
                      {(index) => <OTPInputSlot index={index} />}
                    </For>
                  </OTPInputGroup>
                </OTPInput>
                <Show when={!props.hasVault}>
                  <FieldDescription>Not recoverable if forgotten.</FieldDescription>
                </Show>
              </Field>
            </div>
          </Show>

          <Show when={error()}>
            <div class="error-banner" role="alert" style={{ 'text-align': 'center' }}>
              {error()}
            </div>
          </Show>

          <Show when={!props.hasVault && step() === 'confirm'}>
            <Button
              type="button"
              disabled={busy()}
              onClick={() => {
                setStep('create')
                setConfirm('')
                setError('')
              }}
            >
              Back
            </Button>
          </Show>

          <Button type="submit" data-variant="solid" disabled={busy()}>
            {busy()
              ? props.hasVault
                ? 'Unlocking…'
                : 'Encrypting…'
              : props.hasVault
                ? 'Unlock'
                : step() === 'create'
                  ? 'Continue'
                  : 'Create Vault'}
          </Button>
        </form>

        <Show when={!props.hasVault && step() === 'create'}>
          <div class="stack" style={{ 'align-items': 'center' }}>
            <label class="muted" style={{ cursor: 'pointer', display: 'inline-flex', 'align-items': 'center', gap: '6px' }}>
              <UploadIcon size={16} />
              <span>Restore Backup</span>
              <input
                type="file"
                accept="application/json,.json"
                class="sr-only"
                onChange={handleImportFile}
              />
            </label>
          </div>
        </Show>

        <div class="row" style={{ 'justify-content': 'center', gap: '14px', 'font-size': '0.75rem' }}>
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
