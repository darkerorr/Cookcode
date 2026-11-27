/**
 * Font stacks. Families named first are bundled with the desktop app
 * (Fontsource, OFL); the rest are local fallbacks so nothing is fetched
 * from a remote font service at runtime.
 */
export const FONTS = {
  sans: "'Geist Variable', 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  grotesk: "'Space Grotesk Variable', 'Geist Variable', ui-sans-serif, system-ui, sans-serif",
  serif: "'Fraunces Variable', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
  tech: "'Chakra Petch', 'Space Grotesk Variable', ui-sans-serif, system-ui, sans-serif",
  rounded: "'SF Pro Rounded', 'Geist Variable', ui-rounded, system-ui, sans-serif",
  mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
} as const;
