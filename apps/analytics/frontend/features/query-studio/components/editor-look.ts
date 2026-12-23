import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags } from '@lezer/highlight'

/** The colours are those of the page: they change with it, from light to dark. */
const ink = (name: string) => `hsl(var(--${name}))`

const words = HighlightStyle.define([
  { tag: tags.keyword, color: ink('faint') },
  { tag: [tags.string, tags.number, tags.bool, tags.null], color: ink('success') },
  { tag: tags.comment, color: ink('faint'), fontStyle: 'italic' },
])

const frame = EditorView.theme({
  '&': { height: '100%' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    fontVariantLigatures: 'none',
    lineHeight: 1.65,
  },
  '.cm-content': { padding: '18px 0', caretColor: ink('foreground') },
  '.cm-line': { padding: '0 20px 0 14px' },
  '.cm-gutters': {
    padding: '0 0 0 10px',
    border: 'none',
    backgroundColor: 'transparent',
    color: ink('faint'),
  },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': { color: ink('foreground') },
  '.cm-tooltip': {
    overflow: 'hidden',
    border: 'none',
    borderRadius: 'var(--radius)',
    backgroundColor: ink('popover'),
    boxShadow: 'var(--lift)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', padding: '5px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '4px 8px', borderRadius: '5px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: ink('accent'),
    color: ink('foreground'),
  },
  '.cm-completionIcon': { display: 'none' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: 700 },
})

export const look = [frame, syntaxHighlighting(words)]
