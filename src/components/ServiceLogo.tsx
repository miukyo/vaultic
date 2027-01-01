import { createEffect, createSignal, onCleanup, Show } from 'solid-js'
import { type IconTheme, resolveServiceIcon } from '../lib/serviceIcon'

interface ServiceLogoProps {
  name: string
  url?: string
}

function getSystemTheme(): IconTheme {
  return typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

export function ServiceLogo(props: ServiceLogoProps) {
  const [theme, setTheme] = createSignal<IconTheme>(getSystemTheme())
  const [src, setSrc] = createSignal<string | null>(null)

  if (typeof window !== 'undefined') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setTheme(e.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    onCleanup(() => mq.removeEventListener('change', onChange))
  }

  createEffect(
    () => [props.name, props.url, theme()] as const,
    ([name, url, currentTheme]) => {
      let cancelled = false
      void resolveServiceIcon(name, url, currentTheme).then((dataUrl) => {
        if (!cancelled) {
          setSrc(dataUrl)
        }
      })
      return () => {
        cancelled = true
      }
    },
  )

  const initial = () => (props.name || '?').trim().slice(0, 1).toUpperCase()

  return (
    <div class="avatar-monogram" aria-hidden="true">
      <Show when={src()} fallback={<span>{initial()}</span>}>
        {(url) => (
          <img
            src={url()}
            alt=""
            width="24"
            height="24"
            loading="lazy"
            decoding="async"
            style={{ width: '24px', height: '24px', 'object-fit': 'contain', display: 'block' }}
          />
        )}
      </Show>
    </div>
  )
}
