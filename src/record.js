// 판의 기록: 저장, 첫판 표, 되짚기. 화면을 모른다
// 판(session) = { version, seed, day, clock, moves, news, stray, before, cur }
//   moves: [구멍, 도구, 편지가 놓인 초, 걸린 초, 공책을 열었나(0/1), 나온 도움(0이나 "mark1"처럼 종류와 단계)]
//   news: 새것이 나온 뒤 처음 누른 것 { what, at, first, after, own }. after, own은 나온 뒤 지난 초(own은 그것을 처음 누른 때)
//   stray: 꾸밈이나 빈 곳을 누른 수, before: 첫 편지를 넣기 전에 편지와 구멍이 아닌 것을 누른 수
//   vows: 아침에 고른 약속 { day, kind(null이면 그냥 시작), untied, at, t }
//   readAt: 이레째에 편지가 내려온 초, reads: [고른 뜻, 앞의 것이 끝난 초, 걸린 초]
//   cur: 지금 책상의 편지 { at, book }
"use strict";
const RECORD = (() => {
  const inNode = typeof module !== "undefined";
  const D = inNode ? require("./data.js") : DATA;
  const R = inNode ? require("./rules.js") : RULES;
  const NAMES = inNode ? require("./text.js").RECORD_NAMES : RECORD_NAMES;

  const begin = (seed) => ({ version: D.version, seed, day: 1, clock: 0, moves: [], news: [], stray: 0, before: 0, vows: [], readAt: null, reads: [], cur: null });
  const tenth = (x) => Math.round(x * 10) / 10;

  // 배울 것마다: 어느 편지가 그것인가, 무엇이 틀림인가, 어느 도움이 가르친 것인가
  const plain = (l) => !l.turn && !D.joined[l.to];
  const LEARN = {
    mount: { is: (l) => plain(l) && l.to === "mount", wrong: (v) => v === "place", helped: "place" },
    wood: { is: (l) => plain(l) && l.to === "wood", wrong: (v) => v === "place", helped: "place" },
    town: { is: (l) => plain(l) && l.to === "town", wrong: (v) => v === "place", helped: "place" },
    wet: { is: (l) => l.mark === "wet", wrong: (v) => v === "wet", helped: "mark" },
    break: { is: (l) => l.mark === "break", wrong: (v) => v === "break", helped: "mark" },
    loose: { is: (l) => l.mark === "loose", wrong: (v) => v === "loose", helped: "mark" },
    turn: { is: (l) => l.turn, wrong: (v) => v === "place", helped: "turn" },
    joined: { is: (l) => !l.turn && !!D.joined[l.to], wrong: (v) => v === "place", helped: "joined" },
  };

  // 첫판 표의 줄. balance.py의 '첫판'에 그대로 붙는다
  function rows(s) {
    const g = R.replay(s);
    if (!g) return [];
    const steps = g.history.filter((h) => !h.letter.reply).map((h, i) => ({ ...h, at: s.moves[i][2], end: s.moves[i][2] + s.moves[i][3], help: String(s.moves[i][5] || "") }));
    // 그 종류의 도움이 몇 단계까지 나왔나. 옛 기록의 숫자는 다루는 표시의 것
    const stageOf = (x, kind) => (/^\d+$/.test(x.help) ? (kind === "mark" ? +x.help : 0) : x.help.startsWith(kind) ? +x.help.slice(kind.length) : 0);
    const onDesk = !R.dayDone(g) && !g.reading && s.cur ? g.pile[0] : null;
    const out = [];
    const add = (name, met, got, wrong, hint, later) =>
      out.push(`| A | ${NAMES[name]} | ${Math.round(met)} | ${got == null ? "" : Math.round(got)} | ${wrong} | ${hint} | ${later} |`);

    const first = steps[0];
    if (first) add("drop", first.at, first.end, s.before, stageOf(first, "first"), "");
    else if (onDesk) add("drop", s.cur.at, null, s.before, 0, "");
    for (const [name, { is, wrong, helped }] of Object.entries(LEARN)) {
      if (name === "wet") {
        const book = s.news.find((n) => n.what === "book");
        if (book) add("book", book.at, book.own == null ? null : book.at + book.own, 0, 0, "");
      }
      if (name === "turn" && s.vows.length) {
        const [vow] = s.vows;
        add("vow", vow.at, vow.t == null ? null : vow.at + vow.t, 0, 0, "");
      }
      const mine = steps.filter((x) => is(x.letter)).map((x) => ({ ...x, hint: stageOf(x, helped) }));
      if (!mine.length) {
        if (onDesk && is(onDesk)) add(name, s.cur.at, null, 0, 0, "");
        continue;
      }
      const k = mine.findIndex((x) => x.verdict === "ok");
      const until = k < 0 ? mine : mine.slice(0, k);
      const seen = new Set((k < 0 ? mine : mine.slice(0, k + 1)).map((x) => x.letter));
      const after = [...new Set(mine.map((x) => x.letter))].filter((l) => !seen.has(l)); // 해낸 뒤에 처음 놓인 편지
      const alone = after.filter((l) => mine.filter((x) => x.letter === l).every((x) => x.verdict === "ok" && !x.hint));
      add(name, mine[0].at, k < 0 ? null : mine[k].end, until.filter((x) => wrong(x.verdict)).length,
        Math.max(0, ...mine.slice(0, k < 0 ? undefined : k + 1).map((x) => x.hint)), after.length ? `${alone.length}/${after.length}` : "");
    }
    if (g.reading && s.readAt !== null) {
      const [, at, t] = s.reads.at(-1) || [];
      const wrong = Object.values(g.reading.wrong).reduce((a, b) => a + b, 0);
      add("read", s.readAt, R.readDone(g) ? at + t : null, wrong, 0, `${g.reading.first}/${D.letterOnWall.length}`);
    }
    return out;
  }

  // 되짚기: JSON 한 줄. 이것만으로 같은 판이 다시 풀린다
  const toLine = (s) => JSON.stringify({ ...s, clock: tenth(s.clock) });
  function fromLine(line) {
    try {
      const s = JSON.parse(line);
      return R.replay(s) ? { ...begin(s.seed), ...s } : null;
    } catch {
      return null;
    }
  }
  const copyText = (s) => rows(s).join("\n") + "\n\n" + toLine(s) + "\n";

  return { begin, tenth, rows, toLine, fromLine, copyText };
})();
if (typeof module !== "undefined") module.exports = RECORD;
