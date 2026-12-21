import { native, type Project } from './native';
import type { ThemeMode } from './theme';

export type DesktopSession = Record<string, unknown> & {
  nativeProjects: Project[];
  project: string | null;
  open: string[];
  age: string[];
  pin: string[];
  theme: ThemeMode;
};

const layoutKeys = ['columnLayouts', 'paneLayouts', 'branchLayouts', 'logPreferences', 'changesLayouts', 'projectSummaries'];
const sessionSaveDelay = 175;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave: { preferences: Record<string, unknown>; onError: (cause: unknown) => void } | undefined;
let saving = Promise.resolve();

export function flushDesktopSession() {
  clearTimeout(saveTimer);
  const next = pendingSave;
  if (next) {
    pendingSave = undefined;
    saving = saving.then(() => native.save(next.preferences)).catch(next.onError);
  }
  return saving;
}

export function scheduleDesktopSave(
  preferences: Record<string, unknown>,
  onError: (cause: unknown) => void,
  immediate = false,
) {
  pendingSave = { preferences, onError };
  if (immediate) {
    void flushDesktopSession();
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushDesktopSession(), sessionSaveDelay);
}

export function restoreDesktopSession(saved: Record<string, unknown> | null): DesktopSession {
  const projects = new Map<string, Project>();
  for (const item of Array.isArray(saved?.nativeProjects) ? saved.nativeProjects : []) {
    if (item && typeof item.id === 'string' && /^git-[a-f0-9]{16}$/.test(item.id) &&
        typeof item.name === 'string' && typeof item.path === 'string' && item.path) {
      projects.set(item.id, item);
    }
  }
  const known = (values: unknown): string[] => Array.isArray(values)
    ? [...new Set(values.filter((id): id is string => typeof id === 'string' && projects.has(id)))]
    : [];
  const open = known(saved?.open);
  const project = known([saved?.project])[0] ?? open[0] ?? null;
  if (project && !open.includes(project)) open.push(project);

  const session: DesktopSession = {
    ...saved,
    nativeProjects: [...projects.values()], project, open,
    age: [...new Set([...known(saved?.age), ...projects.keys()])],
    pin: known(saved?.pin),
    theme: saved?.theme === 'light' || saved?.theme === 'dark' ? saved.theme : 'system',
  };
  delete session.custom;
  delete session.repositories;
  for (const key of layoutKeys) {
    const layouts = saved?.[key];
    if (layouts && typeof layouts === 'object') {
      session[key] = Object.fromEntries(Object.entries(layouts).filter(([id]) => projects.has(id)));
    }
  }
  return session;
}

export function openInSession(session: DesktopSession, project: Project): DesktopSession {
  return {
    ...session,
    nativeProjects: [...session.nativeProjects.filter(item => item.id !== project.id), project],
    project: project.id,
    open: [...new Set([...session.open, project.id])],
    age: [project.id, ...session.age.filter(id => id !== project.id)],
  };
}
