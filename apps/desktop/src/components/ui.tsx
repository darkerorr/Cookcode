import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { resolveIdentity } from '@cookcode/model-registry';
import type { ProviderConfig, Support } from '@cookcode/shared';

export function Button({
  variant = 'secondary',
  size = 'md',
  busy,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md'; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
      className={`btn btn--${variant} btn--${size} ${className}`.trim()}
    >
      {busy && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export type IconName = keyof typeof ICONS;

const ICONS = {
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  compare: <><rect x="3" y="4" width="7" height="16" rx="2" /><rect x="14" y="4" width="7" height="16" rx="2" /></>,
  models: <><circle cx="12" cy="12" r="3" /><ellipse cx="12" cy="12" rx="9" ry="4" /><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(60 12 12)" /></>,
  providers: <><path d="M4 7h16M4 12h16M4 17h10" /><circle cx="18" cy="17" r="2" /></>,
  appearance: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none" /></>,
  privacy: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4-4" /></>,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  send: <path d="M5 12l14-7-5 14-2-6z" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  sliders: <path d="M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4" />,
  check: <path d="M5 12l5 5 9-10" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l3 3" /></>,
  pin: <path d="M9 4h6l-1 6 4 3H6l4-3zM12 13v7" />,
  github: <><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="7" r="2" /><path d="M6 7v10M18 9c0 5-6 3-12 8" /></>,
} as const;

export function ProviderMark({ provider, modelId, size = 28 }: { provider: Pick<ProviderConfig, 'name' | 'identity'>; modelId?: string; size?: number }) {
  const id = resolveIdentity(provider, modelId);
  if (id.image) return <img className="mark" src={id.image} alt="" width={size} height={size} />;
  return (
    <span className="mark" style={{ width: size, height: size, ['--mark' as string]: id.color, fontSize: size * 0.4 }} title={id.label} aria-hidden="true">
      {id.monogram}
    </span>
  );
}

const SUPPORT_LABEL: Record<Support, string> = { yes: 'oui', no: 'non', unknown: 'non communiqué' };

export function Capability({ label, value }: { label: string; value: Support }) {
  return (
    <span className={`cap cap--${value}`} title={`${label} : ${SUPPORT_LABEL[value]}`}>
      {label}
    </span>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | undefined; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <p className="field__error" role="alert">{error}</p> : hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={`dialog glass ${wide ? 'dialog--wide' : ''}`} onCancel={e => { e.preventDefault(); onClose(); }} aria-label={title}>
      <header className="dialog__head">
        <h2>{title}</h2>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Fermer"><Icon name="close" /></Button>
      </header>
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function relativeTime(iso: string | undefined): string {
  if (!iso) return 'jamais';
  const diff = Date.now() - Date.parse(iso);
  if (Number.isNaN(diff)) return '—';
  const m = Math.round(diff / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
