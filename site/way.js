/** The way through a page in the order software reads it: from line to line, and never through a word. */

const SIDE = 14; // From the first word to the way beside it.
const under = ({ y, size }) => y + Math.min(size * 0.3, 8); // Just below the letters, like a line under a word.
const over = ({ y, size }) => y - size; // Above the capitals.
const sameRow = (a, b) => Math.abs(a.y - b.y) < b.size * 0.5;

/**
 * `lines` are in reading order: `x` is where the words begin, `end` where they end and `y` what they stand on.
 * For every line the answer has the corners on the way to it and, last, the place beside its first word.
 */
export function wayThrough(lines, width) {
  const inside = (x) => Math.min(width - 8, Math.max(8, x));
  const out = ({ fromRight }) => (fromRight ? 1 : -1); // The way out of a column, on the side where its words begin.
  /** How much is free beside the first word, as far as `rows` say. */
  const room = (line, rows) => Math.min(...rows.map(({ end }) => (end - line.x) * out(line)).filter((space) => space > 0));
  const beside = (line) => inside(line.x + out(line) * Math.min(SIDE, room(line, lines.filter((other) => sameRow(other, line))) / 2));

  /** Free of words all the way from a column to the height of `other`. Where there is room, a new way gets its own lane. */
  function lane(column, other, isNew) {
    const [top, bottom] = [column, other].sort((a, b) => a.y - b.y);
    const rows = lines.filter(({ y, size }) => y > over(top) && y - size * 0.7 < under(bottom));
    let x = isNew && room(column, rows) > 32 ? column.x + out(column) * 24 : beside(column);
    for (;;) {
      const hit = rows.map((row) => [row.x, row.end].sort((a, b) => a - b)).find(([left, right]) => x > left - 3 && x < right + 3);
      if (!hit) return inside(x);
      x = column.fromRight ? hit[1] + SIDE : hit[0] - SIDE;
    }
  }

  const way = [];
  lines.forEach((line, i) => {
    const to = [beside(line), line.y - line.size * 0.35];
    const before = lines[i - 1];
    if (!before) return way.push([to]);
    const from = way[i - 1].at(-1);
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    // Straight on: the words are beside it, also with a small step in or out.
    if (Math.abs(dx) < SIDE * 3 && Math.abs(dx) * line.size < dy * 16) return way.push([to]);
    const near = Math.abs(line.y - before.y) < line.size * 3;
    if (dx * out(before) < 0) {
      if (sameRow(before, line)) return way.push([[from[0], under(before)], [to[0], under(before)]]);
      const x = near ? to[0] : lane(line, before, true);
      return way.push([[from[0], under(before)], [x, under(before)], [x, to[1]], to]);
    }
    if (near && over(line) >= under(before)) return way.push([[from[0], under(before)], [to[0], over(line)], to]);
    const x = lane(before, line, dy < 0);
    const start = x === from[0] ? [] : [[from[0], under(before)], [x, under(before)]];
    way.push([...start, [x, over(line)], [to[0], over(line)], to]);
  });
  // A corner that lies where the way is already is none.
  return way.map((corners, i) => corners.filter((corner, k) => String(corner) !== String(corners[k - 1] ?? way[i - 1]?.at(-1))));
}

/** Where the number of a problem stands: at a line, or on the way from one line to the next, beside the words. */
export function placeOn(way, lines, [first, second]) {
  if (second === undefined) return way[first].at(-1);
  if (sameRow(lines[first], lines[second])) return [(lines[first].end + lines[second].x) / 2, way[second].at(-1)[1]];
  const corners = [way[first].at(-1), ...way[second]];
  const parts = corners.slice(1).map((corner, i) => [corners[i], corner]);
  const [from, to] = parts.toSorted((a, b) => Math.abs(b[1][1] - b[0][1]) - Math.abs(a[1][1] - a[0][1]))[0];
  return [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
}
