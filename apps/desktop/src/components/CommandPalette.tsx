import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Boxes, CornerDownLeft, FolderKanban, MessageSquare, Search } from 'lucide-react';
import type { Conversation, Project } from '@cookcode/database';
import { matchesSearch, queryCatalog } from '@cookcode/model-registry';
import { favKey, useApp, type ViewId } from '../state/store';
import { ProviderMark } from './ui';

export interface PaletteView {
  id: ViewId;
  label: string;
  icon: ReactNode;
  keywords?: string;
}

interface Item {
  key: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run(): void;
}

const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Global search over views, actions, conversations, projects, providers and models (Ctrl/⌘ K). */
export function CommandPalette({ views }: { views: PaletteView[] }) {
  const { db, setView, openConversation, openItem, providers, catalog } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(o => {
          if (!o) returnFocus.current = document.activeElement as HTMLElement | null;
          return !o;
        });
      }
    };
    const onOpen = () => {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('cookcode:palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('cookcode:palette', onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    requestAnimationFrame(() => input.current?.focus());
    void Promise.all([db.conversations.list(), db.projects.list('ws_default')]).then(([c, p]) => {
      setConversations(c);
      setProjects(p);
    });
  }, [open, db]);

  const close = () => {
    setOpen(false);
    returnFocus.current?.focus?.();
  };

  const items = useMemo<Item[]>(() => {
    const q = norm(query.trim());
    const hit = (s: string) => !q || q.split(/\s+/).every(t => norm(s).includes(t));
    const out: Item[] = [];
    for (const v of views) if (hit(`${v.label} ${v.keywords ?? ''}`)) out.push({ key: `v:${v.id}`, group: 'Aller à', label: v.label, icon: v.icon, run: () => setView(v.id) });
    const actions: Array<[string, ReactNode, () => void]> = [
      ['Nouvelle conversation', <MessageSquare size={16} />, () => openConversation(null)],
      ['Nouveau projet', <FolderKanban size={16} />, () => setView('projects')],
      ['Ajouter un fournisseur', <ArrowRight size={16} />, () => setView('providers')],
    ];
    for (const [label, icon, run] of actions) if (hit(label)) out.push({ key: `a:${label}`, group: 'Actions', label, icon, run });
    if (q) {
      for (const c of conversations.filter(c => hit(c.title)).slice(0, 6)) out.push({ key: `c:${c.id}`, group: 'Conversations', label: c.title, icon: <MessageSquare size={16} />, run: () => openConversation(c.id) });
      for (const p of projects.filter(p => hit(`${p.name} ${p.description ?? ''}`)).slice(0, 5)) out.push({ key: `p:${p.id}`, group: 'Projets', label: p.name, icon: <FolderKanban size={16} />, run: () => openItem('projects', p.id) });
      for (const p of providers.filter(p => hit(p.name)).slice(0, 5)) out.push({ key: `pr:${p.id}`, group: 'Fournisseurs', label: p.name, hint: p.baseUrl, icon: <ProviderMark provider={p} size={18} />, run: () => openItem('providers', p.id) });
      const models = queryCatalog(catalog, { search: query }).filter(m => matchesSearch(m, query)).slice(0, 8);
      for (const m of models) {
        const p = providers.find(x => x.id === m.providerId);
        out.push({ key: `m:${m.providerId}:${m.modelId}`, group: 'Modèles', label: m.displayName, hint: `${m.modelId}, ${m.providerName}`, icon: p ? <ProviderMark provider={p} modelId={m.modelId} size={18} /> : <Boxes size={16} />, run: () => openItem('models', favKey(m.providerId, m.modelId)) });
      }
    }
    return out;
  }, [query, views, conversations, projects, providers, catalog, setView, openConversation, openItem]);

  useEffect(() => setActive(0), [query]);

  if (!open) return null;
  const run = (it: Item | undefined) => {
    if (!it) return;
    setOpen(false);
    it.run();
  };

  let lastGroup = '';
  return (
    <div className="palette__backdrop" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className="palette chrome" role="dialog" aria-modal="true" aria-label="Recherche et commandes">
        <label className="palette__search">
          <Search size={17} aria-hidden="true" />
          <input
            ref={input}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Aller à, rechercher une conversation, un modèle, un projet…"
            aria-label="Rechercher"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `pal-${active}` : undefined}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(items.length - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); run(items[active]); }
              else if (e.key === 'Escape') { e.preventDefault(); close(); }
            }}
          />
          <kbd>Échap</kbd>
        </label>
        <ul className="palette__list" id="palette-list" role="listbox">
          {items.length === 0 && <li className="palette__none">Aucun résultat pour « {query} ».</li>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <li key={it.key} role="presentation">
                {header && <p className="palette__group">{header}</p>}
                <div
                  id={`pal-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`palette__item ${i === active ? 'is-active' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => run(it)}
                >
                  <span className="palette__icon">{it.icon}</span>
                  <span className="palette__label">{it.label}</span>
                  {it.hint && <span className="palette__hint">{it.hint}</span>}
                  {i === active && <CornerDownLeft size={14} className="palette__enter" aria-hidden="true" />}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
