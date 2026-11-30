import { FileCode2, GitCompare, X } from 'lucide-react';
import { EmptyState } from '@cookcode/ui-arc';
import { CodeEditor } from '../../components/CodeEditor';
import { DiffView } from '../../components/DiffView';

export type EditorTab =
  | { kind: 'file'; path: string; content: string; saved: string; binary?: boolean; tooLarge?: boolean }
  | { kind: 'diff'; id: string; path: string; title: string; before: string; after: string };

export const tabKey = (t: EditorTab) => (t.kind === 'file' ? `file:${t.path}` : `diff:${t.id}`);

export function EditorArea({
  tabs,
  active,
  onActivate,
  onClose,
  onChange,
  onSave,
  reveal,
}: {
  tabs: EditorTab[];
  active: string | null;
  onActivate(key: string): void;
  onClose(key: string): void;
  onChange(path: string, content: string): void;
  onSave(path: string, content: string): void;
  reveal?: { path: string; line: number; seq: number } | null;
}) {
  const current = tabs.find(t => tabKey(t) === active) ?? null;
  return (
    <section className="editorarea" aria-label="Éditeur">
      {tabs.length > 0 && (
        <div className="tabs" role="tablist" aria-label="Fichiers ouverts">
          {tabs.map(t => {
            const key = tabKey(t);
            const dirty = t.kind === 'file' && t.content !== t.saved;
            const name = t.path.split('/').pop();
            return (
              <div key={key} className={`tab ${key === active ? 'is-active' : ''}`} role="presentation">
                <button type="button" role="tab" aria-selected={key === active} className="tab__main" onClick={() => onActivate(key)} title={t.kind === 'diff' ? t.title : t.path}>
                  {t.kind === 'diff' ? <GitCompare size={13} aria-hidden="true" /> : <FileCode2 size={13} aria-hidden="true" />}
                  <span>{t.kind === 'diff' ? `${name} (diff)` : name}</span>
                  {dirty && <span className="tab__dirty" aria-label="Non enregistré" />}
                </button>
                <button type="button" className="tab__close" aria-label={`Fermer ${name}`} onClick={() => onClose(key)}>
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className="editorarea__body">
        {!current ? (
          <EmptyState icon={<FileCode2 size={22} strokeWidth={1.6} />} title="Aucun fichier ouvert" description="Choisissez un fichier dans l’explorateur, ou confiez une tâche à l’agent." />
        ) : current.kind === 'diff' ? (
          <div className="editorarea__diff">
            <p className="editorarea__caption">{current.title}</p>
            <DiffView key={current.id} path={current.path} before={current.before} after={current.after} />
          </div>
        ) : current.binary || current.tooLarge ? (
          <EmptyState icon={<FileCode2 size={22} strokeWidth={1.6} />} title={current.binary ? 'Fichier binaire' : 'Fichier trop volumineux'} description={current.binary ? 'CookCode n’affiche pas les fichiers binaires.' : 'Au-delà de 2 Mo, le fichier n’est pas ouvert dans l’éditeur.'} />
        ) : (
          <CodeEditor key={current.path} path={current.path} value={current.content} onChange={v => onChange(current.path, v)} onSave={v => onSave(current.path, v)} reveal={reveal?.path === current.path ? reveal : undefined} />
        )}
      </div>
    </section>
  );
}
