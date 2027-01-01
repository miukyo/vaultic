import { createEffect, createSignal, onCleanup } from 'solid-js'
import type { ActiveTab } from '../lib/types'
import { KeyIcon, NoteIcon, SettingsIcon, ShieldIcon } from './Icons'

interface LiquidTabBarProps {
  activeTab: ActiveTab
  onChange: (tab: ActiveTab) => void
}

const ITEMS: Array<{
  id: ActiveTab
  label: string
  icon: (active: boolean) => ReturnType<typeof ShieldIcon>
}> = [
  { id: 'totp', label: '2FA', icon: (a) => <ShieldIcon size={20} active={a} /> },
  { id: 'passwords', label: 'Passwords', icon: (a) => <KeyIcon size={20} active={a} /> },
  { id: 'notes', label: 'Notes', icon: (a) => <NoteIcon size={20} active={a} /> },
  { id: 'settings', label: 'Settings', icon: (a) => <SettingsIcon size={20} active={a} /> },
]

// Critically slightly-underdamped spring constants for a smooth Apple-like bounce
const STIFFNESS = 340
const DAMPING = 24

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function LiquidTabBar(props: LiquidTabBarProps) {
  let barRef: HTMLElement | undefined
  let bubbleRef: HTMLDivElement | undefined

  const activeIndex = () => {
    const idx = ITEMS.findIndex((i) => i.id === props.activeTab)
    return idx >= 0 ? idx : 0
  }

  let currentPos = activeIndex()
  let velocity = 0
  let targetPos = activeIndex()
  let rafId: number | null = null
  let lastTs = 0

  let pointerDown = false
  let activePointerId: number | null = null
  let startX = 0
  let moved = false

  const [dragging, setDragging] = createSignal(false)
  const [hoverIndex, setHoverIndex] = createSignal<number | null>(null)

  const paint = (pos: number) => {
    if (bubbleRef) {
      bubbleRef.style.transform = `translate3d(${pos * 100}%, 0, 0)`
    }
  }

  const stopSpring = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    lastTs = 0
  }

  const step = (ts: number) => {
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.032, (ts - lastTs) / 1000)
    lastTs = ts

    const force = (targetPos - currentPos) * STIFFNESS
    const drag = velocity * DAMPING
    velocity += (force - drag) * dt
    currentPos += velocity * dt

    // Keep strictly inside the tab bar bounds
    if (currentPos < 0) {
      currentPos = 0
      velocity = Math.max(0, -velocity * 0.2)
    } else if (currentPos > ITEMS.length - 1) {
      currentPos = ITEMS.length - 1
      velocity = Math.min(0, -velocity * 0.2)
    }

    paint(currentPos)

    if (Math.abs(targetPos - currentPos) < 0.001 && Math.abs(velocity) < 0.005) {
      currentPos = targetPos
      velocity = 0
      paint(currentPos)
      rafId = null
      lastTs = 0
      return
    }

    rafId = requestAnimationFrame(step)
  }

  const startSpring = (nextTarget: number) => {
    targetPos = nextTarget
    if (prefersReducedMotion()) {
      stopSpring()
      currentPos = nextTarget
      velocity = 0
      paint(currentPos)
      return
    }
    if (rafId === null) {
      lastTs = 0
      rafId = requestAnimationFrame(step)
    }
  }

  // Smoothly retarget the running spring whenever activeTab changes (preserves velocity)
  createEffect(
    () => activeIndex(),
    (idx) => {
      if (!dragging()) {
        startSpring(idx)
      }
    },
  )

  onCleanup(stopSpring)

  const clientXToPos = (clientX: number) => {
    if (!barRef) return activeIndex()
    const rect = barRef.getBoundingClientRect()
    const leftPad = 6
    const innerW = Math.max(1, rect.width - leftPad * 2)
    const slotW = innerW / ITEMS.length
    const raw = (clientX - rect.left - leftPad - slotW / 2) / slotW
    return Math.max(0, Math.min(ITEMS.length - 1, raw))
  }

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !barRef) return
    pointerDown = true
    activePointerId = e.pointerId
    moved = false
    startX = e.clientX
  }

  const handlePointerMove = (e: PointerEvent) => {
    if (!pointerDown || !barRef) return
    if (!moved) {
      if (Math.abs(e.clientX - startX) < 6) return
      moved = true
      setDragging(true)
      stopSpring()
      if (activePointerId !== null) {
        try {
          barRef.setPointerCapture(activePointerId)
        } catch {
          // Pointer may already be released.
        }
      }
    }

    const pos = clientXToPos(e.clientX)
    velocity = (pos - currentPos) * 18
    currentPos = pos
    paint(currentPos)
    setHoverIndex(Math.round(pos))
  }

  const finishDrag = (e: PointerEvent) => {
    if (!pointerDown) return
    pointerDown = false
    activePointerId = null
    if (barRef?.hasPointerCapture(e.pointerId)) {
      barRef.releasePointerCapture(e.pointerId)
    }

    if (moved) {
      const idx = Math.max(0, Math.min(ITEMS.length - 1, Math.round(currentPos)))
      setDragging(false)
      setHoverIndex(null)
      props.onChange(ITEMS[idx].id)
      startSpring(idx)
    }
  }

  const highlightedIndex = () => (dragging() && hoverIndex() !== null ? hoverIndex()! : activeIndex())

  return (
    <nav
      ref={barRef}
      class="app-tabbar"
      aria-label="Primary navigation"
      data-dragging={dragging() ? '' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <div
        ref={(el) => {
          bubbleRef = el
          paint(currentPos)
        }}
        class="tabbar-bubble"
        aria-hidden="true"
      />

      {ITEMS.map((item, idx) => {
        const isCurrent = () => highlightedIndex() === idx
        return (
          <button
            type="button"
            class="nav-item"
            data-selected={isCurrent() ? '' : undefined}
            aria-current={props.activeTab === item.id ? 'page' : undefined}
            onClick={(e) => {
              if (moved) {
                e.preventDefault()
                return
              }
              props.onChange(item.id)
            }}
          >
            {item.icon(isCurrent())}
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
