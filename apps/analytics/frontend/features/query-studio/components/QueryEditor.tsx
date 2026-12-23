import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { autocompletion, closeBrackets } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { sql } from '@codemirror/lang-sql'
import { EditorState } from '@codemirror/state'
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import { look } from './editor-look'

export interface Editor {
  /** Writes a name where the cursor is, after `joint` when it follows another one. */
  insert: (name: string, joint: string) => void
}

interface QueryEditorProps {
  value: string
  onChange: (value: string) => void
  onRun: () => void
  onFormat: () => void
}

/** Where the query is written. Cmd + Enter runs it, Cmd + Shift + F puts it in order. */
export const QueryEditor = forwardRef<Editor, QueryEditorProps>(function QueryEditor(props, ref) {
  const { value } = props
  const place = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>()
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    const does = (act: 'onRun' | 'onFormat') => () => {
      latest.current[act]()
      return true
    }
    const editor = new EditorView({
      parent: place.current!,
      state: EditorState.create({
        doc: latest.current.value,
        selection: { anchor: latest.current.value.length },
        extensions: [
          // Before the usual keys: for them, Cmd + Enter is a new line.
          keymap.of([
            { key: 'Mod-Enter', run: does('onRun') },
            { key: 'Mod-Shift-f', run: does('onFormat') },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          lineNumbers(),
          highlightActiveLine(),
          history(),
          closeBrackets(),
          autocompletion(),
          sql({ upperCaseKeywords: true }),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'SQL' }),
          EditorView.updateListener.of(({ docChanged, state }) => {
            if (docChanged) latest.current.onChange(state.doc.toString())
          }),
          look,
        ],
      }),
    })
    view.current = editor
    return () => editor.destroy()
  }, [])

  // Somebody else wrote: another page, a button, the last queries.
  useEffect(() => {
    const { doc } = view.current!.state
    if (doc.toString() === value) return
    view.current!.dispatch({
      changes: { from: 0, to: doc.length, insert: value },
      selection: { anchor: value.length },
    })
  }, [value])

  useImperativeHandle(ref, () => ({
    insert: (name, joint) => {
      const { state } = view.current!
      const { from } = state.selection.main
      const follows = /[\w")\]`]/.test(state.sliceDoc(Math.max(0, from - 1), from))
      view.current!.dispatch(state.replaceSelection(follows ? joint + name : name))
      view.current!.focus()
    },
  }))

  return (
    <div
      ref={place}
      className="h-[262px] max-h-[70vh] min-h-20 resize-y overflow-hidden rounded-xl bg-muted text-sm has-[.cm-focused]:shadow-[inset_0_0_0_1.5px_hsl(var(--mark))] max-desk:text-[13px] max-desk:[&_.cm-gutters]:hidden! max-desk:[&_.cm-line]:px-5!"
    />
  )
})
