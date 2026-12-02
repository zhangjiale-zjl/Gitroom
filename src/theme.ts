export type ThemeMode = 'system' | 'light' | 'dark';
const systemColorScheme = window.matchMedia('(prefers-color-scheme: dark)');
let selected: ThemeMode = 'system';
export const currentThemeMode = () => selected;

export function applyThemeMode(mode: ThemeMode) {
  selected = mode;
  const theme = mode === 'system' ? (systemColorScheme.matches ? 'dark' : 'light') : mode;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themeMode = mode;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
}

systemColorScheme.addEventListener('change', () => {
  if (selected === 'system') applyThemeMode(selected);
});
