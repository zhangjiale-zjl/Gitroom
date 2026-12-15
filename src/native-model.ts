import type { Commit, Entry, File, Snapshot } from './native';

type FileDetails = Map<string, File[]>;
const dayFormat = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const table = <T>(entries: [string, T][]): Record<string, T> => Object.assign(Object.create(null), Object.fromEntries(entries));

type LocalHunk = Entry['hunks'][number] & { staged: boolean; index: number; pending?: boolean };

function localHunks(patch: Entry | null | undefined, staged: boolean, pending: boolean): LocalHunk[] {
  return (patch?.hunks.length ? patch.hunks : [{ lines: [] }])
    .map((hunk, index) => ({ ...hunk, index, staged, pending }));
}

export function buildRepository(snapshot: Snapshot, commits: Commit[], files: FileDetails, diffs: Map<string, Entry | null>) {
  const indices = new Map(commits.map(({ oid }, index) => [oid, index]));
  const refs = table(Object.entries(snapshot.tags).flatMap(([name, oid]) => indices.has(oid) ? [[name, indices.get(oid)!]] : []));
  const heads = table(snapshot.branches.flatMap(({ name, oid }) => indices.has(oid) ? [[name, indices.get(oid)!]] : []));
  const tracking = table(snapshot.branches.flatMap(({ name, remote, upstream, ahead, behind }) =>
    remote && upstream ? [[name, { remote, branch: upstream, ahead, behind }]] : []));
  const remotes = snapshot.remotes.map(remote => ({
    ...remote,
    branches: table(Object.entries(remote.branches).flatMap(([branch, oid]) =>
      indices.has(oid) ? [[branch, indices.get(oid)!]] : [])),
  }));
  const rows = commits.map((commit, index) => {
    const date = new Date(commit.committed * 1000);
    return {
      ...commit, hash: commit.oid, date: dayFormat.format(date), authoredAt: timeFormat.format(commit.authored * 1000),
      committedAt: timeFormat.format(date), stamp: commit.committed, day: date.getDate(), index,
      parents: commit.parents.flatMap(oid => indices.has(oid) ? [indices.get(oid)!] : []),
      parentOids: commit.parents, firstParent: indices.get(commit.parents[0]),
      checks: '', get files() { return files.get(commit.oid) ?? []; }, refs: [] as [string, string][],
    };
  });
  const head = snapshot.head ? indices.get(snapshot.head) : undefined;
  for (const [name, index] of Object.entries(heads)) rows[index].refs.push([name === snapshot.branch ? 'head' : 'branch', name]);
  for (const [name, index] of Object.entries(refs)) rows[index].refs.push(['tag', name]);
  for (const { name, branches } of remotes) {
    for (const [branch, index] of Object.entries(branches)) rows[index].refs.push(['remote', name + '/' + branch]);
  }
  if (head !== undefined && !snapshot.branch) rows[head].refs.unshift(['head', 'HEAD']);

  const updates = new Map<string, () => void>();
  const changes = snapshot.changes.map(change => {
    const parts = (['index', 'working'] as const).flatMap(side => {
      const kind = change[side];
      if (!kind) return [];
      const key = diffKey(side, null, change.path);
      const counts = side === 'index' ? change.indexTotals : change.workingTotals;
      const item: File = [kind, change.path, 0, 0];
      const part = { item, side, hunks: [] as LocalHunk[], pending: true, totals: counts };
      const update = () => {
        const patch = diffs.get(key);
        part.pending = !diffs.has(key);
        part.totals = counts ?? (patch ? [patch.item[2], patch.item[3]] : null);
        item[2] = part.totals?.[0] ?? 0;
        item[3] = part.totals?.[1] ?? 0;
        part.hunks = localHunks(patch, side === 'index', part.pending);
      };
      update();
      updates.set(key, update);
      return [part];
    });
    const item: File = parts[0]?.item ?? ['M', change.path, 0, 0];
    return { item, unmerged: change.unmerged, get hunks() { return parts.flatMap(part => part.hunks); }, parts };
  });
  const parts = changes.flatMap(change => change.parts);
  const entries = parts.filter(part => part.side === 'index').concat(parts.filter(part => part.side === 'working'));
  const savedEntries = new WeakMap<File[], { item: File; revision: string; hunks: Entry['hunks'] }[]>();
  const stash = snapshot.stash.map(item => ({
    ...item, branch: '', date: '',
    get files() {
      const saved = files.get(revisionFilesKey(item.oid, true));
      if (!saved) return [];
      const cached = savedEntries.get(saved);
      if (cached) return cached;
      const entries = saved.map(file => ({
        item: file, revision: item.oid,
        get hunks() { return diffs.get(diffKey('stash', item.oid, file[1]))?.hunks ?? []; },
      }));
      savedEntries.set(saved, entries);
      return entries;
    },
  }));
  return {
    head, rows, indices, changes, entries, heads, tags: refs, tracking, remotes, stash,
    updateDiff: (key: string) => updates.get(key)?.(),
    logRoots: rows.map(row => row.index),
    branch: snapshot.branch ?? '', detached: snapshot.branch ? null : head ?? null,
    shelf: [], worktrees: snapshot.worktrees,
  };
}

export const diffKey = (side: string, revision: string | null, path: string) => JSON.stringify([side, revision, path]);
export const revisionFilesKey = (revision: string, stash = false) => stash ? `stash:${revision}` : revision;
