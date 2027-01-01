import { createEffect, createSignal, onCleanup, onSettled } from 'solid-js'
import { Editor } from '@tiptap/core'
import Placeholder from '@tiptap/extension-placeholder'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from 'tiptap-markdown'

interface TiptapEditorProps {
  noteId: string
  content: string
  onChange: (markdown: string) => void
}

interface MarkdownStorage {
  markdown?: {
    getMarkdown: () => string
  }
}

export function TiptapEditor(props: TiptapEditorProps) {
  let hostEl: HTMLDivElement | undefined
  let editor: Editor | undefined
  let lastNoteId = ''
  let lastEmitted = ''

  const [activeState, setActiveState] = createSignal({
    h1: false,
    h2: false,
    bold: false,
    italic: false,
    strike: false,
    code: false,
    bulletList: false,
    orderedList: false,
    taskList: false,
    blockquote: false,
    codeBlock: false,
  })

  const refreshActive = (ed: Editor) => {
    setActiveState({
      h1: ed.isActive('heading', { level: 1 }),
      h2: ed.isActive('heading', { level: 2 }),
      bold: ed.isActive('bold'),
      italic: ed.isActive('italic'),
      strike: ed.isActive('strike'),
      code: ed.isActive('code'),
      bulletList: ed.isActive('bulletList'),
      orderedList: ed.isActive('orderedList'),
      taskList: ed.isActive('taskList'),
      blockquote: ed.isActive('blockquote'),
      codeBlock: ed.isActive('codeBlock'),
    })
  }

  onSettled(() => {
    if (!hostEl) return
    lastNoteId = props.noteId
    lastEmitted = props.content

    editor = new Editor({
      element: hostEl,
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
        }),
        Placeholder.configure({
          placeholder: 'Write anything, or type # for heading, - for list, [ ] for task…',
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Markdown.configure({
          html: false,
          tightLists: true,
          transformPastedText: true,
          transformCopiedText: true,
        }),
      ],
      content: props.content,
      editorProps: {
        attributes: {
          class: 'tiptap-prose',
          'aria-label': 'Note editor',
          spellcheck: 'true',
        },
      },
      onUpdate: ({ editor: ed }) => {
        const storage = ed.storage as unknown as MarkdownStorage
        const md = storage.markdown?.getMarkdown() ?? ed.getText()
        lastEmitted = md
        props.onChange(md)
        refreshActive(ed)
      },
      onSelectionUpdate: ({ editor: ed }) => {
        refreshActive(ed)
      },
      onTransaction: ({ editor: ed }) => {
        refreshActive(ed)
      },
    })

    refreshActive(editor)
  })

  createEffect(
    () => [props.noteId, props.content] as const,
    ([noteId, content]) => {
      if (!editor) return
      if (noteId !== lastNoteId) {
        lastNoteId = noteId
        lastEmitted = content
        editor.commands.setContent(content, { emitUpdate: false })
        refreshActive(editor)
        return
      }
      if (content !== lastEmitted) {
        lastEmitted = content
        editor.commands.setContent(content, { emitUpdate: false })
        refreshActive(editor)
      }
    },
  )

  onCleanup(() => {
    editor?.destroy()
    editor = undefined
  })

  const run = (fn: (ed: Editor) => void) => {
    if (!editor) return
    fn(editor)
    refreshActive(editor)
  }

  const pressed = (v: boolean): 'true' | 'false' => (v ? 'true' : 'false')

  return (
    <div class="tiptap-shell">
      <div class="tiptap-toolbar" role="toolbar" aria-label="Formatting">
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().h1 ? '' : undefined}
          aria-pressed={pressed(activeState().h1)}
          title="Heading 1"
          onClick={() => run((ed) => ed.chain().focus().toggleHeading({ level: 1 }).run())}
        >
          H1
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().h2 ? '' : undefined}
          aria-pressed={pressed(activeState().h2)}
          title="Heading 2"
          onClick={() => run((ed) => ed.chain().focus().toggleHeading({ level: 2 }).run())}
        >
          H2
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().bold ? '' : undefined}
          aria-pressed={pressed(activeState().bold)}
          title="Bold"
          onClick={() => run((ed) => ed.chain().focus().toggleBold().run())}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().italic ? '' : undefined}
          aria-pressed={pressed(activeState().italic)}
          title="Italic"
          onClick={() => run((ed) => ed.chain().focus().toggleItalic().run())}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().strike ? '' : undefined}
          aria-pressed={pressed(activeState().strike)}
          title="Strikethrough"
          onClick={() => run((ed) => ed.chain().focus().toggleStrike().run())}
        >
          <s>S</s>
        </button>
        <button
          type="button"
          class="tiptap-btn mono"
          data-active={activeState().code ? '' : undefined}
          aria-pressed={pressed(activeState().code)}
          title="Inline code"
          onClick={() => run((ed) => ed.chain().focus().toggleCode().run())}
        >
          &lt;/&gt;
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().bulletList ? '' : undefined}
          aria-pressed={pressed(activeState().bulletList)}
          title="Bullet list"
          onClick={() => run((ed) => ed.chain().focus().toggleBulletList().run())}
        >
          • List
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().orderedList ? '' : undefined}
          aria-pressed={pressed(activeState().orderedList)}
          title="Numbered list"
          onClick={() => run((ed) => ed.chain().focus().toggleOrderedList().run())}
        >
          1. List
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().taskList ? '' : undefined}
          aria-pressed={pressed(activeState().taskList)}
          title="Task list"
          onClick={() => run((ed) => ed.chain().focus().toggleTaskList().run())}
        >
          ☐ Task
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().blockquote ? '' : undefined}
          aria-pressed={pressed(activeState().blockquote)}
          title="Quote"
          onClick={() => run((ed) => ed.chain().focus().toggleBlockquote().run())}
        >
          Quote
        </button>
        <button
          type="button"
          class="tiptap-btn"
          data-active={activeState().codeBlock ? '' : undefined}
          aria-pressed={pressed(activeState().codeBlock)}
          title="Code block"
          onClick={() => run((ed) => ed.chain().focus().toggleCodeBlock().run())}
        >
          Code
        </button>
      </div>

      <div ref={hostEl} class="tiptap-canvas" />
    </div>
  )
}
