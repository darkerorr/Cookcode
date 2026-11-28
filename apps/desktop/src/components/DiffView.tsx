import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { syntaxHighlighting } from '@codemirror/language';
import { MergeView } from '@codemirror/merge';
import { cookcodeEditorTheme, cookcodeHighlight, languageFor } from './CodeEditor';

/** Read-only side-by-side diff (before | after), with syntax highlighting. */
export function DiffView({ path, before, after }: { path: string; before: string; after: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    let merge: MergeView | null = null;
    let cancelled = false;
    void languageFor(path).then(lang => {
      if (cancelled || !host.current) return;
      const common = [lineNumbers(), syntaxHighlighting(cookcodeHighlight), cookcodeEditorTheme, EditorState.readOnly.of(true), EditorView.editable.of(false), ...(lang ? [lang] : [])];
      merge = new MergeView({
        a: { doc: before, extensions: common },
        b: { doc: after, extensions: common },
        parent: host.current,
        collapseUnchanged: { margin: 3, minSize: 6 },
        gutter: true,
      });
    });
    return () => {
      cancelled = true;
      merge?.destroy();
    };
  }, [path, before, after]);
  return <div className="diffview" ref={host} aria-label={`Différences : ${path}`} />;
}
