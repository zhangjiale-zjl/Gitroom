export type ThemeMode = 'system' | 'light' | 'dark';
const systemColorScheme = window.matchMedia('(prefers-color-scheme: dark)');
function prefersDark() {
  if (import.meta.env.MODE !== 'vscode') return systemColorScheme.matches;
  return document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast');
}
let selected: ThemeMode = 'system';
export const currentThemeMode = () => selected;

export function applyThemeMode(mode: ThemeMode) {
  selected = mode;
  const theme = mode === 'system' ? (prefersDark() ? 'dark' : 'light') : mode;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themeMode = mode;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
}

systemColorScheme.addEventListener('change', () => {
  if (selected === 'system') applyThemeMode(selected);
});

if (import.meta.env.MODE === 'vscode') {
  new MutationObserver(() => {
    if (selected === 'system') applyThemeMode(selected);
  }).observe(document.body, { attributeFilter: ['class'] });
  document.addEventListener('gitroom-theme', event => applyThemeMode((event as CustomEvent<ThemeMode>).detail));
}
