// 사람을 흉내 내 엿새를 끝까지 하고, 되돌아온 편지를 기획서 RISK-03의 표와 견준다.
//   node tools/measure.js [판의 수=4000]
"use strict";
const fs = require("node:fs"), path = require("node:path");
const D = require("../src/data.js");
const R = require("../src/rules.js");
const LIMIT = 5000; // 한 판에 이보다 많이 넣으면 막힌 것으로 본다

// ---- 고르는 방법. (판, 맨 위 편지)를 보고 [구멍, 도구]를 고르고, 결과를 듣는다
const placeTries = (l) => l.tried.filter((t) => t.verdict === "place").map((t) => t.place);
const placeFound = (l) => l.tried.find((t) => t.verdict !== "place")?.place; // 곳은 맞았던 구멍

// 잊지 않고, 아닌 것을 지워 가며 고른다
function eliminator(rnd) {
  const could = {}; // 글자 → 아직 지워지지 않은 답
  const settle = (group) => { // 하나 남은 답은 다른 글자의 답이 아니다
    for (let again = true; again; ) {
      again = false;
      for (const a of group) if (could[a]?.length === 1)
        for (const b of group) if (b !== a && could[b]?.includes(could[a][0])) {
          could[b] = could[b].filter((x) => x !== could[a][0]);
          again = true;
        }
    }
  };
  const marks = Object.keys(D.toolFor);
  could.sea = ["sea"]; // 글자판이 붙어 있다
  let turn = null; // 돌리는 표시: null 아직 못 봄, 그 뒤로는 남은 뜻
  let guess = null;
  const read = (word, all, group) => {
    const taken = group.filter((w) => w !== word && could[w]?.length === 1).map((w) => could[w][0]);
    could[word] = (could[word] || all).filter((x) => !taken.includes(x));
    return R.pick(rnd, could[word]);
  };
  return {
    choose(g, l) {
      const here = R.chutes(g).filter((p) => D.places.includes(p));
      const readPlace = (w) => (D.joined[w] ? w : read(w, here, D.places));
      let place = placeFound(l);
      if (!place) {
        guess = l.turn && turn ? R.pick(rnd, turn) : null;
        place = guess === "back" ? readPlace(l.from) : guess === "across" ? R.opposite(readPlace(l.to)) : readPlace(l.to);
      }
      return [place, l.mark ? read(l.mark, R.tools(g), marks) : null];
    },
    hear(g, l, place, tool, verdict) {
      if (l.turn) {
        if (verdict === "place") turn = turn ? turn.filter((t) => t !== guess) : [...D.turns];
        else if (guess) turn = [guess];
      } else if (!D.joined[l.to]) {
        could[l.to] = verdict === "place" ? could[l.to].filter((p) => p !== place) : [place];
        settle(D.places);
      }
      if (l.mark && verdict !== "place") {
        could[l.mark] = verdict === "ok" ? [tool] : could[l.mark].filter((t) => t !== tool);
        settle(marks);
      }
    },
  };
}
// 글자를 안 보고, 그 편지로 아직 안 넣어 본 구멍을 무작위로. 망가져 오면 곳은 그대로 두고 맞는 도구
const presser = (rnd) => ({
  choose: (g, l) => (placeFound(l) ? [placeFound(l), R.toolNeeded(l)] : [R.pick(rnd, R.chutes(g).filter((p) => !placeTries(l).includes(p))), null]),
});
// 구멍은 무작위, 도구는 반은 안 입히고 반은 무작위
const guesser = (rnd) => ({
  choose: (g) => [R.pick(rnd, R.chutes(g)), R.tools(g).length && rnd() < 0.5 ? R.pick(rnd, R.tools(g)) : null],
});
const PEOPLE = { "지워 나감": eliminator, "다 눌러 봄": presser, "찍기": guesser };

// ---- 엿새를 끝까지
function play(seed, name, { resume = false } = {}) {
  let g = R.newGame(seed);
  const who = PEOPLE[name](R.stream(seed, name));
  const out = { returns: [], quiet: 0, words: {}, game: null };
  const met = new Set();
  let quiet = 0;
  for (;;) {
    while (!R.dayDone(g)) {
      if (g.moves.length > LIMIT) throw new Error(`막힘: ${name}, 씨앗 ${seed}, ${g.day}일`);
      const l = g.pile[0];
      const [place, tool] = who.choose(g, l);
      const fresh = [l.to, l.mark, l.turn && "turn"].filter((w) => w && !met.has(w));
      fresh.forEach((w) => met.add(w));
      if (!l.returns) for (const w of [...R.partsOf(l.to), l.mark, l.turn && "turn"]) if (w) out.words[w] = (out.words[w] || 0) + 1;
      const r = R.send(g, place, tool);
      who.hear?.(g, l, place, tool, r.verdict);
      quiet = fresh.length || r.lit.length ? 0 : quiet + 1;
      out.quiet = Math.max(out.quiet, quiet);
    }
    out.returns.push(g.today.returns);
    if (g.day === D.days.length) break;
    if (resume) g = R.replay(JSON.parse(JSON.stringify(R.toRecord(g))));
    R.nextDay(g);
    quiet = 0; // 날마다 새것이 온다
  }
  out.game = g;
  return out;
}

// 기획서의 표에서 견줄 값을 읽는다
function planned() {
  const text = fs.readFileSync(path.join(__dirname, "../docs/plan.md"), "utf8");
  return Object.fromEntries(Object.keys(PEOPLE).map((name) => {
    const row = text.match(new RegExp(`^\\| \\*\\*${name}\\*\\* \\|(.+)\\|$`, "m"))[1];
    return [name, row.split("|").map(Number)];
  }));
}
// 날마다 ±5%, 1보다 작은 값은 ±0.1
const close = (got, want) => Math.abs(got - want) <= (want < 1 ? 0.1 : want * 0.05) + 1e-9;

function compare(games) {
  const want = planned();
  return Object.keys(PEOPLE).map((name) => {
    const runs = Array.from({ length: games }, (_, i) => play(i + 1, name));
    const days = D.days.map((_, d) => runs.reduce((n, r) => n + r.returns[d], 0) / games);
    const got = [...days, days.reduce((a, b) => a + b)];
    return { name, runs, got, want: want[name], ok: got.map((x, i) => close(x, want[name][i])) };
  });
}

module.exports = { play, compare, PEOPLE };

if (require.main === module) {
  const games = Number(process.argv[2]) || 4000;
  console.log(`씨앗 1~${games}. 하루마다 되돌아온 편지의 평균 (괄호는 기획서)\n`);
  console.log("| 사람 | 1일 | 2일 | 3일 | 4일 | 5일 | 6일 | 모두 | 맞나 |\n|---|---|---|---|---|---|---|---|---|");
  const all = compare(games);
  for (const r of all) {
    console.log(`| ${r.name} | ${r.got.map((x, i) => `${x.toFixed(2)} (${r.want[i]})${r.ok[i] ? "" : " ✗"}`).join(" | ")} | ${r.ok.every(Boolean) ? "맞음" : "벗어남"} |`);
    if (!r.ok.every(Boolean)) process.exitCode = 1;
  }
  const { runs } = all[0];
  const least = Object.fromEntries(D.words.map((w) => [w, Math.min(...runs.map((r) => r.words[w] || 0))]));
  const lit = Object.fromEntries(D.words.map((w) => [w, Math.round((100 * runs.filter((r) => w in r.game.lit).length) / games) + "%"]));
  console.log("\n글자마다 한 판에 나온 수 (가장 적은 판):", JSON.stringify(least));
  console.log("지워 나감이 켠 비율:", JSON.stringify(lit));
  const q = runs.map((r) => r.quiet), max = Math.max(...q);
  console.log(`새것도 켜짐도 없이 이어진 편지 (지워 나감): 가장 긴 것 ${max}통, 8통을 넘은 판 ${((100 * q.filter((x) => x > 8).length) / games).toFixed(1)}%`);
}
