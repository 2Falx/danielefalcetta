/**
 * Brand colours for the skill chips (shown on hover with a mouse, on tap on
 * touch screens). Computed at build time so they stay readable: the brand
 * colour is moved toward the chip's own text colour just enough to reach
 * 4.5:1 for the text and 3:1 for the logo against that chip's background, in
 * both themes. Brand colours come only from simple-icons.json (plus Azure);
 * tools without one (OpenAI, chips without a logo) keep their resting colours.
 */
import meta from '../assets/logos/tech/simple-icons.json';
import type { TechName } from '../components/TechLogo.astro';

const brands: Partial<Record<TechName, string>> = {
  ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, v.hex])),
  azure: '#0078D4',
};

/** Theme tokens from global.css (keep in sync): chip backgrounds and text colours. */
const themes = {
  light: { plate: '#f5f6f8', surface: '#ffffff', ink: '#13213c' },
  dark: { plate: '#0b0f17', surface: '#121927', ink: '#e8ecf3' },
} as const;

/**
 * plain: Home chips (no fill, on the page); outline: Experience chips (surface);
 * lead: the filled first group on Experience (ink plate, plate text).
 */
export type ChipVariant = 'plain' | 'outline' | 'lead';
type Theme = (typeof themes)['light' | 'dark'];
const background: Record<ChipVariant, (t: Theme) => string> = {
  plain: (t) => t.plate,
  outline: (t) => t.surface,
  lead: (t) => t.ink,
};
const textColour: Record<ChipVariant, (t: Theme) => string> = {
  plain: (t) => t.ink,
  outline: (t) => t.ink,
  lead: (t) => t.plate,
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const luminance = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The brand colour, mixed toward `toward` in 2% steps until it reaches `min` against `bg`. */
const reach = (brand: string, bg: string, toward: string, min: number) => {
  const a = rgb(brand);
  const b = rgb(toward);
  for (let t = 0; t <= 1; t += 0.02) {
    const c = hex(a.map((v, i) => v + (b[i] - v) * t));
    if (contrast(c, bg) >= min) return c;
  }
  return toward;
};

/** Inline custom properties for a chip, or undefined when the tool has no brand colour. */
export const chipBrandStyle = (name: TechName | undefined, variant: ChipVariant): string | undefined => {
  const brand = name && brands[name];
  if (!brand) return undefined;
  return (['light', 'dark'] as const)
    .map((k) => {
      const t = themes[k];
      const s = k[0];
      return (
        `--lit-text-${s}:${reach(brand, background[variant](t), textColour[variant](t), 4.5)};` +
        `--lit-logo-${s}:${reach(brand, background[variant](t), textColour[variant](t), 3)}`
      );
    })
    .join(';');
};
