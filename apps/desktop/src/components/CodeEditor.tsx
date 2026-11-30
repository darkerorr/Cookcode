import { useEffect, useRef, type CSSProperties } from 'react';
import { useUi } from '../state/ui';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, rectangularSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, indentOnInput, syntaxHighlighting, LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';

/** Syntax colours from theme tokens, so code follows every CookCode theme. */
export const cookcodeHighlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--cc-text-subtle)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.operatorKeyword], color: 'var(--cc-accent-2)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--cc-success)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--cc-warning)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.function(t.variableName))], color: 'var(--cc-accent)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--cc-accent)', fontWeight: '600' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--cc-text)' },
  { tag: [t.tagName], color: 'var(--cc-accent-2)' },
  { tag: [t.heading], color: 'var(--cc-text)', fontWeight: '600' },
  { tag: [t.link, t.url], color: 'var(--cc-accent)', textDecoration: 'underline' },
  { tag: [t.invalid], color: 'var(--cc-danger)' },
]);

export const cookcodeEditorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--cc-editor-font, 13px)', backgroundColor: 'transparent', color: 'var(--cc-text)' },
  '.cm-scroller': { fontFamily: 'var(--cc-font-mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--cc-accent)', padding: 'var(--cc-space-2) 0' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--cc-text-subtle)', border: 'none', paddingLeft: 'var(--cc-space-2)' },
  '.cm-activeLine': { backgroundColor: 'var(--cc-hover)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--cc-text)' },
  '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--cc-accent)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': { backgroundColor: 'var(--cc-selection) !important' },
  '.cm-searchMatch': { backgroundColor: 'var(--cc-warning-soft)', outline: '1px solid color-mix(in srgb, var(--cc-warning) 40%, transparent)' },
  '.cm-panels': { backgroundColor: 'var(--cc-surface-solid)', color: 'var(--cc-text)', borderColor: 'var(--cc-border)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--cc-surface-3)', border: 'none', color: 'var(--cc-text-muted)' },
});

/** Loads the language mode matching a file name (lazy, per language). */
export async function languageFor(path: string) {
  const desc = LanguageDescription.matchFilename(languages, path.split('/').pop() ?? path);
  return desc ? await desc.load() : null;
}

export function CodeEditor({
  path,
  value,
  readOnly = false,
  onChange,
  onSave,
  reveal,
}: {
  path: string;
  value: string;
  readOnly?: boolean;
  onChange?: (value: string) => void;
  onSave?: (value: string) => void;
  /** Line to select and scroll to (1-based); `seq` changes to repeat the same line. */
  reveal?: { line: number; seq: number } | undefined;
}) {
  const { ui } = useUi();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const handlers = useRef({ onChange, onSave });
  handlers.current = { onChange, onSave };
  const lang = useRef(new Compartment());

  useEffect(() => {
    if (!host.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        foldGutter(),
        history(),
        drawSelection(),
        rectangularSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        syntaxHighlighting(cookcodeHighlight),
        cookcodeEditorTheme,
        lang.current.of([]),
        ...(ui.editorWrap ? [EditorView.lineWrapping] : []),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        keymap.of([
          { key: 'Mod-s', preventDefault: true, run: v => (handlers.current.onSave?.(v.state.doc.toString()), true) },
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of(u => {
          if (u.docChanged) handlers.current.onChange?.(u.state.doc.toString());
        }),
      ],
    });
    const v = new EditorView({ state, parent: host.current });
    view.current = v;
    let cancelled = false;
    void languageFor(path).then(support => {
      if (!cancelled && support) v.dispatch({ effects: lang.current.reconfigure(support) });
    });
    return () => {
      cancelled = true;
      v.destroy();
      view.current = null;
    };
    // The editor is recreated per file; value changes from outside are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, readOnly, ui.editorWrap]);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const v = view.current;
    if (!v || !reveal) return;
    const n = Math.min(Math.max(1, reveal.line), v.state.doc.lines);
    const at = v.state.doc.line(n);
    v.dispatch({ selection: { anchor: at.from, head: at.to }, effects: EditorView.scrollIntoView(at.from, { y: 'center' }) });
    v.focus();
  }, [reveal?.seq, path]);

  return <div className="codeeditor" ref={host} aria-label={`Éditeur : ${path}`} style={{ '--cc-editor-font': `${ui.editorFontSize}px` } as CSSProperties} />;
}
