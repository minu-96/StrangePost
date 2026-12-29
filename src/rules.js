// 낯선 우체국의 규칙과 되짚기. 화면을 모른다. 브라우저에서는 RULES, Node에서는 module.exports
"use strict";
const RULES = (() => {
  const D = typeof module !== "undefined" ? require("./data.js") : DATA;

  // ---- 무작위: 판의 씨앗에서만 나온다. 쓰는 곳마다 줄기를 나눠 서로 밀리지 않게 한다
  function stream(seed, name) {
    let h = 2166136261;
    for (const c of `${seed}/${name}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    let x = h >>> 0 || 1;
    const next = () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
    for (let i = 0; i < 8; i++) next();
    return next;
  }
  const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
  function mixed(rnd, list) {
    const rest = [...list], out = [];
    while (rest.length) out.push(rest.splice(Math.floor(rnd() * rest.length), 1)[0]);
    return out;
  }

  // ---- 곳
  const partsOf = (place) => D.joined[place] || [place];
  const opposite = (place) => {
    const row = D.rows.find((r) => r.includes(place));
    return row[1 - row.indexOf(place)];
  };

  // ---- 판 만들기
  function newGame(seed) {
    const shapes = mixed(stream(seed, "shape"), D.shapes.map((_, i) => i));
    const g = {
      version: D.version,
      seed,
      shape: Object.fromEntries(D.words.map((w, i) => [w, shapes[i]])),
      turnMeans: pick(stream(seed, "turn"), D.turns),
      reply: { to: pick(stream(seed, "reply"), Object.keys(D.joined)), mark: pick(stream(seed, "reply mark"), Object.keys(D.toolFor)) },
      letters: D.days.map((day, i) => makeDay(day, stream(seed, "day " + i))),
      run: Object.fromEntries(D.words.map((w) => [w, 0])),
      lit: Object.fromEntries(D.litAtStart.map((w) => [w, 0])), // 글자 → 켜진 날. 0은 처음부터
      moves: [],
      history: [],
    };
    openDay(g, 1);
    return g;
  }

  function makeDay(day, rnd) {
    const [first, second] = day.fresh ? mixed(rnd, day.fresh) : [];
    let bunch = [], before = null;
    const anywhere = () => {
      if (!bunch.length) bunch = mixed(rnd, D.places);
      const other = bunch.find((p) => p !== before) || bunch[0]; // 앞과 같은 곳이면 묶음의 다른 것을 먼저
      bunch = bunch.filter((p) => p !== other);
      return other;
    };
    return day.letters.map((plan) => {
      const to = { any: anywhere, first: () => first, second: () => second }[plan.to]?.() ?? plan.to;
      before = to;
      const turn = !!plan.turn;
      const barred = [to, ...partsOf(to), ...(turn ? [opposite(to)] : [])]; // 두 뜻이 같은 곳을 가리키지 않게
      return { to, from: day.from ? pick(rnd, D.places.filter((p) => !barred.includes(p))) : null, mark: plan.mark || null, turn };
    });
  }

  function openDay(g, day) {
    g.day = day;
    g.pile = g.letters[day - 1].map((letter) => ({ ...letter, returns: 0, tried: [] }));
    g.today = { sent: 0, returns: 0, first: 0, streak: 0, best: 0 };
  }
  const setup = (g) => D.days[Math.min(g.day, D.days.length) - 1]; // 이레째의 구멍과 도구는 여섯째 날과 같다
  const chutes = (g) => D.rows.slice(0, setup(g).rows).flat();
  const tools = (g) => setup(g).tools;
  const dayDone = (g) => g.pile.length === 0;
  function nextDay(g) {
    if (!dayDone(g) || g.day >= D.lastDay) throw new Error("no next day");
    if (g.day < D.days.length) return openDay(g, g.day + 1);
    // 이레째: 벽의 편지를 읽은 다음 답장 한 통. 봉투에는 다루는 표시만 있고, 갈 곳은 벽의 편지에 적힌 보낸 곳이다
    g.day = D.lastDay;
    g.reading = { at: 0, wrong: {}, first: 0 };
    g.pile = [{ to: g.reply.to, from: null, mark: g.reply.mark, turn: false, reply: true, returns: 0, tried: [] }];
    g.today = { sent: 0, returns: 0, first: 0, streak: 0, best: 0 };
  }

  // ---- 이레째의 읽기: 글자 8개를 차례로. 맞으면 다음 글자로 간다
  const readDone = (g) => !!g.reading && g.reading.at >= D.letterOnWall.length;
  function read(g, meaning) {
    if (!g.reading || readDone(g)) throw new Error("nothing to read");
    if (!D.meanings.includes(meaning)) throw new Error("no meaning " + meaning);
    const word = D.letterOnWall[g.reading.at];
    (g.reads ||= []).push(meaning);
    const ok = meaning === (word === "turn" ? g.turnMeans : word);
    if (ok) {
      if (!g.reading.wrong[word]) g.reading.first++;
      g.reading.at++;
    } else g.reading.wrong[word] = (g.reading.wrong[word] || 0) + 1;
    return { ok, word, help: !ok && g.reading.wrong[word] >= D.readHelpAt, done: readDone(g) };
  }

  // ---- 판정
  const goal = (g, l) => (!l.turn ? l.to : g.turnMeans === "back" ? l.from : opposite(l.to));
  const toolNeeded = (l) => (l.mark ? D.toolFor[l.mark] : null);
  // 가야 할 곳을 알려면 읽어야 했던 글자. 돌려보냄이면 보낸 곳, 아니면 받는 곳
  const placeWords = (g, l) => partsOf(l.turn && g.turnMeans === "back" ? l.from : l.to);
  // ok 맞음, place 곳이 틀림, wet·break·loose 망가짐, stuck 끼임
  function judge(g, l, place, tool) {
    if (place !== goal(g, l)) return "place";
    if (tool === toolNeeded(l)) return "ok";
    return l.mark || "stuck";
  }

  // 넣기: 곳 → 도구 → 자국 → 셈. 다음 편지는 g.pile[0]
  function send(g, place, tool = null) {
    if (dayDone(g)) throw new Error("pile is empty");
    if (g.reading && !readDone(g)) throw new Error("read the letter first");
    if (!chutes(g).includes(place)) throw new Error("no chute " + place);
    if (tool !== null && !tools(g).includes(tool)) throw new Error("no tool " + tool);
    const l = g.pile.shift();
    const verdict = judge(g, l, place, tool);
    const reading = l.reply ? [] : placeWords(g, l).concat(l.turn ? ["turn"] : []); // 답장에는 읽을 글자가 없다
    const lit = [];
    g.moves.push([place, tool]);
    g.history.push({ day: g.day, letter: l, place, tool, verdict, again: l.returns > 0 });
    if (verdict === "ok") {
      g.today.sent++;
      if (l.returns === 0) { // 되돌아온 적이 있으면 셈에 넣지 않는다
        g.today.first++;
        g.today.streak++;
        g.today.best = Math.max(g.today.best, g.today.streak);
        for (const w of l.reply ? [] : reading.concat(l.mark || [])) {
          g.run[w]++;
          if (g.run[w] >= D.lit && !(w in g.lit)) {
            g.lit[w] = g.day;
            lit.push(w);
          }
        }
      }
    } else {
      l.returns++;
      l.tried.push({ place, tool, verdict });
      g.today.returns++;
      g.today.streak = 0;
      if (verdict === "place") for (const w of reading) g.run[w] = 0;
      else if (verdict !== "stuck" && !l.reply) g.run[l.mark] = 0;
      g.pile.push(l);
    }
    return { verdict, letter: l, lit, dayDone: dayDone(g) };
  }

  // ---- 막혔을 때의 도움. 맨 위의 편지에 나올 것 하나와 단계. 한 번 해낸 것에는 다시 나오지 않는다
  // turn 돌리는 표시, joined 포갠 글자, mark 다루는 표시, place 곳 글자. 곳을 먼저 본다
  function helpFor(g, l) {
    const none = { kind: null, stage: 0 };
    if (!l || l.reply) return none;
    const stage = (kind, n) => D.helpAt[kind].filter((x) => n >= x).length;
    const help = (kind, n) => (stage(kind, n) ? { kind, stage: stage(kind, n) } : null);
    // 그런 편지를 아직 못 해냈으면 틀린 수, 해냈으면 0
    const missed = (is, wrong) => {
      const mine = g.history.filter((h) => is(h.letter));
      return mine.some((h) => h.verdict === "ok") ? 0 : mine.filter((h) => h.verdict === wrong).length;
    };
    const isJoined = (x) => !x.turn && !!D.joined[x.to];
    if (isJoined(l)) return help("joined", missed(isJoined, "place")) || none;
    if (g.day > D.helpLastDay) return none;
    if (l.turn) {
      const h = help("turn", missed((x) => x.turn, "place"));
      if (h) return h;
    } else {
      // 곳 글자를 이어서 틀린 수. 이 편지의 곳을 이미 아는 때(온전한 도장)는 빼고
      let row = 0;
      for (const h of g.history) if (!h.letter.turn && !D.joined[h.letter.to]) row = h.verdict === "place" ? row + 1 : 0;
      const h = g.day >= 2 && !l.tried.some((t) => t.verdict !== "place") && help("place", row);
      if (h) return h;
    }
    return (l.mark && help("mark", missed((x) => x.mark === l.mark, l.mark))) || none;
  }

  // ---- 공책: 본 글자마다 넣어 본 곳과 결과. 뜻은 적지 않는다. 되짚기에서 저절로 나온다
  function notebook(g) {
    const pages = {}, turned = [];
    const note = (word, what, right) => {
      const page = (pages[word] ||= []);
      const same = page.find((x) => x.what === what);
      if (!same) page.push({ what, right });
    };
    for (const h of g.history.filter((x) => !x.letter.reply)) {
      if (!h.letter.turn) note(h.letter.to, h.place, h.verdict !== "place");
      if (h.letter.mark && h.verdict !== "place") note(h.letter.mark, h.tool, h.verdict === "ok");
      // 돌리는 표시는 맞힌 편지의 받는 곳, 보낸 곳, 간 곳
      if (h.letter.turn && h.verdict === "ok" && turned.length < D.bookTurns) {
        pages.turn ||= [];
        turned.push({ to: h.letter.to, from: h.letter.from, went: h.place });
      }
    }
    // 처음 넣어 본 차례대로. 정해진 차례로 늘어놓으면 차례가 뜻을 알려 준다
    return Object.entries(pages).map(([word, tries]) => (word === "turn" ? { word, turned } : { word, tries }));
  }

  // ---- 약속: 4, 5, 6일 아침에 셋 중 하나나 그냥 시작. 어제 고른 것은 쉰다
  // vows: [{ day, kind(null이면 그냥 시작), untied(공책의 끈을 풂) }]
  const vowNumber = (kind, day) => D.vows[kind][day - D.vowFrom];
  function vowChoices(day, vows) {
    const yesterday = vows.find((v) => v.day === day - 1)?.kind;
    return Object.keys(D.vows).filter((k) => vowNumber(k, day) !== undefined && k !== yesterday).map((kind) => ({ kind, n: vowNumber(kind, day) }));
  }
  function vowKept(g, vow) {
    if (!vow.kind || vow.untied) return false;
    let returns = 0, streak = 0, best = 0;
    for (const h of g.history.filter((x) => x.day === vow.day)) {
      if (h.verdict !== "ok") returns++, (streak = 0);
      else if (!h.again) best = Math.max(best, ++streak);
    }
    const n = vowNumber(vow.kind, vow.day);
    return vow.kind === "streak" ? best >= n : returns <= n;
  }

  // ---- 되짚기: 씨앗과 넣은 것만으로 같은 판의 같은 자리까지 다시 푼다
  // reads: 이레째에 고른 뜻. moves의 이레째 것은 답장이다
  const toRecord = (g) => ({ version: g.version, seed: g.seed, day: g.day, moves: g.moves.map((m) => [...m]), reads: [...(g.reads || [])] });
  function replay(record) {
    if (!record || record.version !== D.version || !Number.isInteger(record.seed) || !Array.isArray(record.moves)) return null;
    try {
      const g = newGame(record.seed);
      const open = () => {
        nextDay(g);
        if (g.reading) for (const r of record.reads || []) read(g, Array.isArray(r) ? r[0] : r);
      };
      for (const [place, tool] of record.moves) {
        if (dayDone(g)) open();
        send(g, place, tool ?? null);
      }
      if (record.day === g.day + 1 && dayDone(g)) open();
      return record.day === g.day ? g : null;
    } catch {
      return null;
    }
  }

  return { newGame, openDay, nextDay, dayDone, chutes, tools, goal, toolNeeded, judge, send, read, readDone, helpFor, vowChoices, vowKept, notebook, toRecord, replay, partsOf, opposite, stream, pick };
})();
if (typeof module !== "undefined") module.exports = RULES;
