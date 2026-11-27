import { getProviderBrand, initialsOf } from '@cookcode/brand';

/**
 * Image URL for decorative galleries (OrbitImages). Tiles are light "app
 * icon" plates (styled in CSS), so the light-background logo variant is used.
 * Providers without an official logo get a self-contained neutral initials
 * tile — an SVG used as an image cannot load other files, so the logo itself
 * is never embedded by reference.
 */
export function brandOrbitImage(presetId: string, name: string): string {
  const logo = getProviderBrand(presetId)?.logo;
  if (logo) return logo.onLight;
  const label = initialsOf(name).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><text x="48" y="52" text-anchor="middle" dominant-baseline="middle" font-family="Geist Variable, system-ui, sans-serif" font-size="32" font-weight="600" fill="#52525b">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
