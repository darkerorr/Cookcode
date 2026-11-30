import { useMemo, useState, type CSSProperties } from 'react';
import { BUILT_IN_THEMES, DEFAULT_PREFS, createCustomTheme, getBuiltInTheme, resolveTheme, type Density, type MotionPreference, type ThemeDefinition } from '@cookcode/theme-engine';
import { createId } from '@cookcode/shared';
import { ALL_VIEWS } from '../App';
import { useUi, type UiPrefs } from '../state/ui';
import { useApp } from '../state/store';
import { Button, Field, Icon } from '../components/ui';

function ThemeCard({ theme, active, onSelect, onDelete }: { theme: ThemeDefinition; active: boolean; onSelect(): void; onDelete?: () => void }) {
  const { prefs } = useApp();
  // Preview each theme with its own tokens (user accent excluded so themes stay recognisable).
  const vars = useMemo(() => resolveTheme(theme, { ...prefs, accent: null, surfaceOpacity: null, blur: null }).vars, [theme, prefs]);
  return (
    <div className={`themecard ${active ? 'is-active' : ''}`}>
      <button type="button" className="themecard__select" onClick={onSelect} aria-pressed={active} aria-label={`Thème ${theme.name}`}>
        <div className="themecard__preview" style={vars as CSSProperties} data-scheme={theme.scheme}>
          <div className="tp__panel">
            <div className="tp__rail"><i /><i /><i /></div>
            <div className="tp__body">
              <b className="tp__title">Aa</b>
              <span className="tp__line" />
              <span className="tp__line tp__line--short" />
              <span className="tp__bubble" />
              <span className="tp__button" />
            </div>
          </div>
        </div>
        <span className="themecard__name">{theme.name}{active && <Icon name="check" size={14} />}</span>
        <span className="themecard__desc">{theme.description}</span>
      </button>
      {onDelete && <button type="button" className="themecard__delete" onClick={onDelete} aria-label={`Supprimer ${theme.name}`}><Icon name="trash" size={14} /></button>}
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange(v: T): void }) {
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, format, onChange, onReset }: { label: string; value: number; min: number; max: number; step: number; format(v: number): string; onChange(v: number): void; onReset?: () => void }) {
  return (
    <Field label={label}>
      {id => (
        <div className="slider">
          <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
          <output htmlFor={id}>{format(value)}</output>
          {onReset && <button type="button" className="link" onClick={onReset}>Thème</button>}
        </div>
      )}
    </Field>
  );
}

function CustomThemeEditor({ onDone }: { onDone(): void }) {
  const { saveCustomTheme, setPrefs } = useApp();
  const [name, setName] = useState('Mon thème');
  const [baseId, setBaseId] = useState('liquid-glass');
  const base = getBuiltInTheme(baseId)!;
  const [accent, setAccent] = useState(base.palette.accent);
  const [accent2, setAccent2] = useState(base.palette.accent2);
  const [bg, setBg] = useState(base.palette.bg);
  const [blur, setBlur] = useState(base.glass.blur);
  const [radius, setRadius] = useState(base.shape.radius);
  const rebase = (id: string) => {
    const b = getBuiltInTheme(id)!;
    setBaseId(id); setAccent(b.palette.accent); setAccent2(b.palette.accent2); setBg(b.palette.bg); setBlur(b.glass.blur); setRadius(b.shape.radius);
  };
  const overrides = { palette: { accent, accent2, bg, backdrop: bg === base.palette.bg ? base.palette.backdrop : bg }, glass: { blur }, shape: { radius } };
  const preview = createCustomTheme('preview', base, { ...overrides, name });
  return (
    <div className="editor glass">
      <h2>Créer un thème</h2>
      <div className="editor__grid">
        <div className="form">
          <Field label="Nom">{id => <input id={id} value={name} onChange={e => setName(e.target.value)} maxLength={40} />}</Field>
          <Field label="Basé sur">{id => <select id={id} value={baseId} onChange={e => rebase(e.target.value)}>{BUILT_IN_THEMES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}</Field>
          <div className="grid3">
            <Field label="Accent">{id => <input id={id} type="color" value={accent} onChange={e => setAccent(e.target.value)} />}</Field>
            <Field label="Second accent">{id => <input id={id} type="color" value={accent2} onChange={e => setAccent2(e.target.value)} />}</Field>
            <Field label="Fond">{id => <input id={id} type="color" value={bg} onChange={e => setBg(e.target.value)} />}</Field>
          </div>
          <Slider label="Flou du verre" value={blur} min={0} max={60} step={1} format={v => `${v}px`} onChange={setBlur} />
          <Slider label="Arrondi" value={radius} min={0} max={32} step={1} format={v => `${v}px`} onChange={setRadius} />
          <div className="dialog__actions">
            <Button variant="ghost" onClick={onDone}>Annuler</Button>
            <Button variant="primary" onClick={async () => {
              const id = createId('thm');
              const now = new Date().toISOString();
              await saveCustomTheme({ id, name: name.trim() || 'Mon thème', baseThemeId: baseId, overrides: overrides as never, createdAt: now, updatedAt: now });
              setPrefs({ themeId: id });
              onDone();
            }}>Enregistrer et appliquer</Button>
          </div>
        </div>
        <ThemeCard theme={preview} active={false} onSelect={() => undefined} />
      </div>
    </div>
  );
}

function InterfaceSettings() {
  const { ui, setUi, resetLayout } = useUi();
  const { notify } = useApp();
  const hidden = new Set(ui.hiddenViews);
  const hideable = ALL_VIEWS.filter(v => v.id !== 'home' && v.id !== 'appearance');
  return (
    <div className="tuning">
      <h2>Interface</h2>
      <div className="grid2">
        <Segmented<UiPrefs['sidebar']> label="Barre latérale" value={ui.sidebar} onChange={v => setUi({ sidebar: v })} options={[['manual', 'Selon le bouton Replier'], ['auto', 'Repliée sous 1200 px']]} />
        <Field label="Vue au démarrage">
          {id => (
            <select id={id} value={ui.startView} onChange={e => setUi({ startView: e.target.value as UiPrefs['startView'] })}>
              <option value="last">Dernière vue ouverte</option>
              {ALL_VIEWS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          )}
        </Field>
      </div>
      <fieldset className="checkgrid">
        <legend className="field__label">Entrées affichées dans la barre latérale</legend>
        {hideable.map(v => (
          <label key={v.id} className="check">
            <input type="checkbox" checked={!hidden.has(v.id)} onChange={() => setUi({ hiddenViews: hidden.has(v.id) ? ui.hiddenViews.filter(x => x !== v.id) : [...ui.hiddenViews, v.id] })} />
            {v.label}
          </label>
        ))}
      </fieldset>
      <p className="fine">Une entrée masquée reste accessible par la recherche (Ctrl/⌘ K). Vue d’ensemble et Personnalisation restent toujours visibles.</p>

      <h2>Espace de développement</h2>
      <div className="grid2">
        <Slider label="Taille du texte de l’éditeur" value={ui.editorFontSize} min={11} max={20} step={1} format={v => `${v}px`} onChange={v => setUi({ editorFontSize: v })} />
        <Segmented<'on' | 'off'> label="Retour à la ligne dans l’éditeur" value={ui.editorWrap ? 'on' : 'off'} onChange={v => setUi({ editorWrap: v === 'on' })} options={[['off', 'Désactivé'], ['on', 'Activé']]} />
      </div>
      <div className="row">
        <Button onClick={() => void resetLayout().then(() => notify('Disposition des panneaux réinitialisée.', 'success'))}>Réinitialiser la disposition des panneaux</Button>
        <span className="fine">Largeurs de l’explorateur, de l’agent et du panneau inférieur, et panneaux affichés.</span>
      </div>
    </div>
  );
}

export function AppearanceView() {
  const { prefs, setPrefs, themes, customThemes, deleteCustomTheme } = useApp();
  const [creating, setCreating] = useState(false);
  const theme = themes.find(t => t.id === prefs.themeId) ?? BUILT_IN_THEMES[0]!;
  const customIds = new Set(customThemes.map(t => t.id));
  return (
    <div className="page" aria-labelledby="appearance-title">
      <header className="page__head">
        <div>
          <h1 id="appearance-title" className="page__title">Personnalisation</h1>
          <p className="page__subtitle">Thème, réglages fins, barre latérale et espace de développement. Tout est enregistré sur cette machine.</p>
        </div>
        <div className="page__actions">
          <Button onClick={() => setPrefs({ ...DEFAULT_PREFS, themeId: prefs.themeId })}>Réinitialiser les réglages</Button>
          <Button variant="primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />Créer un thème</Button>
        </div>
      </header>
      {creating && <CustomThemeEditor onDone={() => setCreating(false)} />}
      <div className="themegrid">
        {themes.map(t => (
          <ThemeCard key={t.id} theme={t} active={t.id === prefs.themeId} onSelect={() => setPrefs({ themeId: t.id })} {...(customIds.has(t.id) && { onDelete: () => void deleteCustomTheme(t.id) })} />
        ))}
      </div>
      <div className="tuning">
        <h2>Réglages fins</h2>
        <div className="grid2">
          <Field label="Couleur d’accent">
            {id => (
              <div className="row">
                <input id={id} type="color" value={prefs.accent ?? theme.palette.accent} onChange={e => setPrefs({ accent: e.target.value })} />
                {prefs.accent && <button type="button" className="link" onClick={() => setPrefs({ accent: null })}>Accent du thème</button>}
              </div>
            )}
          </Field>
          <Slider label="Opacité des surfaces" value={prefs.surfaceOpacity ?? theme.palette.surfaceAlpha} min={0.2} max={1} step={0.01} format={v => `${Math.round(v * 100)} %`} onChange={v => setPrefs({ surfaceOpacity: v })} {...(prefs.surfaceOpacity !== null && { onReset: () => setPrefs({ surfaceOpacity: null }) })} />
          <Slider label="Intensité du flou" value={prefs.blur ?? theme.glass.blur} min={0} max={60} step={1} format={v => `${v}px`} onChange={v => setPrefs({ blur: v })} {...(prefs.blur !== null && { onReset: () => setPrefs({ blur: null }) })} />
          <Slider label="Arrondis" value={prefs.radiusScale} min={0.4} max={1.6} step={0.05} format={v => `${Math.round(v * 100)} %`} onChange={v => setPrefs({ radiusScale: v })} />
          <Slider label="Taille du texte" value={prefs.fontScale} min={0.85} max={1.2} step={0.05} format={v => `${Math.round(v * 100)} %`} onChange={v => setPrefs({ fontScale: v })} />
          <Segmented<Density> label="Densité" value={prefs.density} onChange={v => setPrefs({ density: v })} options={[['compact', 'Compacte'], ['comfortable', 'Confortable'], ['spacious', 'Aérée']]} />
          <Segmented<MotionPreference> label="Animations" value={prefs.motion} onChange={v => setPrefs({ motion: v })} options={[['system', 'Système'], ['full', 'Complètes'], ['reduced', 'Réduites'], ['off', 'Aucune']]} />
        </div>
        <p className="fine">« Système » suit le réglage de réduction des animations de votre système d’exploitation.</p>
      </div>
      <InterfaceSettings />
    </div>
  );
}
