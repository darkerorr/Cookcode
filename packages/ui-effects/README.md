# @cookcode/ui-effects

The four [React Bits](https://reactbits.dev) components provided in `cookcode.txt`, kept **verbatim**
(JavaScript + CSS variant) and typed through hand-written declaration files.

| Component | Source | Used by |
|-----------|--------|---------|
| `DepthText` | React Bits | Desktop welcome screen, website hero |
| `ElectricBorder` | React Bits | Highlighted cards (selected model, featured sections) |
| `OrbitImages` | React Bits — created by Dominik Koch | Desktop onboarding (provider ecosystems), website |
| `LogoLoop` | React Bits | Website provider strip |

## Rules

- `*.jsx` / `*.css` files are byte-identical to the sources in `cookcode.txt` (checked by
  `src/integrity.test.ts`). Do not edit them: wrap them instead.
- Every component already honours `prefers-reduced-motion`, pauses off-screen
  (IntersectionObserver) and stops its animation loop when idle.
- License: **MIT + Commons Clause** (see `LICENSE-REACT-BITS.md`). They may ship inside
  CookCode, but must not be redistributed or sold on their own. This package is private and
  must never be published.
