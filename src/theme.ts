import type { DesktopSession } from './desktop-session';

export const systemColorScheme = window.matchMedia('(prefers-color-scheme: dark)');

export function applyThemeMode(mode: DesktopSession['theme']) {
  const theme = mode === 'system' ? (systemColorScheme.matches ? 'dark' : 'light') : mode;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themeMode = mode;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
}
