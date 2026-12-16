/**
 * Verifies every text/background and UI pair used by the design tokens against WCAG AA.
 * Text needs 4.5:1; large text and non-text UI indicators need 3:1.
 */

type Palette = {
  bg: string;
  surface: string;
  surface2: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  accentStrong: string;
  accentSoft: string;
  success: string;
  danger: string;
  onAccent: string;
  onDanger: string;
  onInk: string;
  onSuccess: string;
};

const LIGHT: Palette = {
  bg: '#FAF8F5',
  surface: '#FFFFFF',
  surface2: '#F1EEE9',
  ink: '#14110F',
  muted: '#6B645C',
  line: '#8F867B',
  accent: '#C9A15A',
  accentStrong: '#7A5C25',
  accentSoft: '#F3E8D5',
  success: '#2F7D55',
  danger: '#B3372F',
  onAccent: '#14110F',
  onDanger: '#FFFFFF',
  onInk: '#FFFFFF',
  onSuccess: '#FFFFFF',
};

const DARK: Palette = {
  bg: '#0F0D0C',
  surface: '#1A1715',
  surface2: '#242019',
  ink: '#F5F1EA',
  muted: '#A39A8F',
  line: '#7D7466',
  accent: '#D8B26B',
  accentStrong: '#E8C27F',
  accentSoft: '#2E2618',
  success: '#4CB883',
  danger: '#E08A7D',
  onAccent: '#14110F',
  onDanger: '#2A0F0C',
  onInk: '#0F0D0C',
  onSuccess: '#0F0D0C',
};

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

type Pair = { name: string; text: string; bg: string; min: 3 | 4.5 };

function textPairs(p: Palette): Pair[] {
  return [
    { name: 'ink on bg', text: p.ink, bg: p.bg, min: 4.5 },
    { name: 'ink on surface', text: p.ink, bg: p.surface, min: 4.5 },
    { name: 'ink on surface-2', text: p.ink, bg: p.surface2, min: 4.5 },
    { name: 'ink on accent-soft', text: p.ink, bg: p.accentSoft, min: 4.5 },
    { name: 'muted on bg', text: p.muted, bg: p.bg, min: 4.5 },
    { name: 'muted on surface', text: p.muted, bg: p.surface, min: 4.5 },
    { name: 'muted on surface-2', text: p.muted, bg: p.surface2, min: 4.5 },
    { name: 'muted on accent-soft', text: p.muted, bg: p.accentSoft, min: 4.5 },
    { name: 'success on surface', text: p.success, bg: p.surface, min: 4.5 },
    { name: 'success on bg', text: p.success, bg: p.bg, min: 4.5 },
    { name: 'danger on surface', text: p.danger, bg: p.surface, min: 4.5 },
    { name: 'danger on bg', text: p.danger, bg: p.bg, min: 4.5 },
    { name: 'primary button label on ink', text: p.onInk, bg: p.ink, min: 4.5 },
    { name: 'danger button label on danger', text: p.onDanger, bg: p.danger, min: 4.5 },
    { name: 'selected chip label on accent', text: p.onAccent, bg: p.accent, min: 4.5 },
    { name: 'success chip label on success', text: p.onSuccess, bg: p.success, min: 4.5 },
  ];
}

function uiPairs(p: Palette): Pair[] {
  return [
    { name: 'line on surface (border)', text: p.line, bg: p.surface, min: 3 },
    { name: 'line on bg (border)', text: p.line, bg: p.bg, min: 3 },
    { name: 'line on surface-2 (border)', text: p.line, bg: p.surface2, min: 3 },
    { name: 'focus ring on surface', text: p.accentStrong, bg: p.surface, min: 3 },
    { name: 'focus ring on bg', text: p.accentStrong, bg: p.bg, min: 3 },
    { name: 'focus ring on accent-soft', text: p.accentStrong, bg: p.accentSoft, min: 3 },
    { name: 'selected border on surface', text: p.accentStrong, bg: p.surface, min: 3 },
    { name: 'danger edge on surface', text: p.danger, bg: p.surface, min: 3 },
  ];
}

const MODES: Array<{ name: string; palette: Palette }> = [
  { name: 'Light', palette: LIGHT },
  { name: 'Dark', palette: DARK },
];

let failures = 0;
for (const { name, palette } of MODES) {
  process.stdout.write(`\n[${name}]\n`);
  for (const pair of [...textPairs(palette), ...uiPairs(palette)]) {
    const ratio = contrast(pair.text, pair.bg);
    const ok = ratio >= pair.min;
    if (!ok) failures += 1;
    process.stdout.write(
      `${ok ? 'PASS' : 'FAIL'}  ${pair.name.padEnd(38)} ${ratio.toFixed(2)}:1  (need ${pair.min}:1)\n`,
    );
  }
}

process.stdout.write(`\n${failures === 0 ? 'All pairs pass' : `${failures} pair(s) need fixes`}\n`);
process.exitCode = failures === 0 ? 0 : 1;
