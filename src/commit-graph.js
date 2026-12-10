const graphColors = ['green', 'amber', 'violet', 'teal', 'rose', 'blue', 'copper'];
const graphSize = {
  minWidth: 67, maxWidth: 164, height: 29, left: 14, right: 12, gap: 15, diagonalInset: 2,
  dot: 3.4, head: 5.5, headDot: 2.1, foldHalfWidth: 3, foldInset: 4,
  arrowHalfWidth: 3, arrowHead: 4, arrowStem: 11, longEdgeRows: 2,
};

export function logParents(row, firstParent) {
  if (!firstParent) return row.parents;
  const parent = row.parentOids ? row.firstParent : row.parents[0];
  return parent === undefined ? [] : [parent];
}

export function isLogMerge(row) {
  return (row.parentOids ?? row.parents).length > 1;
}

function pushByDate(queue, row, compare) {
  let index = queue.length;
  queue.push(row);
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (compare(queue[parent], row) <= 0) break;
    queue[index] = queue[parent];
    index = parent;
  }
  queue[index] = row;
}

function popByDate(queue, compare) {
  const first = queue[0];
  const last = queue.pop();
  if (!queue.length) return first;
  let index = 0;
  for (let child = 1; child < queue.length; child = index * 2 + 1) {
    if (child + 1 < queue.length && compare(queue[child + 1], queue[child]) < 0) child++;
    if (compare(last, queue[child]) <= 0) break;
    queue[index] = queue[child];
    index = child;
  }
  queue[index] = last;
  return first;
}

export function orderCommitRows(rows, compareDates, groupBranches) {
  const children = new Uint32Array(rows.length);
  for (const row of rows) for (const parent of row.parents) children[parent]++;
  const ready = rows.filter(row => children[row.index] === 0).sort(compareDates);
  // Only emit a parent after its children. Topological mode follows newly ready branches first.
  if (groupBranches) ready.reverse();
  const result = [];
  while (ready.length) {
    const row = groupBranches ? ready.pop() : popByDate(ready, compareDates);
    result.push(row);
    for (const parent of row.parents) {
      if (--children[parent] !== 0) continue;
      if (groupBranches) ready.push(rows[parent]);
      else pushByDate(ready, rows[parent], compareDates);
    }
  }
  return result;
}

function projectGraphParents(ordered, rows, firstParent) {
  const visible = new Map(rows.map((row, index) => [row.index, index]));
  const nearest = new Array(ordered.length);
  const targets = new Array(rows.length);
  for (let i = ordered.length - 1; i >= 0; i--) {
    const row = ordered[i];
    const parents = logParents(row, firstParent);
    const reachable = parents.length <= 1 ? nearest[parents[0]] ?? [] :
      [...new Set(parents.flatMap(parent => nearest[parent]))];
    const position = visible.get(row.index);
    // Carry connections through rows hidden by a filter or a collapsed series.
    if (position === undefined) nearest[row.index] = reachable;
    else {
      nearest[row.index] = [position];
      targets[position] = reachable;
    }
  }
  return targets;
}

function graphEdgePath(edge, row, xAt, longEdges) {
  const { height, diagonalInset, arrowHalfWidth, arrowHead, arrowStem, longEdgeRows } = graphSize;
  const center = height / 2;
  const outgoing = row === edge.start;
  const incoming = row === edge.end;
  const x = xAt(outgoing ? edge.from : edge.lane);
  const z = xAt(incoming ? edge.to : edge.lane);
  if (!longEdges && edge.end - edge.start > longEdgeRows) {
    if (outgoing) return `M${x} ${center}v${arrowStem}m${-arrowHalfWidth} ${-arrowHead}l${arrowHalfWidth} ${arrowHead} ${arrowHalfWidth} ${-arrowHead}`;
    if (incoming) return `M${z} ${center}v${-arrowStem}m${-arrowHalfWidth} ${arrowHead}l${arrowHalfWidth} ${-arrowHead} ${arrowHalfWidth} ${arrowHead}`;
    return '';
  }
  const top = outgoing ? center : 0;
  const bottom = incoming ? center : height;
  if (x === z) return `M${x} ${top}V${bottom}`;
  // Keep the stroke vertical where it meets the next row.
  return `M${x} ${top}V${top + diagonalInset}L${z} ${bottom - diagonalInset}V${bottom}`;
}

const graphColor = lane => `var(--graph-${graphColors[lane % graphColors.length]})`;

function graphNode(row, x, lane, head, gap) {
  const { height, dot, head: headRadius, headDot, foldInset, foldHalfWidth } = graphSize;
  const y = height / 2;
  const fill = graphColor(lane);
  if (row.folded) {
    const halfWidth = Math.min(foldHalfWidth, gap / 2);
    return `<rect class="graph-node" x="${x - halfWidth}" y="${foldInset}" width="${halfWidth * 2}" height="${height - foldInset * 2}" rx="${halfWidth}" fill="${fill}"/>`;
  }
  if (row.index === head) {
    const radius = Math.min(headRadius, gap / 2);
    return `<circle class="graph-head" cx="${x}" cy="${y}" r="${radius}" fill="var(--canvas)" stroke="${fill}"/>` +
      `<circle cx="${x}" cy="${y}" r="${Math.min(headDot, radius / 2)}" fill="${fill}"/>`;
  }
  return `<circle class="graph-node" cx="${x}" cy="${y}" r="${Math.min(dot, gap / 2)}" fill="${fill}"/>`;
}

export function buildCommitGraph(ordered, rows, { firstParent, longEdges, head }) {
  const { minWidth, maxWidth, height, left, right, gap } = graphSize;
  const parents = projectGraphParents(ordered, rows, firstParent);
  const incoming = rows.map(() => []);
  const occupied = new Set();
  const edges = [];
  let lastLane = 0;
  function reserveLane() {
    let lane = 0;
    while (occupied.has(lane)) lane++;
    occupied.add(lane);
    lastLane = Math.max(lastLane, lane);
    return lane;
  }

  const lanes = rows.map((row, index) => {
    const arriving = incoming[index];
    const lane = arriving[0]?.lane ?? reserveLane();
    for (const edge of arriving) {
      edge.to = lane;
      if (edge.lane !== lane) occupied.delete(edge.lane);
    }
    parents[index].forEach((end, parent) => {
      const track = parent === 0 ? lane : reserveLane();
      const edge = { start: index, end, from: lane, lane: track, to: track };
      edges.push(edge);
      incoming[end].push(edge);
    });
    if (!parents[index].length) occupied.delete(lane);
    return lane;
  });

  const width = Math.min(maxWidth, Math.max(minWidth, left + lastLane * gap + right));
  const spacing = lastLane ? Math.min(gap, (width - left - right) / lastLane) : gap;
  const xAt = lane => left + lane * spacing;

  return {
    width,
    render(start, end) {
      const paths = Array.from({ length: end - start }, () => []);
      for (const edge of edges) {
        if (edge.start >= end) break;
        for (let i = Math.max(start, edge.start); i <= edge.end && i < end; i++) {
          const path = graphEdgePath(edge, i, xAt, longEdges);
          if (path) paths[i - start].push(`<path class="graph-edge" d="${path}" stroke="${graphColor(edge.lane)}"/>`);
        }
      }
      return paths.map((parts, offset) => {
        const index = start + offset;
        const lane = lanes[index];
        const node = graphNode(rows[index], xAt(lane), lane, head, spacing);
        return `<svg class="graph" aria-hidden="true" viewBox="0 0 ${width} ${height}">${parts.join('')}${node}</svg>`;
      });
    },
  };
}
