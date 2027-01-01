import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@ui-sdk/solid/alert-dialog'
import { Button } from '@ui-sdk/solid/button'
import { Input } from '@ui-sdk/solid/input'
import { createId } from '../lib/crypto'
import type { NoteEntry } from '../lib/types'
import { NoteIcon, PlusIcon, SearchIcon, TrashIcon } from './Icons'
import { TiptapEditor } from './TiptapEditor'

interface NotesViewProps {
  entries: NoteEntry[]
  onSave: (entry: NoteEntry) => void
  onDelete: (id: string) => void
  onNotify: (title: string, description?: string) => void
  onRegisterNewTrigger?: (fn: () => void) => void
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function NotesView(props: NotesViewProps) {
  const [query, setQuery] = createSignal('')
  const [selectedId, setSelectedId] = createSignal<string | null>(props.entries[0]?.id ?? null)
  const [mobilePane, setMobilePane] = createSignal<'list' | 'editor'>('list')
  const [deleteTarget, setDeleteTarget] = createSignal<NoteEntry | null>(null)
  let pushedHistory = false

  const isMobile = () =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 779px)').matches

  const openNote = (id: string) => {
    setSelectedId(id)
    if (isMobile() && mobilePane() !== 'editor') {
      window.history.pushState({ vaulticNote: id }, '')
      pushedHistory = true
    }
    setMobilePane('editor')
  }

  const closeMobileEditor = () => {
    if (pushedHistory) {
      pushedHistory = false
      window.history.back()
      return
    }
    setMobilePane('list')
  }

  onSettled(() => {
    const onPopState = () => {
      if (mobilePane() === 'editor') {
        pushedHistory = false
        setMobilePane('list')
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
    }
  })

  const filteredIds = createMemo(() => {
    const q = query().trim().toLowerCase()
    const sorted = [...props.entries].sort((a, b) => b.updatedAt - a.updatedAt)
    const list = q
      ? sorted.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q),
        )
      : sorted
    return list.map((n) => n.id)
  })

  const selected = createMemo(() => {
    const id = selectedId()
    return props.entries.find((n) => n.id === id) ?? props.entries[0] ?? null
  })

  const createNote = () => {
    const now = Date.now()
    const entry: NoteEntry = {
      id: createId(),
      title: '',
      content: '',
      createdAt: now,
      updatedAt: now,
    }
    props.onSave(entry)
    openNote(entry.id)
  }

  props.onRegisterNewTrigger?.(createNote)

  const updateSelected = (patch: Partial<Pick<NoteEntry, 'title' | 'content'>>) => {
    const current = selected()
    if (!current) return
    props.onSave({
      ...current,
      ...patch,
      updatedAt: Date.now(),
    })
  }

  return (
    <Show
      when={props.entries.length > 0}
      fallback={
        <div class="empty-state">
          <div class="empty-state-icon">
            <NoteIcon size={24} />
          </div>
          <h2>No notes</h2>
          <p>Notion-style Markdown notes.</p>
          <Button data-variant="solid" onClick={createNote}>
            <PlusIcon size={18} />
            <span>New Note</span>
          </Button>
        </div>
      }
    >
      <div class="notes-layout" data-mobile-pane={mobilePane()}>
        <div class="stack notes-list-pane">
          <div class="search-wrap">
            <SearchIcon />
            <Input
              type="search"
              aria-label="Search notes"
              placeholder="Search notes…"
              value={query()}
              onValueChange={setQuery}
            />
          </div>

          <div class="grouped-list">
            <For each={filteredIds()}>
              {(id) => {
                const note = () => props.entries.find((n) => n.id === id)
                return (
                  <Show when={note()}>
                    {(item) => (
                      <button
                        type="button"
                        class={`list-row list-row--interactive ${selected()?.id === id ? 'list-row--selected' : ''}`}
                        onClick={() => openNote(id)}
                      >
                        <div class="list-row-main">
                          <span class="list-row-title">{item().title || 'Untitled'}</span>
                          <span class="list-row-subtitle">{formatDate(item().updatedAt)}</span>
                        </div>
                      </button>
                    )}
                  </Show>
                )
              }}
            </For>
          </div>
        </div>

        <Show when={selected()}>
          {(note) => (
            <div class="note-workspace view-enter">
              <button
                type="button"
                class="notes-back-btn"
                onClick={closeMobileEditor}
              >
                <span aria-hidden="true">‹</span>
                <span>Notes</span>
              </button>

              <div class="row-between">
                <input
                  type="text"
                  class="note-title-input"
                  aria-label="Note title"
                  placeholder="Untitled"
                  value={note().title}
                  onInput={(e) => updateSelected({ title: e.currentTarget.value })}
                />
                <Button
                  data-variant="icon"
                  aria-label={`Delete ${note().title || 'note'}`}
                  onClick={() => setDeleteTarget(note())}
                >
                  <TrashIcon size={18} />
                </Button>
              </div>

              <TiptapEditor
                noteId={note().id}
                content={note().content}
                onChange={(content) => updateSelected({ content })}
              />

              <div class="muted" style={{ 'font-size': '0.75rem' }}>
                Updated {formatDate(note().updatedAt)}
              </div>
            </div>
          )}
        </Show>
      </div>

      <AlertDialog
        open={Boolean(deleteTarget())}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Delete {deleteTarget()?.title || 'note'}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes this encrypted note from your vault.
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
                  props.onNotify('Note deleted', target.title || 'Untitled')
                  setSelectedId(null)
                  if (isMobile()) closeMobileEditor()
                }
                setDeleteTarget(null)
              }}
            >
              Delete
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </Show>
  )
}
