import { useEffect, useState } from 'react';
import type { GhCommit, GhCommitFile } from '@cookcode/github';
import { Badge } from '@cookcode/ui-arc';
import { useGithub } from '../../state/github';
import { Button, Dialog, Icon } from '../../components/ui';
import { openExternal } from '../../lib/native';

const STATUS: Record<string, { label: string; tone: 'success' | 'danger' | 'info' | 'neutral' }> = {
  added: { label: 'Ajouté', tone: 'success' },
  removed: { label: 'Supprimé', tone: 'danger' },
  modified: { label: 'Modifié', tone: 'info' },
  renamed: { label: 'Renommé', tone: 'neutral' },
  copied: { label: 'Copié', tone: 'neutral' },
  changed: { label: 'Changé', tone: 'info' },
};

/** Diff excerpt as plain text: untrusted repository content is never interpreted. */
function Patch({ patch }: { patch: string }) {
  const lines = patch.split('\n').slice(0, 400);
  return (
    <pre className="ghpatch" tabIndex={0} aria-label="Extrait du diff">
      {lines.map((l, i) => (
        <span key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : undefined}>
          {l}
          {'\n'}
        </span>
      ))}
      {patch.split('\n').length > 400 && <span className="hunk">… diff tronqué à 400 lignes, voir GitHub pour la suite.</span>}
    </pre>
  );
}

function FileRow({ file }: { file: GhCommitFile }) {
  const [open, setOpen] = useState(false);
  const s = STATUS[file.status] ?? { label: file.status, tone: 'neutral' as const };
  return (
    <li className="ghfile">
      <button type="button" className="ghfile__head" onClick={() => setOpen(o => !o)} aria-expanded={open} disabled={!file.patch}>
        <Badge tone={s.tone} size="sm">{s.label}</Badge>
        <code className="ghfile__name">{file.previousFilename ? `${file.previousFilename} → ${file.filename}` : file.filename}</code>
        <span className="ghfile__stats"><span className="add">+{file.additions}</span> <span className="del">−{file.deletions}</span></span>
      </button>
      {open && file.patch && <Patch patch={file.patch} />}
      {!file.patch && <p className="fine ghfile__nopatch">GitHub ne fournit pas de diff pour ce fichier (binaire ou trop volumineux).</p>}
    </li>
  );
}

export function CommitDetail({ fullName, sha, onClose }: { fullName: string; sha: string; onClose(): void }) {
  const { client } = useGithub();
  const [commit, setCommit] = useState<GhCommit | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    client.commit(fullName, sha, c.signal).then(setCommit, e => !c.signal.aborted && setError(e instanceof Error ? e.message : String(e)));
    return () => c.abort();
  }, [client, fullName, sha]);

  const [title, ...body] = (commit?.message ?? '').split('\n');
  return (
    <Dialog title={`Commit ${sha.slice(0, 7)}`} onClose={onClose} wide>
      {error && <div className="notice notice--bad" role="alert"><strong>Commit indisponible</strong><span>{error}</span></div>}
      {!commit && !error && <div className="skeleton-list" aria-busy="true">{[0, 1, 2].map(i => <span key={i} />)}</div>}
      {commit && (
        <div className="ghcommit">
          <h3>{title}</h3>
          {body.join('\n').trim() && <pre className="ghcommit__body">{body.join('\n').trim()}</pre>}
          <dl className="specs">
            <dt>Auteur</dt>
            <dd>{commit.author.name ?? 'Inconnu'}{commit.author.login && ` (@${commit.author.login})`}</dd>
            {commit.date && (<><dt>Date</dt><dd>{new Date(commit.date).toLocaleString('fr-FR')}</dd></>)}
            <dt>Hash</dt>
            <dd><code>{commit.sha}</code></dd>
            {commit.stats && (<><dt>Changements</dt><dd><span className="add">+{commit.stats.additions}</span> / <span className="del">−{commit.stats.deletions}</span> sur {commit.files?.length ?? 0} fichier(s)</dd></>)}
            {commit.verified !== undefined && (<><dt>Signature</dt><dd>{commit.verified ? 'Vérifiée par GitHub' : 'Non vérifiée'}</dd></>)}
          </dl>
          <p className="fine">Données issues directement de l’API GitHub.</p>
          {commit.files && commit.files.length > 0 && (
            <ul className="ghfiles">
              {commit.files.map(f => <FileRow key={f.filename} file={f} />)}
            </ul>
          )}
          {commit.files && commit.files.length >= 300 && <p className="fine">GitHub limite cette réponse à 300 fichiers.</p>}
          <div className="dialog__actions">
            {commit.htmlUrl && <Button onClick={() => void openExternal(commit.htmlUrl)}><Icon name="external" size={14} />Voir sur GitHub</Button>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
