import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeOn, wayThrough } from '../site/way.js';

const WIDTH = 794;
const line = (x, y, end = x + 180, size = 10) => ({ x, y, end, size });
const way = (...lines) => wayThrough(lines, WIDTH);

test('down one column the way is straight, beside the words', () => {
  assert.deepEqual(way(line(40, 100), line(40, 120), line(55, 140)), [[[26, 96.5]], [[26, 116.5]], [[41, 136.5]]]);
});

test('on a row it runs under the words, and back between the rows', () => {
  const [, right, left] = way(line(40, 100), line(300, 100), line(40, 120));
  assert.deepEqual(right, [[26, 103], [286, 103]]);
  assert.deepEqual(left, [[26, 110], [26, 116.5]]); // Slanted, from under this row to above the next one.
});

test('a row need not be level to the pixel, and under big letters it stays close', () => {
  assert.deepEqual(way(line(40, 100), line(300, 103))[1], [[26, 103], [286, 103]]);
  assert.deepEqual(way(line(40, 100, 200, 50), line(300, 100))[1], [[26, 108], [286, 108]]);
});

test('a step in that is too steep or too wide goes round the words', () => {
  assert.deepEqual(way(line(40, 100), line(60, 110))[1], [[26, 103], [46, 103], [46, 106.5]]);
  assert.deepEqual(way(line(40, 100, 60), line(100, 300))[1], [[26, 103], [76, 103], [76, 296.5], [86, 296.5]]);
});

test('where two rows leave no room between them it goes over the second', () => {
  assert.deepEqual(way(line(300, 104), line(40, 110))[1], [[286, 100], [26, 100], [26, 106.5]]);
});

test('words above and below do not move a lane', () => {
  const lane = [[26, 203], [276, 203], [276, 96.5], [286, 96.5]];
  assert.deepEqual(way(line(250, 60, 480), line(40, 100), line(40, 200), line(300, 100))[3], lane);
  assert.deepEqual(way(line(40, 100), line(40, 200), line(300, 100), line(250, 240, 480))[2], lane);
});

test('up to the next column it takes the gap, in a lane of its own where there is room', () => {
  const column = [line(40, 100), line(40, 200)];
  assert.deepEqual(way(...column, line(300, 100))[2], [[26, 203], [276, 203], [276, 96.5], [286, 96.5]]);
  assert.deepEqual(way(...column, line(240, 100))[2], [[26, 203], [230, 203], [230, 96.5]]); // 20 free: in the middle.
});

test('down from a column on the right it goes over the line that comes next', () => {
  assert.deepEqual(way(line(300, 100), line(40, 200))[1], [[286, 190], [26, 190], [26, 196.5]]);
  assert.deepEqual(way(line(300, 200), line(40, 100))[1], [[286, 203], [276, 203], [276, 90], [26, 90], [26, 96.5]]);
});

test('a lane moves out until no word is in the way', () => {
  const wide = line(250, 150, 480);
  assert.deepEqual(way(line(40, 100), wide, line(40, 200), line(300, 100))[3].slice(1, 3), [[236, 203], [236, 96.5]]);
});

test('from the right to the left everything is the other way round', () => {
  const lines = [line(40, 100), line(300, 100), line(40, 120), line(40, 220), line(300, 140), line(250, 180), line(40, 300)];
  const turned = lines.map(({ x, end, ...rest }) => ({ ...rest, x: WIDTH - x, end: WIDTH - end, fromRight: true }));
  assert.deepEqual(wayThrough(turned, WIDTH), way(...lines).map((corners) => corners.map(([x, y]) => [WIDTH - x, y])));
});

test('it stays on the paper', () => {
  assert.deepEqual(way(line(2, 100))[0], [[8, 96.5]]);
});

test('a number stands at its line, or in the gap between two', () => {
  const lines = [line(40, 100, 200), line(300, 100), line(40, 220), line(300, 140)];
  const ways = wayThrough(lines, WIDTH);
  assert.deepEqual(placeOn(ways, lines, [2]), [26, 216.5]);
  assert.deepEqual(placeOn(ways, lines, [0, 1]), [250, 103]);
  assert.deepEqual(placeOn(ways, lines, [2, 3]), [276, (223 + 136.5) / 2]);
});
