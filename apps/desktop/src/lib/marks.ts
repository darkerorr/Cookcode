/**
 * Generated monogram marks (SVG data URIs). CookCode does not ship provider
 * logos it has no right to; these marks are explicitly generic.
 */
export function monogramSvg(monogram: string, color: string, size = 96): string {
  const text = monogram.replace(/[<>&"']/g, '').slice(0, 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0.55"/></linearGradient></defs>
<rect width="96" height="96" rx="26" fill="url(#g)"/><rect x="1.5" y="1.5" width="93" height="93" rx="24.5" fill="none" stroke="#fff" stroke-opacity="0.28" stroke-width="3"/>
<text x="48" y="50" text-anchor="middle" dominant-baseline="middle" font-family="Geist Variable, system-ui, sans-serif" font-size="38" font-weight="700" fill="#fff">${text}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
