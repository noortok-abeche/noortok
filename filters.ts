export const FILTERS = [
  { id: 'none', label: 'أصلي', css: 'none' },
  { id: 'bright', label: 'ساطع', css: 'brightness(1.3) saturate(1.2)' },
  { id: 'warm', label: 'دافئ', css: 'sepia(0.4) saturate(1.3) brightness(1.1)' },
  { id: 'cool', label: 'بارد', css: 'hue-rotate(180deg) saturate(0.8) brightness(0.95)' },
  { id: 'bw', label: 'أبيض وأسود', css: 'grayscale(1) contrast(1.1)' },
  { id: 'vintage', label: 'كلاسيكي', css: 'sepia(0.6) contrast(1.2) brightness(0.9)' },
  { id: 'vivid', label: 'حيوي', css: 'saturate(2) contrast(1.15)' },
];

export function filterCss(id: string | null | undefined): string {
  return FILTERS.find((f) => f.id === id)?.css ?? 'none';
}
