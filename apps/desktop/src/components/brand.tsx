import { brandForModel, getProviderBrand, initialsOf, type ProviderBrand } from '@cookcode/brand';

export interface BrandMarkProps {
  /** Provider preset id (e.g. "openrouter"); custom providers have none. */
  presetId?: string | null;
  /** Display name, used for the neutral fallback and the accessible label. */
  name: string;
  /** User-supplied image for custom providers. */
  customImage?: string;
  /** When set, the model's lab logo is preferred if CookCode ships an official one. */
  modelId?: string;
  size?: number;
  /** Decorative by default: the name is usually printed next to the mark. */
  labelled?: boolean;
}

/**
 * Official provider logo inside a consistent square tile. The light or dark
 * variant is chosen by CSS from the active theme. Without an official asset,
 * a neutral initials tile is shown — never an imitation of the brand.
 */
export function BrandMark({ presetId, name, customImage, modelId, size = 28, labelled = false }: BrandMarkProps) {
  const style = { width: size, height: size, ['--mark-size' as string]: `${size}px` };
  const a11y = labelled ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true as const };
  if (customImage) {
    return (
      <span className="brandmark brandmark--image" style={style} {...a11y}>
        <img src={customImage} alt="" />
      </span>
    );
  }
  const brand: ProviderBrand | undefined = (modelId && brandForModel(modelId)) || getProviderBrand(presetId);
  if (brand?.logo) {
    const { onLight, onDark, plate } = brand.logo;
    return (
      <span className={`brandmark brandmark--plate-${plate}`} style={style} title={brand.name} {...a11y}>
        {onLight === onDark ? (
          <img src={onLight} alt="" draggable={false} />
        ) : (
          <>
            <img className="brandmark__light" src={onLight} alt="" draggable={false} />
            <img className="brandmark__dark" src={onDark} alt="" draggable={false} />
          </>
        )}
      </span>
    );
  }
  return (
    <span className="brandmark brandmark--initials" style={style} title={brand?.unavailableReason ?? name} {...a11y}>
      {initialsOf(brand?.name ?? name)}
    </span>
  );
}
