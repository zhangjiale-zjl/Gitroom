import type { Commit, Entry, File, Snapshot } from './native';

type FileDetails = Map<string, File[]>;
const dayFormat = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const table = <T>(entries: [string, T][]): Record<string, T> => Object.assign(Object.create(null), Object.fromEntries(entries));

type LocalHunk = Entry['hunks'][number] & { staged: boolean; index: number; pending?: boolean };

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
      checks: '', files: files.get(commit.oid) ?? [], refs: [] as [string, string][],
    };
  });
  const head = snapshot.head ? indices.get(snapshot.head) : undefined;
  for (const [name, index] of Object.entries(heads)) rows[index].refs.push([name === snapshot.branch ? 'head' : 'branch', name]);
  for (const [name, index] of Object.entries(refs)) rows[index].refs.push(['tag', name]);
  for (const { name, branches } of remotes) {
    for (const [branch, index] of Object.entries(branches)) rows[index].refs.push(['remote', name + '/' + branch]);
  }
  if (head !== undefined && !snapshot.branch) rows[head].refs.unshift(['head', 'HEAD']);

  const changes = snapshot.changes.map(change => {
    const parts = (['index', 'working'] as const).flatMap(side => {
      const kind = change[side];
      if (!kind) return [];
      const key = diffKey(side, null, change.path);
      const patch = diffs.get(key);
      const loading = !diffs.has(key);
      const totals = (side === 'index' ? change.indexTotals : change.workingTotals) ??
        (patch && [patch.item[2], patch.item[3]]);
      const item: File = [kind, change.path, totals?.[0] ?? 0, totals?.[1] ?? 0];
      const hunks: LocalHunk[] = (patch?.hunks.length ? patch.hunks : [{ lines: [] }])
        .map((hunk, index) => ({ ...hunk, index, staged: side === 'index', pending: loading }));
      return [{ item, side, hunks, pending: loading, totals: totals ?? null }];
    });
    const item: File = parts[0]?.item ?? ['M', change.path, 0, 0];
    return { item, unmerged: change.unmerged, hunks: parts.flatMap(part => part.hunks), parts };
  });
  const stash = snapshot.stash.map(item => ({
    ...item, branch: '', date: '',
    files: (files.get(revisionFilesKey(item.oid, true)) ?? []).map(file => ({
      item: file, revision: item.oid,
      hunks: diffs.get(diffKey('stash', item.oid, file[1]))?.hunks ?? [],
    })),
  }));
  return {
    head, rows, changes, heads, tags: refs, tracking, remotes, stash,
    logRoots: rows.map(row => row.index),
    branch: snapshot.branch ?? '', detached: snapshot.branch ? null : head ?? null,
    shelf: [], worktrees: snapshot.worktrees,
  };
}

export const diffKey = (side: string, revision: string | null, path: string) => JSON.stringify([side, revision, path]);
export const revisionFilesKey = (revision: string, stash = false) => stash ? `stash:${revision}` : revision;
