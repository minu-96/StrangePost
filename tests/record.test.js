"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const D = require("../src/data.js"), R = require("../src/rules.js"), RECORD = require("../src/record.js");
const { TEXT } = require("../src/text.js");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

// 편지마다 [구멍, 도구, 걸린 초]를 정하는 함수로 사흘을 한다. 편지는 앞의 것이 끝나고 1초 뒤에 놓인다
function playThree(choose, seed = 9) {
  const s = RECORD.begin(seed), g = R.newGame(seed);
  let at = 1;
  for (let day = 1; day <= 3; day++) {
    if (day > 1) R.nextDay(g);
    s.day = day;
    while (!R.dayDone(g)) {
      const [place, tool, t] = choose(g, g.pile[0]);
      s.moves.push([place, tool, at, t, 0, 0]);
      R.send(g, place, tool);
      at += t + 1;
    }
  }
  s.clock = at;
  return { s, g };
}
const row = (s, name) => RECORD.rows(s).find((l) => l.includes(`| ${name} |`));

test("첫판 표: 다 맞히면 틀린 수 0, 다시 혼자 모두", () => {
  const { s, g } = playThree((g, l) => [R.goal(g, l), R.toolNeeded(l), 2]);
  assert.equal(row(s, "편지 넣기"), "| A | 편지 넣기 | 1 | 3 | 0 | 0 |  |");
  const n = g.history.filter((h) => h.letter.to === "mount").length;
  assert.equal(row(s, "곳 글자: 산"), `| A | 곳 글자: 산 | 4 | 6 | 0 | 0 | ${n - 1}/${n - 1} |`);
  assert.match(row(s, "다루는 표시: 젖음"), /\| 0 \| 0 \| 2\/2 \|$/);
  assert.equal(row(s, "돌리는 표시"), undefined, "안 나온 것은 적지 않음");
});
test("첫판 표: 해내기 전에 틀린 수와 그 뒤의 한 번에", () => {
  let wrong = 0, late = 0;
  const { s } = playThree((g, l) => {
    if (l.mark === "break" && wrong < 1) return wrong++, [R.goal(g, l), "oil", 2]; // 첫 깨짐을 한 번 틀림
    if (l.mark === "break" && g.history.some((h) => h.letter.mark === "break" && h.verdict === "ok") && !l.returns && late < 1)
      return late++, [R.goal(g, l), null, 2]; // 해낸 뒤에 한 번 틀림
    return [R.goal(g, l), R.toolNeeded(l), 2];
  });
  // 깨짐은 셋: 틀린 것, 바로 다음에 맞힌 것(처음 해냄), 그 뒤의 것(틀림)
  assert.match(row(s, "다루는 표시: 깨짐"), /\| 1 \| 0 \| 0\/1 \|$/);
});
test("도구의 도움: 같은 표시로 두 번 망가지면 나오고, 해낸 뒤에는 안 나옴. 기록에는 그 표시에만", () => {
  const helps = [];
  const { s } = playThree((g, l) => {
    const spoiled = g.history.filter((h) => h.verdict === "wet").length;
    if (l.mark === "wet") helps.push([spoiled, g.history.some((h) => h.letter.mark === "wet" && h.verdict === "ok"), R.markHelp(g, l)]);
    else assert.equal(R.markHelp(g, l), 0);
    return [R.goal(g, l), l.mark === "wet" && spoiled < 2 ? "pad" : R.toolNeeded(l), 2];
  });
  assert.ok(helps.some(([, , h]) => h === 1));
  for (const [spoiled, solved, h] of helps) assert.equal(h, spoiled >= 2 && !solved ? 1 : 0);
  const g = R.newGame(s.seed); // 나온 도움을 기록에 적어 표를 본다
  s.moves.forEach((m) => {
    if (R.dayDone(g)) R.nextDay(g);
    m[5] = R.markHelp(g, g.pile[0]);
    R.send(g, m[0], m[1]);
  });
  assert.match(row(s, "다루는 표시: 젖음"), /\| 2 \| 1 \|/);
  for (const n of ["곳 글자: 산", "곳 글자: 숲", "곳 글자: 마을", "다루는 표시: 깨짐"]) assert.match(row(s, n), /\| 0 \| 0 \|/);
});
test("되짚기 한 줄로 같은 판이 다시 풀림", () => {
  const { s, g } = playThree((g, l) => [l.returns ? R.goal(g, l) : "sea", R.toolNeeded(l), 1.5]);
  const back = RECORD.fromLine(RECORD.toLine(s));
  assert.deepEqual(back, s);
  const h = R.replay(back);
  assert.deepEqual([h.lit, h.run, h.today, h.pile], [g.lit, g.run, g.today, g.pile]);
  assert.ok(!RECORD.toLine(s).includes("\n"));
  for (const bad of ["", "{", "null", '{"version":1,"seed":1}']) assert.equal(RECORD.fromLine(bad), null);
});

test("첫판 표: 편지 읽기. 답장은 다른 줄에 섞이지 않음", () => {
  const s = RECORD.begin(9), g = R.newGame(9);
  while (g.day < 7) {
    while (!R.dayDone(g)) {
      s.moves.push([R.goal(g, g.pile[0]), R.toolNeeded(g.pile[0]), 1, 1, 0, 0]);
      R.send(g, ...s.moves.at(-1));
    }
    R.nextDay(g);
  }
  s.day = 7;
  s.readAt = 500;
  const before = RECORD.rows(s).filter((l) => !l.includes("편지 읽기"));
  assert.equal(row(s, "편지 읽기"), "| A | 편지 읽기 | 500 |  | 0 | 0 | 0/8 |");
  s.reads = [["sea", 500, 2]];
  for (const w of D.letterOnWall) s.reads.push([w === "turn" ? g.turnMeans : w, 502 + 3 * s.reads.length, 3]);
  s.moves.push([R.opposite(g.reply.to), null, 540, 2, 0, 0]);
  assert.equal(row(s, "편지 읽기"), "| A | 편지 읽기 | 500 | 529 | 1 | 0 | 7/8 |");
  assert.deepEqual(RECORD.rows(s).filter((l) => !l.includes("편지 읽기")), before);
});

test("첫판 표: 약속은 처음 카드가 나온 때와 고른 때", () => {
  const { s } = playThree((g, l) => [R.goal(g, l), R.toolNeeded(l), 2]);
  assert.equal(row(s, "약속"), undefined);
  s.vows = [{ day: 4, kind: null, untied: false, at: 100, t: 7.4 }];
  assert.equal(row(s, "약속"), "| A | 약속 | 100 | 107 | 0 | 0 |  |");
});

test("화면의 말: 기획의 표에 있는 것만, 한 덩이 20자(시작은 25자), 모두 400자 아래", () => {
  const plan = read("docs/plan.md");
  const table = plan.slice(plan.indexOf("### 화면에 나오는 말"), plan.indexOf("이 표에 없는 말이 필요하면"));
  const { start, days, ...rest } = TEXT;
  const all = [];
  const walk = (x) => (typeof x === "string" ? all.push(x) : Object.values(x).forEach(walk));
  walk(rest);
  for (const t of [...start, ...all, days[0], days[6]]) assert.ok(table.includes(t) || table.includes(t.replace(" {n}", "")), t);
  for (const t of start) assert.ok(t.length <= 25, t);
  for (const t of all) assert.ok(t.length <= 20, t);
  assert.ok([...start, ...all, ...days].join("").length < 400);
});
test("text.js 말고는 코드에 한글이 없음 (주석은 됨)", () => {
  for (const f of ["src/data.js", "src/rules.js", "src/record.js", "src/view.js"]) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
    assert.ok(!/[가-힣]/.test(code), `${f}: ${code.match(/.*[가-힣].*/)?.[0]}`);
  }
});
