import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCommitGraph } from '../src/commit-graph.js';

const windowSize = 41;
const windowCount = 5;
const root = windowSize * windowCount;
const topic = root - 1;
const main = 1;

// A merge at the tip reaches the topic branch near the bottom of the log.
const history = Array.from({ length: root + 1 }, (_, index) => ({
  index,
  parents: index === root ? [] : [index + 1],
}));
history[0].parents.push(topic);
history[topic - 1].parents = [root];

for (const longEdges of [true, false]) {
  test(`graph windows preserve filtered rows and merge paths, longEdges=${longEdges}`, () => {
    const rows = history.filter(row => row.index !== main);
    const options = { longEdges, head: 0 };
    const full = buildCommitGraph(history, rows, options);
    const expected = full.render(0, rows.length);
    const graph = buildCommitGraph(history, rows, options);
    assert.equal(graph.width, full.width);
    assert.match(expected[0], /graph-head/);
    assert.match(expected[0], /graph-amber/);
    assert.equal(expected[windowSize].includes('graph-amber'), longEdges);
    assert.match(expected[rows.length - 1], /graph-amber/);

    const actual = [];
    for (let start = 0; start < rows.length; start += windowSize) {
      actual.push(...graph.render(start, Math.min(start + windowSize, rows.length)));
    }
    assert.deepEqual(actual, expected);

    const end = rows.length;
    const start = end - windowSize;
    for (const [from, to] of [[start, end], [start - 1, end - 1], [start, end - 1],
      [start - 1, end], [0, windowSize], [end, end]]) {
      assert.deepEqual(graph.render(from, to), expected.slice(from, to));
    }
  });
}

test('first-parent windows omit the side branch even when scrolling back to the merge', () => {
  const rows = history.filter(row => row.index !== topic);
  const graph = buildCommitGraph(history, rows, { firstParent: true, longEdges: true, head: 0 });
  const bottom = graph.render(rows.length - windowSize, rows.length);
  const top = graph.render(0, windowSize);
  assert.doesNotMatch(bottom.concat(top).join(''), /graph-amber/);
  assert.match(top[0], /graph-head/);
});
