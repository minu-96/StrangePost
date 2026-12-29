"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../src/data.js"), R = require("../src/rules.js");

// 어떤 편지만 일부러 틀리면서, 그 편지가 놓일 때마다 나온 도움을 모은다
function watch(seed, untilDay, wrongs) {
  const g = R.newGame(seed), seen = [];
  for (;;) {
    while (!R.dayDone(g)) {
      const l = g.pile[0], h = R.helpFor(g, l);
      if (h.stage) seen.push({ day: g.day, ...h, letter: l, sent: g.moves.length });
      const [place, tool] = wrongs(g, l) || [R.goal(g, l), R.toolNeeded(l)];
      R.send(g, place, tool);
    }
    if (g.day === untilDay) return { g, seen };
    R.nextDay(g);
  }
}
const other = (g, l) => R.chutes(g).find((p) => p !== R.goal(g, l));
const tries = (g, is) => g.history.filter((h) => is(h.letter) && h.verdict !== "ok").length;

test("다 맞히면 도움이 하나도 안 나옴", () => {
  for (let seed = 1; seed <= 50; seed++) assert.deepEqual(watch(seed, 6, () => null).seen, []);
});
test("다루는 표시: 2번에 1단계, 3번에 2단계, 해낸 뒤에는 없음", () => {
  for (const mark of ["wet", "break", "loose"]) {
    const { seen } = watch(3, 5, (g, l) => l.mark === mark && !l.turn && tries(g, (x) => x.mark === mark) < 4 && [R.goal(g, l), null]);
    assert.deepEqual(seen.map((s) => s.kind + s.stage), ["mark1", "mark2", "mark2"], mark);
    assert.ok(seen.every((s) => s.letter.mark === mark));
  }
});
test("돌리는 표시: 2, 3, 4번. 한 번 맞히면 없음", () => {
  for (const seed of [3, 4, 5, 6]) {
    const { g, seen } = watch(seed, 6, (g, l) => l.turn && tries(g, (x) => x.turn) < 5 && [l.to, null]);
    assert.deepEqual(seen.map((s) => s.kind + s.stage), ["turn1", "turn2", "turn3", "turn3"]);
    assert.ok(g.turnMeans);
  }
});
test("포갠 글자: 2, 3번. 여섯째 날에는 이것만 나옴", () => {
  const { seen } = watch(3, 6, (g, l) => D.joined[l.to] && tries(g, (x) => D.joined[x.to]) < 4 && [other(g, l), null]);
  assert.deepEqual(seen.map((s) => s.kind + s.stage), ["joined1", "joined2", "joined2"]);
  const all = watch(3, 6, (g, l) => g.day === 6 && l.returns < 3 && [other(g, l), null]).seen;
  assert.ok(all.length && all.every((s) => s.kind === "joined"));
});
test("곳 글자: 이어서 2번 틀리면 공책. 하나를 맞히면 멈춤", () => {
  let wrong = 0;
  const { seen } = watch(3, 2, (g, l) => g.day === 2 && wrong < 3 && (wrong++, [other(g, l), null]));
  assert.deepEqual(seen.map((s) => s.kind + s.stage), ["place1", "place1"]); // 셋째로 틀릴 때와 그다음 편지
  // 첫날에는 공책이 없어 나오지 않는다
  assert.deepEqual(watch(3, 1, (g, l) => l.returns < 2 && [other(g, l), null]).seen, []);
});
test("이레째에는 도움이 없음", () => {
  const { g } = watch(3, 6, () => null);
  R.nextDay(g);
  for (const w of D.letterOnWall) R.read(g, w === "turn" ? g.turnMeans : w);
  for (let i = 0; i < 6; i++) {
    assert.equal(R.helpFor(g, g.pile[0]).stage, 0);
    R.send(g, other(g, g.pile[0]), null);
  }
});
