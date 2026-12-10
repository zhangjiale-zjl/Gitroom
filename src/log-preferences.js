function readLogFlags(defaults, saved) {
  const flags = { ...defaults };
  for (const key of Object.keys(flags)) {
    if (typeof saved?.[key] === 'boolean') flags[key] = saved[key];
  }
  return flags;
}

export function readLogOptions(saved) {
  return {
    sort: saved?.sort === 'topo' ? 'topo' : 'date',
    filters: readLogFlags({ firstParent: false, noMerges: false }, saved?.filters),
    fold: saved?.fold === true,
    show: readLogFlags({ compact: true, tags: true, longEdges: true, commitTime: false, refsLeft: true }, saved?.show),
    highlight: readLogFlags({ mine: true, merges: true, current: true, unpicked: false }, saved?.highlight),
  };
}

export function chooseLogOption(view, saved, type, key) {
  // A commit jump can relax view filters. Persist the option the user chose.
  if (type !== 'graph') {
    view[type][key] = saved[type][key] = !view[type][key];
  } else if (key === 'date' || key === 'topo') {
    view.sort = saved.sort = key;
  } else if (key === 'collapse' || key === 'expand') {
    view.fold = saved.fold = key === 'collapse';
    view.expandedRuns.clear();
  } else {
    view.filters[key] = saved.filters[key] = !view.filters[key];
  }
}
