// node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../src/data.js");
const R = require("../src/rules.js");
const SEEDS = 1000;

// ---- 기획서의 검산 예: 편지 넷뿐인 다섯째 날. 산 1, 젖음 1, 켜진 글자는 바다뿐
function example(turnMeans) {
  const g = R.newGame(1);
  g.turnMeans = turnMeans;
  const [ga, na, da, ra] = [
    { to: "mount", from: "sea", mark: null, turn: false },
    { to: "wood", from: "mount", mark: null, turn: true },
    { to: "sea", from: "wood", mark: "wet", turn: false },
    { to: "town", from: "mount", mark: "break", turn: true },
  ];
  g.letters[4] = [ga, na, da, ra];
  R.openDay(g, 5);
  g.run.mount = 1;
  g.run.wet = 1;
  return g;
}
// [받는 곳, 넣은 곳, 도구, 결과, 이어 한 번에, 그 뒤의 셈, 새로 켜짐]
function walk(g, rows) {
  rows.forEach(([to, place, tool, verdict, streak, run, lit = []], i) => {
    assert.equal(g.pile[0].to, to, `${i + 1}째 줄의 편지`);
    const before = { ...g.run };
    const r = R.send(g, place, tool);
    assert.equal(r.verdict, verdict, `${i + 1}째 줄의 결과`);
    assert.equal(g.today.streak, streak, `${i + 1}째 줄의 이어 한 번에`);
    assert.deepEqual(g.run, { ...before, ...run }, `${i + 1}째 줄의 셈`);
    assert.deepEqual(r.lit, lit, `${i + 1}째 줄에 켜진 것`);
  });
  assert.ok(R.dayDone(g));
}
test("검산 예: 돌려보냄인 판", () => {
  const g = example("back");
  walk(g, [
    ["mount", "mount", null, "ok", 1, { mount: 2 }, ["mount"]],
    ["wood", "wood", null, "place", 0, { mount: 0, turn: 0 }],
    ["sea", "sea", "pad", "wet", 0, { wet: 0 }],
    ["town", "mount", "pad", "ok", 1, { mount: 1, break: 1, turn: 1 }],
    ["wood", "mount", null, "ok", 1, {}],
    ["sea", "sea", "oil", "ok", 1, {}],
  ]);
  assert.equal(g.today.returns, 2);
  assert.equal(g.today.first, 2);
  assert.deepEqual(g.lit, { sea: 0, mount: 5 });
});
test("검산 예: 건너보냄인 판", () => {
  const g = example("across");
  walk(g, [
    ["mount", "mount", null, "ok", 1, { mount: 2 }, ["mount"]],
    ["wood", "mount", null, "place", 0, { wood: 0, turn: 0 }],
    ["sea", "sea", "oil", "ok", 1, { sea: 1, wet: 2 }, ["wet"]],
    ["town", "wood", null, "break", 0, { break: 0 }],
    ["wood", "town", "string", "stuck", 0, {}],
    ["town", "wood", "pad", "ok", 0, {}],
    ["wood", "town", null, "ok", 0, {}],
  ]);
  assert.equal(g.today.returns, 3);
  assert.equal(g.today.first, 2);
  assert.deepEqual(g.lit, { sea: 0, mount: 5, wet: 5 });
});

test("표시 4가지 × 도구 4가지 = 16칸", () => {
  const g = R.newGame(1);
  const want = { // 없음, 기름종이, 솜, 끈
    none: ["ok", "stuck", "stuck", "stuck"],
    wet: ["wet", "ok", "wet", "wet"],
    break: ["break", "break", "ok", "break"],
    loose: ["loose", "loose", "loose", "ok"],
  };
  for (const [mark, row] of Object.entries(want))
    [null, "oil", "pad", "string"].forEach((tool, i) => {
      const l = { to: "sea", from: "wood", mark: mark === "none" ? null : mark, turn: false };
      assert.equal(R.judge(g, l, "sea", tool), row[i], `${mark} × ${tool}`);
      assert.equal(R.judge(g, l, "town", tool), "place", "곳을 먼저 본다");
    });
});

test("날마다의 편지와 짝: 씨앗 1,000개", () => {
  const counts = [5, 8, 9, 9, 10, 10];
  const seen = { back: 0, across: 0, isle: 0, cabin: 0, firstWood: 0 };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const g = R.newGame(seed);
    assert.deepEqual(g.letters.map((d) => d.length), counts);
    assert.equal(new Set(Object.values(g.shape)).size, 8);
    seen[g.turnMeans]++;
    seen[g.reply.to]++;
    seen.firstWood += g.letters[1][1].to === "wood";
    g.letters.forEach((day, i) => {
      day.forEach((l, k) => {
        const plan = D.days[i].letters[k];
        assert.equal(l.mark, plan.mark || null);
        assert.equal(l.turn, !!plan.turn);
        if (plan.to in D.toolFor || D.places.includes(plan.to)) assert.equal(l.to, plan.to);
        assert.equal(l.from === null, i === 0);
        assert.ok(l.from !== l.to && !R.partsOf(l.to).includes(l.from));
        if (l.turn) assert.notEqual(l.from, R.opposite(l.to), "두 뜻이 같은 곳을 가리킴");
      });
      // 아무 곳은 넷씩 고르게
      const any = day.filter((_, k) => D.days[i].letters[k].to === "any").map((l) => l.to);
      for (let k = 0; k + 4 <= any.length; k += 4) assert.equal(new Set(any.slice(k, k + 4)).size, 4);
    });
  }
  for (const [k, n] of Object.entries(seen)) assert.ok(n > SEEDS * 0.45 && n < SEEDS * 0.55, `${k} ${n}`);
});

// 첫날부터 답장까지. 걸음마다 저장했다 이어도 같은지 본다
test("스모크: 첫날부터 답장까지, 어디서 끊어도 같은 판", () => {
  const means = new Set(), places = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    let g = R.newGame(seed);
    const again = () => {
      const back = R.replay(JSON.parse(JSON.stringify(R.toRecord(g))));
      assert.deepEqual(back, g);
      g = back;
    };
    while (g.day < 7) {
      while (!R.dayDone(g)) R.send(g, R.goal(g, g.pile[0]), R.toolNeeded(g.pile[0]));
      R.nextDay(g);
    }
    again();
    assert.throws(() => R.send(g, g.reply.to, null), "읽기 전에는 답장을 못 부침");
    const lit = { ...g.lit }, book = R.notebook(g);
    assert.equal(R.read(g, "loose").ok, false);
    again();
    assert.deepEqual(R.read(g, "sea"), { ok: false, word: "town", help: true, done: false });
    for (const w of D.letterOnWall) {
      assert.equal(R.readDone(g), false);
      assert.equal(R.read(g, w === "turn" ? g.turnMeans : w).ok, true);
      again();
    }
    assert.ok(R.readDone(g));
    assert.equal(g.reading.first, 7);
    assert.throws(() => R.read(g, "sea"));
    const wrong = R.opposite(g.reply.to);
    assert.equal(R.send(g, wrong, R.toolNeeded(g.pile[0])).verdict, "place");
    again();
    assert.equal(R.send(g, g.reply.to, null).verdict, g.reply.mark);
    const end = R.send(g, g.reply.to, R.toolNeeded(g.pile[0]));
    assert.equal(end.verdict, "ok");
    assert.ok(end.dayDone && R.dayDone(g));
    again();
    assert.deepEqual([g.lit, R.notebook(g)], [lit, book], "답장은 켜짐과 공책을 바꾸지 않음");
    assert.throws(() => R.nextDay(g));
    means.add(g.turnMeans);
    places.add(g.reply.to);
  }
  assert.equal(means.size + places.size, 4, "뜻 둘과 보낸 곳 둘을 모두 봄");
});

test("같은 씨앗이면 같은 판", () => {
  assert.deepEqual(R.newGame(77), R.newGame(77));
  assert.notDeepEqual(R.newGame(77).shape, R.newGame(78).shape);
});

// ---- 받은 postsim.js에 같은 편지와 같은 손을 넣어 견준다
test("postsim.js와 견주기: 결과, 셈, 켜진 날이 모두 같음", () => {
  const S = require("../docs/balance/sim/postsim.js");
  let sent = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const g = R.newGame(seed), s = S.newGame(seed), rnd = R.stream(seed, "hand");
    s.twist = g.turnMeans;
    s.days = g.letters.map((day) => day.map((l) => ({ to: l.to, from: l.from, handle: l.mark, back: l.turn, tried: [], returns: 0 })));
    for (let day = 1; day <= 6; day++) {
      if (day > 1) R.nextDay(g);
      s.day = day - 1;
      S.startDay(s);
      while (!R.dayDone(g)) {
        const l = g.pile[0];
        const right = rnd() < 0.6;
        const place = right ? R.goal(g, l) : R.pick(rnd, R.chutes(g));
        const tool = right && rnd() < 0.8 ? R.toolNeeded(l) : R.pick(rnd, [null, ...R.tools(g)]);
        assert.equal(R.send(g, place, tool).verdict, S.send(s, place, tool));
        for (const w of D.words) assert.equal(g.run[w], s.run[w] || 0, `씨앗 ${seed} ${w}`);
        assert.deepEqual(g.lit, s.lit);
        assert.equal(g.pile.length, s.pile.length);
        for (const k of ["returns", "first", "streak", "best"]) assert.equal(g.today[k], s.today[k]);
        sent++;
      }
    }
  }
  assert.ok(sent > SEEDS * 51);
});

test("되짚기: 어느 자리에서 끊어도 같은 판. 깨진 기록은 거절", () => {
  const g = R.newGame(5), rnd = R.stream(5, "hand");
  for (let day = 1; day <= 6; day++) {
    if (day > 1) {
      assert.deepEqual(R.replay(JSON.parse(JSON.stringify(R.toRecord(g)))), g, "저녁에 끊음");
      R.nextDay(g);
    }
    while (!R.dayDone(g)) {
      assert.deepEqual(R.replay(JSON.parse(JSON.stringify(R.toRecord(g)))), g);
      R.send(g, R.pick(rnd, R.chutes(g)), rnd() < 0.5 ? R.toolNeeded(g.pile[0]) : null);
    }
  }
  const good = R.toRecord(g);
  assert.ok(R.replay(good));
  for (const bad of [null, {}, { ...good, version: 0 }, { ...good, day: 2 }, { ...good, moves: [["moon", null]] }, { ...good, moves: [["isle", null]], day: 1 }])
    assert.equal(R.replay(bad), null);
});

test("약속: 셋의 셈, 어제 고른 것은 쉼, 끈을 풀면 깨짐", () => {
  const kinds = (day, vows) => R.vowChoices(day, vows).map((v) => `${v.kind}${v.n}`);
  assert.deepEqual(kinds(3, []), []);
  assert.deepEqual(kinds(4, []), ["returns1", "closed2", "streak6"]);
  assert.deepEqual(kinds(5, [{ day: 4, kind: "closed" }]), ["returns2", "streak5"]);
  assert.deepEqual(kinds(6, [{ day: 4, kind: "closed" }, { day: 5, kind: null }]), ["returns0", "closed1", "streak8"]);
  assert.deepEqual(kinds(7, []), []);
  // 씨앗마다 아무렇게나 넣고, 그날의 셈(today)과 같은 답인지
  const seen = {};
  for (let seed = 1; seed <= 300; seed++) {
    const g = R.newGame(seed), rnd = R.stream(seed, "hand"), careful = 0.75 + (seed % 5) * 0.06;
    for (let day = 1; day <= 6; day++) {
      if (day > 1) R.nextDay(g);
      while (!R.dayDone(g)) R.send(g, rnd() < careful ? R.goal(g, g.pile[0]) : R.pick(rnd, R.chutes(g)), R.toolNeeded(g.pile[0]));
      for (const { kind, n } of R.vowChoices(day, [])) {
        const want = kind === "streak" ? g.today.best >= n : g.today.returns <= n;
        assert.equal(R.vowKept(g, { day, kind }), want);
        assert.equal(R.vowKept(g, { day, kind, untied: true }), false);
        (seen[kind + day] ||= new Set()).add(want);
      }
      assert.equal(R.vowKept(g, { day, kind: null }), false);
    }
  }
  assert.ok(Object.values(seen).every((x) => x.size === 2), "지킨 때와 못 지킨 때를 모두 봄");
});

test("공책: 돌리는 표시는 맞힌 편지 3통, 포갠 글자는 넣어 본 곳", () => {
  const g = R.newGame(11);
  while (g.day < 6 || !R.dayDone(g)) {
    if (R.dayDone(g)) R.nextDay(g);
    const l = g.pile[0];
    if (l.turn && !l.returns) R.send(g, l.to, null); // 표시를 못 본 것처럼
    else R.send(g, R.goal(g, l), R.toolNeeded(l));
  }
  const book = R.notebook(g);
  const { turned } = book.find((p) => p.word === "turn");
  assert.equal(turned.length, 3);
  for (const t of turned) assert.equal(t.went, g.turnMeans === "back" ? t.from : R.opposite(t.to));
  assert.deepEqual(book.map((p) => p.word).sort(), ["break", "cabin", "isle", "loose", "mount", "sea", "town", "turn", "wet", "wood"]);
  const lines = book.reduce((n, p) => n + (p.turned?.length || 1), 0);
  assert.ok(lines <= 2 * D.bookRows, `두 장에 들어감: ${lines}줄`);
});

test("공책: 넣어 본 곳과 결과만, 첫날 것부터", () => {
  const g = R.newGame(3);
  R.send(g, "mount"); // 바다 편지를 산에
  R.send(g, "mount");
  assert.deepEqual(R.notebook(g), [
    { word: "sea", tries: [{ what: "mount", right: false }] },
    { word: "mount", tries: [{ what: "mount", right: true }] },
  ]);
  const h = R.newGame(3);
  R.openDay(h, 3);
  R.send(h, R.goal(h, h.pile[0]));
  const { to } = h.pile[0];
  R.send(h, to, "pad"); // 젖음에 솜
  assert.deepEqual(R.notebook(h).find((p) => p.word === "wet").tries, [{ what: "pad", right: false }]);
  assert.deepEqual(R.notebook(h).find((p) => p.word === to).tries, [{ what: to, right: true }], "곳은 맞았음");
});
