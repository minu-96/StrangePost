// 그리기와 누르기. 규칙은 RULES의 함수만 부른다. 그림은 모두 임시다(색과 분위기는 재미 관문 뒤에)
"use strict";
(() => {
  const D = DATA, R = RULES, T = TEXT;
  const app = document.getElementById("app");
  const $ = (q) => app.querySelector(q);
  const query = new URLSearchParams(location.search);
  const DEV = query.has("dev");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const say = (text, n) => text.replace("{n}", n);

  // ---- 저장. 막혀 있거나 깨져 있으면 새 판으로 연다
  const KEY = "strangepost.save";
  function load() {
    try {
      return RECORD.fromLine(localStorage.getItem(KEY));
    } catch {
      return null;
    }
  }
  function save() {
    if (!s) return;
    tick();
    try {
      localStorage.setItem(KEY, RECORD.toLine(s));
    } catch { /* 저장이 막힌 브라우저에서도 한 판은 할 수 있다 */ }
  }

  // ---- 판이 바뀌어도 남는 것: 모은 우표와 끝낸 판. 힘이 되는 것은 없다
  const ALBUM = "strangepost.album";
  const album = (() => {
    try {
      const a = JSON.parse(localStorage.getItem(ALBUM));
      if (Array.isArray(a.stamps) && Array.isArray(a.done)) return a;
    } catch { /* 처음 하는 사람으로 본다 */ }
    return { stamps: [], done: [] };
  })();
  function keep(change) {
    change();
    try {
      localStorage.setItem(ALBUM, JSON.stringify(album));
    } catch { /* 저장이 막힌 브라우저 */ }
  }
  const beenHere = () => album.done.some((seed) => seed !== (s || waiting)?.seed); // 앞의 판을 끝낸 적이 있다

  let s = null; // 판의 기록
  let g = null; // 규칙이 다시 푼 판
  let waiting = null; // 시작 화면에서 아직 시작하지 않은 판
  let tool = null; // 지금 입힌 것
  let screen = "start";
  let busy = null; // 결과가 나오는 동안 { finish }
  let drag = null; // 끌고 있는 편지
  let since = null; // 화면이 보이기 시작한 때

  // ---- 시간: 화면이 보이는 동안만
  function tick() {
    const now = performance.now();
    if (since !== null && s) s.clock += (now - since) / 1000;
    since = document.hidden ? null : now;
  }
  const clock = () => (tick(), RECORD.tenth(s.clock));

  // ---- 그림
  const PIC = {
    mount: "M4 80L34 24L58 68 M50 80L72 42L96 80 M4 80H96",
    sea: "M5 30Q16 14 27.5 30T50 30T72.5 30T95 30 M5 54Q16 38 27.5 54T50 54T72.5 54T95 54 M5 78Q16 62 27.5 78T50 78T72.5 78T95 78",
    wood: "M20 34L34 68H6Z M20 68V84 M50 16L64 68H36Z M50 68V84 M80 34L94 68H66Z M80 68V84",
    town: "M8 82V52L28 32L48 52V82Z M54 82V42L74 22L94 42V82Z M24 82V66H32V82 M70 82V64H78V82",
    // 포갠 구멍은 위와 아래를 나눠 그린다(도움에서 따로 빛난다)
    isle: "M26 50L42 12L54 34 M48 50L62 22L78 50 M22 50H82|M5 68Q16 54 27.5 68T50 68T72.5 68T95 68 M5 88Q16 74 27.5 88T50 88T72.5 88T95 88",
    cabin: "M50 4L74 40H26Z M50 40V50|M22 94V66L50 48L78 66V94Z M43 94V78H57V94",
    string: "M50 50Q22 20 20 40Q20 58 50 50Q78 20 80 40Q80 58 50 50 M50 50L34 86 M50 50L66 86",
    streak: "M8 54L24 72L46 30 M46 58L58 72L88 28",
    closed: "M22 12H80V88H22Z M36 12V88 M22 50H80 M50 12V88",
    crack: "M10 20H90V80H10Z M58 20L44 40L60 52L42 80",
    scatter: "M8 44L44 26L56 58L20 74Z M54 20L88 26L80 60L62 56 M46 88L82 74",
    back: "M34 20L12 40L34 60 M12 40H60Q88 40 88 62Q88 84 60 84H36",
    across: "M8 50H78 M58 28L80 50L58 72 M92 16V84 M8 16V34 M8 66V84",
    flap: "M4 6L50 50L96 6",
    arrow: "M10 50H86 M62 26L88 50L62 74",
    oil: "M14 12H66L86 32V88H14Z M66 12V32H86 M50 34C55 46 65 53 65 63A15 15 0 0 1 35 63C35 53 45 46 50 34Z",
    drop: "M50 6C60 30 80 44 80 64A30 30 0 0 1 20 64C20 44 40 30 50 6Z",
    pad: "M28 74Q10 72 14 54Q16 42 30 42Q34 22 54 26Q70 28 72 44Q90 46 88 62Q86 74 72 74Z",
    book: "M22 12H80V88H22Z M36 12V88 M48 34H68 M48 50H68",
    none: "M10 24H90V78H10Z M10 24L50 56L90 24", // 도구를 안 입힌 편지
  };
  const svg = (inner, cls = "", w = 6) =>
    `<svg class="${cls}" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const pic = (name, cls, w) => svg(PIC[name].split("|").map((d) => `<path d="${d}"/>`).join(""), cls, w);
  // 이 마을 글자. 포갠 글자는 두 글자를 위아래로
  function glyph(word, cls = "", w = D.stroke.small) {
    const parts = R.partsOf(word);
    const path = (x) => `<path d="${D.shapes[g.shape[x]]}"/>`;
    const { scale, top, bottom } = D.joinedAt;
    const inner = parts.length === 1 ? path(word) : [top, bottom].map((at, i) => `<g transform="translate(${at}) scale(${scale})">${path(parts[i])}</g>`).join("");
    return `<span class="glyph ${cls}"${DEV ? ` data-word="${word}"` : ""}>${svg(inner, "", w)}</span>`;
  }
  const stamp = (what, right, cls = "") => `<span class="stamp ${cls} ${right ? "right" : "wrong"}">${pic(what, "", 8)}</span>`;

  // 벽의 편지: 왼쪽 위에 보낸 곳, 글자 8개 두 줄
  function wall() {
    const half = D.letterOnWall.length / 2;
    const one = (w) => glyph(w, `${w in g.lit ? "lit" : ""} w-${w}`);
    return `<div class="wall" data-what="wall"><i class="pin"></i>${glyph(g.reply.to, `from ${g.reading && R.readDone(g) ? "lit" : ""}`)}<div class="lines"><div>${D.letterOnWall.slice(0, half).map(one).join("")}</div><div>${D.letterOnWall.slice(half).map(one).join("")}</div></div></div>`;
  }

  // 시작 화면과 저녁의 큰 편지: 켜진 글자의 자리에는 그 마디의 말이 함께 나온다
  function readWall() {
    const said = (w) => T.letter[w === "turn" ? g.turnMeans : w];
    // 이레째에는 말이 다시 가려지고, 스스로 읽은 데까지만 나온다. 자리는 비워 두어 글자가 밀리지 않는다
    const shown = (w, i) => (g.reading ? i < g.reading.at : w in g.lit);
    const one = (w, i) => `<span class="part ${g.reading?.at === i ? "now" : ""}">${glyph(w, `${shown(w, i) ? "lit" : ""} w-${w}`)}${shown(w, i) || g.reading ? `<span class="said s-${w} ${shown(w, i) ? "" : "unread"}">${said(w)}</span>` : ""}</span>`;
    return `<div class="wall big" data-what="wall">${glyph(g.reply.to, `from ${g.reading && R.readDone(g) ? "lit" : ""}`)}<div class="parts">${D.letterOnWall.map(one).join("")}</div></div>`;
  }

  // 지킨 약속마다 우표 한 장. 벽의 편지 옆에 붙는다
  const VOW_PIC = { returns: "none", closed: "closed", streak: "streak" };
  const postage = (kind, cls = "") => `<span class="postage ${cls}">${pic(VOW_PIC[kind], "", 7)}</span>`;
  const kept = () => vowsNow().filter((v) => (v.day < g.day || R.dayDone(g)) && R.vowKept(g, v));
  const vowsNow = () => (s || waiting).vows;
  const stampsWon = () => `<div class="won">${kept().map((v) => postage(v.kind, `v-${v.day}`)).join("")}</div>`;

  // ---- 화면
  function show(name, html) {
    stopHelp();
    screen = name;
    app.className = name;
    app.innerHTML = html;
    if (DEV) devBar();
  }

  function startScreen() {
    const old = load();
    const seed = Number(query.get("seed")) || null;
    const mine = old && (!seed || old.seed === seed) ? old : null;
    s = null;
    g = mine ? R.replay(mine) : R.newGame(seed || newSeed());
    waiting = mine || RECORD.begin(g.seed);
    const all = album.stamps.slice(-D.albumShown).map((x) => postage(x.kind)).join("");
    show("start", `<div class="hangs">${readWall()}<div class="won">${all}</div></div>
      <div class="story">${T.start.map((t, i) => `<p style="animation-delay:${beenHere() ? 0 : i * D.time.line}ms">${t}</p>`).join("")}</div>
      <div class="foot">${mine ? `<div class="more">${againButton()}<button data-do="copy">${T.copy}</button></div><button class="next" data-do="go">${T.resume}</button>` : `<button class="next" data-do="go">${T.begin}</button>`}</div>`);
  }
  const newSeed = () => 1 + Math.floor(Math.random() * 999999);
  const againButton = () => `<div class="again"><p class="note" hidden>${T.againNote}</p><button data-do="again">${T.again}</button></div>`;

  function go() {
    s = waiting;
    since = document.hidden ? null : performance.now();
    if (!s.moves.length && !s.cur) return dayCard();
    if (g.reading) return R.dayDone(g) ? ending() : g.today.returns ? dayScreen(false) : readScreen();
    if (R.dayDone(g)) return evening();
    const untouched = !g.today.sent && !g.today.returns && !s.cur; // 아침에 껐다
    if (untouched) return morning();
    dayScreen(false);
  }
  function restart() {
    const seed = Number(query.get("seed")) || newSeed();
    s = RECORD.begin(seed);
    g = R.newGame(seed);
    since = document.hidden ? null : performance.now();
    save();
    dayCard();
  }

  // 날이 바뀔 때 1초
  // 큰 편지(시작 화면, 저녁)가 벽으로 날아가 걸린다. 걸린 자리는 낮 화면의 벽과 같다
  function dayCard() {
    flyWall(() => show("card", `<div class="top">${wall()}${stampsWon()}</div><h1>${T.days[g.day - 1]}</h1>`));
    hold(D.time.card, morning);
  }
  // 화면을 바꾸면서 벽의 편지를 앞의 자리에서 새 자리로 옮긴다
  function flyWall(change) {
    const old = $(".wall")?.getBoundingClientRect();
    change();
    if (!old) return;
    const now = $(".wall").getBoundingClientRect();
    move($(".wall"), [{ transform: `translate(${old.x - now.x}px, ${old.y - now.y}px) scale(${old.width / now.width})` }, { transform: "none" }], D.time.hang, { easing: "cubic-bezier(.4, 0, .2, 1)" });
  }

  // 약속이 있는 날의 아침이면 먼저 고른다
  function morning() {
    if (g.reading) return readScreen();
    const choices = R.vowChoices(g.day, s.vows);
    if (!choices.length || s.vows.some((v) => v.day === g.day && v.t !== null)) return dayScreen(true);
    s.day = g.day;
    if (!s.vows.some((v) => v.day === g.day)) s.vows.push({ day: g.day, kind: null, untied: false, at: clock(), t: null });
    save();
    show("vow", `<div class="top">${wall()}${stampsWon()}</div>
      <div class="cards"><h2>${T.vow}</h2>${choices.map((v) => `<button data-do="vow" data-kind="${v.kind}">${postage(v.kind)}<span>${say(T.vows[v.kind], v.n)}</span></button>`).join("")}</div>
      <div class="foot"><button class="next" data-do="vow">${T.noVow}</button></div>`);
  }
  function pickVow(kind) {
    const vow = s.vows.find((v) => v.day === g.day);
    vow.kind = kind || null;
    vow.t = RECORD.tenth(clock() - vow.at);
    dayScreen(true);
  }
  // ---- 이레째: 편지를 읽고 답장을 부친다
  const MEANING = { wet: "drop", break: "crack", loose: "scatter" };
  const meaningPic = (m) => pic(MEANING[m] || m, "", 7);
  const envelope = () => `<button class="envelope" data-do="reply"><span class="paper">${pic("flap", "flapline", 2)}<span class="tag">${glyph(g.reply.mark, "mark")}</span></span></button>`;
  function readScreen() {
    s.day = g.day;
    if (s.readAt === null) s.readAt = clock();
    save();
    const done = R.readDone(g);
    flyWall(() => show("read", `<div class="letterbox">${readWall()}<button class="page" data-do="shut" hidden></button></div>
      <div class="story">${(done ? [T.sender] : T.last).map((t, i) => `<p style="animation-delay:${i * D.time.line}ms">${t}</p>`).join("")}</div>
      ${done ? envelope() : `<div class="tray">${D.meanings.map((m) => `<button data-do="mean" data-mean="${m}">${meaningPic(m)}</button>`).join("")}</div>`}`));
  }
  function pickMeaning(m, button) {
    closeBook();
    const last = s.reads.at(-1), at = last ? RECORD.tenth(last[1] + last[2]) : s.readAt;
    s.reads.push([m, at, RECORD.tenth(clock() - at)]);
    const r = R.read(g, m);
    save();
    if (!r.ok) {
      move(button, [0, -8, 8, -5, 0].map((x) => ({ transform: `translateX(${x}px)` })), 250);
      if (r.help) openBook(0, r.word);
      return;
    }
    // 말이 떠오르는 동안 다른 것은 움직이지 않는다
    const said = $(`.s-${r.word}`);
    $(`.wall .w-${r.word}`).classList.add("lit");
    $(".part.now").classList.remove("now");
    said.classList.remove("unread");
    move(said, [{ opacity: 0 }, { opacity: 1 }], D.time.read);
    hold(D.time.read, () => {
      said.getAnimations().forEach((a) => a.finish());
      if (r.done) readScreen();
      else app.querySelectorAll(".part")[g.reading.at].classList.add("now");
    });
  }
  function ending() {
    s.cur = null;
    if (!album.done.includes(s.seed)) keep(() => album.done.push(s.seed));
    save();
    show("end", `<h1>${T.replied}</h1>
      <div class="alphabet"><h2>${T.alphabet}</h2><div>${D.letterOnWall.map((w) => `<span>${glyph(w, "lit")}${meaningPic(w === "turn" ? g.turnMeans : w)}</span>`).join("")}</div>${stampsWon()}</div>
      <div class="foot">${againButton()}<button class="next" data-do="copy">${T.copy}</button></div>`);
  }

  const tied = () => s.vows.some((v) => v.day === g.day && v.kind === "closed" && !v.untied);
  // 기다렸다가 넘어간다. 누르면 바로 넘어간다
  function hold(ms, then) {
    const mine = { finish: () => { if (busy === mine) { busy = null; clearTimeout(timer); then(); } } };
    const timer = setTimeout(mine.finish, ms);
    busy = mine;
  }

  // 그날 처음 나온 것
  function newThings(day) {
    const now = D.days[day - 1], before = D.days[day - 2];
    return {
      rows: before ? before.rows : now.rows, // 이 줄부터 새 구멍
      tools: now.tools.filter((t) => before && !before.tools.includes(t)),
      book: day === 2,
    };
  }
  const firstDayOf = (t) => 1 + D.days.findIndex((d) => d.tools.includes(t));
  // 나온 날과 다음 날에만 이름을 붙인다
  const named = (day) => g.day - day <= 1 && !beenHere();
  const cloth = `<span class="cloth"></span>`;

  function dayScreen(opening) {
    const fresh = opening && !g.reading ? newThings(g.day) : { rows: 9, tools: [], book: false };
    const chute = (p, i) => `<button class="chute" data-chute="${p}" data-what="chute:${p}">
      <span class="face">${pic(p, "pic")}${p === "sea" ? `<span class="plate">${glyph("sea")}</span>` : ""}</span>
      <span class="slot"><span class="flap"></span></span>${i >= fresh.rows * 2 ? cloth : ""}</button>`;
    show("day", `
      <div class="top">${wall()}${stampsWon()}${g.reading ? "" : `<div class="pile" data-what="pile"><p>${T.left} <b id="left"></b></p><div id="stack"></div></div>`}</div>
      <div class="chutes">${R.chutes(g).map(chute).join("")}<button class="page" data-do="page" data-what="page" hidden></button></div>
      <div class="desk"><div id="letter" data-what="letter"></div>${CAT}</div>
      <div class="bar">${R.tools(g).map((t) => `<button class="thing" data-tool="${t}" data-what="tool:${t}" aria-pressed="false">${pic(t)}${named(firstDayOf(t)) ? `<span>${T.tools[t]}</span>` : ""}${fresh.tools.includes(t) ? cloth : ""}</button>`).join("")}
        ${tied() ? `<p class="tienote" hidden>${T.tied}</p>` : ""}${g.day >= 2 ? `<button class="thing book ${tied() ? "tied" : ""}" data-do="book" data-what="book">${pic("book")}${named(2) ? `<span>${T.book}</span>` : ""}${fresh.book ? cloth : ""}</button>` : ""}</div>`);
    if (opening) {
      s.day = g.day;
      const what = g.day === 1 ? ["start"] : [fresh.rows < D.days[g.day - 1].rows && "chutes", fresh.book && "book", fresh.tools.length && "tools"];
      for (const w of what) if (w) s.news.push({ what: w, at: clock(), first: null, after: null, own: null });
    }
    putLetter(!opening);
  }

  // 맨 위의 편지를 책상에 놓는다
  function putLetter(keep = false) {
    tool = null;
    if (!keep || !s.cur) s.cur = { at: clock(), book: 0 };
    drawLetter();
    drawPile();
    showHelp();
    save();
    move($("#letter"), [{ transform: "translateY(16px)", opacity: 0 }, { transform: "none", opacity: 1 }], 100);
  }

  const CRACKS = `<svg class="cracks" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M74 21L62 30L64 38 M62 30L52 27 M83 34L76 44L80 54 M76 44L68 46" vector-effect="non-scaling-stroke"/></svg>`;
  // 가로세로로 묶고 위에서 매듭. 가운데 글자는 비켜 간다
  // 옆자리 책상의 고양이(임시 그림). 평소에는 존다
  const CAT = `<div class="cat" data-what="cat"><svg class="doze" viewBox="0 0 100 100" aria-hidden="true"><path class="fur" d="M6 84Q2 56 34 54Q42 46 62 48Q96 52 96 80Q96 90 84 90H18Q8 90 6 84Z M12 62L12 44L24 55Z M30 54L38 42L42 56Z"/><path class="line" d="M15 71Q19 75 23 71 M31 71Q35 75 39 71 M94 82Q78 94 50 86"/></svg>
    <svg class="sit" viewBox="0 0 100 100" aria-hidden="true"><path class="fur" d="M38 92Q32 60 50 48Q78 50 84 78Q86 92 76 92Z M80 88Q98 84 92 62Q88 58 86 64Q88 76 76 80Z"/><path class="paw" d="M46 66L12 44"/><g class="head"><path class="fur" d="M24 36Q24 18 44 18Q64 18 64 36Q64 54 44 54Q24 54 24 36Z M27 27L26 6L41 19Z M48 19L61 6L62 27Z"/><path class="line" d="M35 33V39 M51 33V39 M41 44H47"/></g></svg></div>`;
  const HAND = `<svg class="hand" viewBox="0 0 100 100" aria-hidden="true"><path d="M40 92L22 62Q18 52 28 54L36 62V18Q36 8 44 8Q52 8 52 18V44Q72 44 80 54Q84 70 74 92Z"/></svg>`;
  const STRING = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path d="M0 22H100 M80 0V100 M80 22Q66 2 62 12Q62 22 80 22Q94 2 98 12Q98 22 80 22 M80 22L70 36 M80 22L90 36" vector-effect="non-scaling-stroke"/></svg>`;
  const HARM = { wet: "wet", break: "break", loose: "loose", stuck: "stuck" };
  function drawLetter(l = g.pile[0]) {
    const harm = l.tried.map((t) => HARM[t.verdict]).filter(Boolean).pop();
    const box = $("#letter");
    box.className = `letter ${tool ? "in-" + tool : ""} ${harm ? "harm-" + harm : ""}`;
    // 같은 구멍의 같은 결과는 한 번만 찍힌다
    const stamps = new Map(l.tried.map((t) => [t.place, t.verdict !== "place"]));
    box.innerHTML = `${harm === "loose" ? `<i class="sheet a"></i><i class="sheet b"></i><i class="sheet c"></i>` : ""}<div class="paper">
      ${l.from ? `<span class="postmark">${glyph(l.from, "from")}</span>` : ""}${l.reply ? pic("flap", "flapline", 2) : glyph(l.to, "to", D.stroke.big)}
      ${l.mark ? `<span class="tag">${glyph(l.mark, "mark")}</span>` : ""}
      ${l.turn ? `<span class="tag turn">${glyph("turn", "mark")}</span>` : ""}
      <div class="stamps ${stamps.size > 4 ? "many" : ""}">${[...stamps].map(([p, right]) => stamp(p, right)).join("")}</div>
      ${harm === "wet" ? `<span class="soak"></span>${["a", "b", "c", "d", "e"].map((c) => `<span class="drop ${c}">${pic("drop", "", 5)}</span>`).join("")}` : ""}
      ${harm === "break" ? CRACKS : ""}</div>
      ${harm === "break" ? `<i class="shard a"></i><i class="shard b"></i><i class="shard c"></i>` : ""}
      ${tool ? `<div class="wrap">${tool === "string" ? STRING : ""}</div>` : ""}`;
    for (const b of app.querySelectorAll("[data-tool]")) b.setAttribute("aria-pressed", b.dataset.tool === tool);
  }
  function drawPile(n = g.pile.length) {
    if (g.reading) return; // 답장은 더미가 없다
    $("#left").textContent = n;
    $("#left").classList.toggle("few", n <= D.fewLeft);
    const thick = n > 1 ? 1 + D.pileSteps.filter((x) => n >= x).length : 0; // 마지막 한 통은 책상에 혼자
    $("#stack").innerHTML = "<i></i>".repeat(thick);
  }

  const move = (el, frames, ms, more = {}) => el.animate(frames, { duration: calm.matches ? 1 : ms, easing: "ease-out", fill: "both", ...more });

  // ---- 넣기
  function drop(place) {
    if (busy || !g.pile.length) return;
    closeBook();
    $(".tienote")?.setAttribute("hidden", "");
    const at = s.cur.at, spent = RECORD.tenth(clock() - at);
    s.moves.push([place, tool, at, spent, s.cur.book, s.cur.help || 0]);
    stopHelp();
    const r = R.send(g, place, tool);
    s.cur = null;
    save();

    const box = $("#letter"), hole = $(`[data-chute="${place}"]`);
    const to = hole.querySelector(".slot").getBoundingClientRect();
    const held = box.style.transform || "none";
    box.style.transform = "";
    const base = box.getBoundingClientRect();
    const inside = `translate(${to.x + to.width / 2 - base.x - base.width / 2}px, ${to.y + to.height / 2 - base.y - base.height / 2}px) scale(.3, .06)`;
    const { into, result, stay, lit } = D.time;
    move(box, [{ transform: held }, { transform: inside, opacity: 1, offset: 0.9 }, { transform: inside, opacity: 0 }], into);
    move(hole.querySelector(".flap"), [{ transform: "scaleY(0)" }, { transform: "scaleY(1)", offset: 0.25 }, { transform: "scaleY(1)", offset: 0.8 }, { transform: "scaleY(0)" }], into * 4);

    const later = [];
    const at_ = (ms, f) => later.push(setTimeout(f, ms));
    let wait = result;
    if (r.verdict === "ok") {
      drawPile();
      at_(into, () => {
        hole.insertAdjacentHTML("beforeend", stamp(place, true, "tock"));
      });
      if (r.lit.length) {
        at_(into, () => lightUp(r.lit, hole));
        wait = into + lit;
      }
    } else {
      drawPile(g.pile.length - 1);
      const only = g.pile.length === 1;
      at_(into * 1.5, () => {
        tool = null;
        drawLetter(r.letter);
        drawPile();
        if ($("#left")) move($("#left"), [{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], 300);
        move(box, [{ transform: inside, opacity: 1 }, { transform: "none", opacity: 1 }], result - into * 1.5);
      });
      if (!only) {
        const stack = $("#stack").getBoundingClientRect();
        at_(result + stay - 120, () => move(box, [{ transform: "none", opacity: 1 }, { transform: `translate(${stack.x - base.x - base.width / 3}px, ${stack.y - base.y - base.height / 2}px) scale(.2)`, opacity: 0 }], 120));
      }
      wait = result + stay;
    }
    hold(wait, () => {
      later.forEach(clearTimeout);
      hole.querySelector(".tock")?.remove();
      box.getAnimations().forEach((a) => a.cancel());
      app.querySelectorAll(".ghost").forEach((e) => e.remove());
      const hung = $(".wall");
      hung.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      hung.classList.remove("front");
      for (const w of r.lit) $(`.wall .w-${w}`)?.classList.add("lit");
      if (r.dayDone && g.reading) ending();
      else if (r.dayDone) evening();
      else putLetter();
    });
  }
  // 넣은 구멍에서 그 글자가 벽의 같은 글자로 날아가고, 그동안 벽의 편지가 커진다
  function lightUp(words, hole) {
    const hung = $(".top .wall"), big = 1.5;
    const { lit, fly } = D.time;
    hung.classList.remove("near");
    hung.classList.add("front");
    const at = hung.getBoundingClientRect(), from = hole.getBoundingClientRect(), room = app.getBoundingClientRect();
    move(hung, [{ transform: "scale(1)" }, { transform: `scale(${big})`, offset: 0.2 }, { transform: `scale(${big})`, offset: 0.85 }, { transform: "scale(1)" }], lit);
    hung.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.25)", offset: 0.4 }, { filter: "brightness(1)" }], lit);
    words.forEach((w, i) => {
      const goal = $(`.wall .w-${w}`), r = goal.getBoundingClientRect();
      const x = at.x + (r.x - at.x) * big - room.x, y = at.y + (r.y - at.y) * big - room.y, size = r.width * big;
      app.insertAdjacentHTML("beforeend", `<span class="ghost" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px">${glyph(w, "", D.stroke.small)}</span>`);
      const ghost = app.lastElementChild;
      const start = `translate(${from.x + from.width / 2 - room.x - x - size / 2 + i * 40}px, ${from.y + from.height / 2 - room.y - y - size / 2}px) scale(1.6)`;
      move(ghost, [{ transform: start }, { transform: "none" }], fly, { easing: "ease-in-out" }).finished.then(() => {
        if (!ghost.isConnected) return;
        ghost.remove();
        goal.classList.add("lit");
        move(goal, [{ transform: "scale(1.5)" }, { transform: "scale(1)" }], 250);
      }, () => {});
    });
  }

  // ---- 막혔을 때의 도움. 언제 무엇이 나올지는 규칙이 정하고(R.helpFor), 여기서는 몸짓만
  let helping = [];
  // 몸짓은 가끔 되풀이한다. 움직임을 줄이면 안내색으로 짚기만 한다
  function repeat(f) {
    if (calm.matches) return;
    f();
    helping.push(setInterval(f, D.time.nudge));
  }
  function stopHelp() {
    helping.forEach(clearInterval);
    helping = [];
    settle();
    app.querySelectorAll(".helpnote, .hand, .across-line").forEach((e) => e.remove());
    app.querySelectorAll(".guide").forEach((e) => e.classList.remove("guide"));
    const cat = $(".cat");
    if (cat) cat.className = "cat";
    if (watching) clearInterval(watching);
    watching = null;
  }
  let watching = null; // 첫 편지를 기다리는 시계
  // 들썩이던 것을 눌렀다
  function settle() {
    for (const e of app.querySelectorAll(".nudge")) {
      e.classList.remove("nudge");
      e.getAnimations().forEach((x) => x.cancel());
    }
  }
  function nudge(thing) {
    if (!thing) return;
    thing.classList.add("nudge");
    repeat(() => thing.classList.contains("nudge") && thing.animate([0, -10, 0, -6, 0].map((y, i) => ({ transform: `translateY(${y}px) rotate(${[0, -5, 5, -3, 0][i]}deg)` })), { duration: 600, delay: 300 }));
  }
  const pulse = (el, delay = 0) => el.animate([{ color: "" }, { color: "var(--guide)", offset: 0.3 }, { color: "var(--guide)", offset: 0.6 }, { color: "" }], { duration: 900, delay });
  function note(text) {
    if (!$(".helpnote")) app.insertAdjacentHTML("beforeend", `<p class="helpnote">${text}</p>`);
  }

  function showHelp() {
    const l = g.pile[0], cat = $(".cat");
    if (!g.moves.length) return waitFirst();
    const { kind, stage } = R.helpFor(g, l);
    const quiet = kind === "place" && tied(); // 스스로 덮은 공책은 권하지 않는다
    s.cur.help = stage && !quiet ? kind + stage : 0;
    if (!s.cur.help) return;
    if (kind === "place") nudge($(".thing.book"));
    if (kind === "mark") {
      nudge($(`[data-tool="${D.toolFor[l.mark]}"]`));
      if (stage >= 2) cat.classList.add("up", "look");
    }
    if (kind === "turn") {
      cat.classList.add("up", "point");
      if (stage >= 2) turnClue(l);
      if (stage >= 3) note(T.help[g.turnMeans]);
    }
    if (kind === "joined") joinedClue(stage);
  }
  // 첫 편지를 안 넣고 있으면: 편지가 기울고, 손이 끌어 보이고, 글 한 줄
  function waitFirst() {
    watching = setInterval(() => {
      if (!s?.cur || g.moves.length || drag) return;
      const spent = clock() - s.cur.at, stage = D.helpAt.first.filter((x) => spent >= x).length;
      const was = s.cur.help ? +String(s.cur.help).slice(5) : 0;
      if (stage <= was) return;
      s.cur.help = "first" + stage;
      const box = $("#letter");
      if (stage >= 1) repeat(() => !drag && !$(".hand") && box.animate([{ transform: "none" }, { transform: "translateY(-18px) rotate(-3deg)", offset: 0.4 }, { transform: "none" }], 900));
      if (stage === 2) {
        app.insertAdjacentHTML("beforeend", HAND);
        const hand = $(".hand"), from = box.getBoundingClientRect(), to = $(".chutes").getBoundingClientRect(), room = app.getBoundingClientRect();
        const spot = (x, y) => `translate(${x - room.x - 20}px, ${y - room.y}px)`;
        const start = spot(from.x + from.width / 2, from.y + from.height / 2);
        hand.animate([{ transform: start, opacity: 0 }, { transform: start, opacity: 1, offset: 0.2 }, { transform: spot(to.x + to.width / 2, to.y + 70), opacity: 1, offset: 0.8 }, { transform: spot(to.x + to.width / 2, to.y + 70), opacity: 0 }], { duration: 2200, fill: "both" }).finished.then(() => hand.remove(), () => {});
      }
      if (stage === 3) note(T.help.first);
    }, 250);
  }
  // 돌려보냄이면 보낸 곳이 두 번 빛나고, 건너보냄이면 받는 곳의 구멍에서 맞은편으로 선이 지나간다
  function turnClue(l) {
    if (g.turnMeans === "back") {
      const from = $("#letter .postmark");
      from.classList.add("guide");
      return repeat(() => { for (const at of [0, 700]) from.animate([{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 500, delay: at }); });
    }
    const at = (p) => $(`[data-chute="${p}"]`).getBoundingClientRect(), room = app.getBoundingClientRect();
    const a = at(l.to), b = at(R.opposite(l.to)), y = a.y + a.height * 0.45 - room.y;
    const x1 = a.x + a.width / 2 - room.x, x2 = b.x + b.width / 2 - room.x;
    app.insertAdjacentHTML("beforeend", `<span class="across-line ${x2 < x1 ? "left" : ""}" style="left:${Math.min(x1, x2)}px;top:${y}px;width:${Math.abs(x2 - x1)}px"></span>`);
    const line = $(".across-line");
    line.style.transformOrigin = x2 < x1 ? "100% 50%" : "0 50%";
    repeat(() => line.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)", offset: 0.5 }, { transform: "scaleX(1)" }], { duration: 1500, easing: "ease-in-out" }));
  }
  // 두 글자가 위아래로 벌어졌다 다시 붙고, 다음에는 구멍 그림의 두 부분도 함께 빛난다
  function joinedClue(stage) {
    const parts = [...app.querySelectorAll("#letter .to g")];
    const holes = stage >= 2 ? [...app.querySelectorAll(".chute .pic")].map((p) => [...p.children]).filter((p) => p.length === 2) : [];
    $("#letter .to").classList.add("guide");
    if (stage >= 2) for (const c of app.querySelectorAll(".chute")) if (D.joined[c.dataset.chute]) c.classList.add("guide");
    repeat(() => parts.forEach((p, i) => {
      p.animate([{ translate: "0 0" }, { translate: `0 ${i ? 14 : -14}px`, offset: 0.4 }, { translate: `0 ${i ? 14 : -14}px`, offset: 0.6 }, { translate: "0 0" }], { duration: 1400, easing: "ease-in-out" });
      if (stage >= 2) for (const e of [p, ...holes.map((h) => h[i])]) pulse(e, i * 700);
    }));
  }
  function glow(el) {
    if (!el) return;
    el.classList.add("lit");
    move(el, [{ transform: "scale(1)" }, { transform: "scale(1.6)", offset: 0.3 }, { transform: "scale(1)" }], D.time.lit);
  }

  // ---- 공책
  // 한 장에 여섯 줄. 돌리는 표시는 맞힌 편지마다 한 줄: 보낸 곳(소인)과 받는 곳, 간 곳
  let leaf = 0, leaves = 1;
  // word를 주면 그 글자가 적힌 장을 펴고 그 줄을 짚는다
  function openBook(to = 0, word = null) {
    const page = $(".page");
    if (!page) return;
    const lines = R.notebook(g).flatMap((p) =>
      p.word === "turn"
        ? p.turned.map((x, i) => ({ word: p.word, html: `${i ? `<span class="glyph"></span>` : glyph("turn")}<span class="tries went"><span class="postmark">${glyph(x.from)}</span>${glyph(x.to, "to")}${pic("arrow", "arrow", 8)}${stamp(x.went, true)}</span>` }))
        : [{ word: p.word, html: `${glyph(p.word)}<span class="tries">${p.tries.map((t) => stamp(t.what || "none", t.right)).join("")}</span>` }]);
    leaves = Math.max(1, Math.ceil(lines.length / D.bookRows));
    leaf = word ? Math.max(0, Math.floor(lines.findIndex((l) => l.word === word) / D.bookRows)) : to;
    const here = lines.slice(leaf * D.bookRows, (leaf + 1) * D.bookRows);
    page.innerHTML = Array.from({ length: D.bookRows }, (_, i) => `<span class="line ${word && here[i]?.word === word ? "here" : ""}">${here[i]?.html || ""}</span>`).join("")
      + (leaves > 1 ? `<span class="dots">${Array.from({ length: leaves }, (_, i) => `<i class="${i === leaf ? "on" : ""}"></i>`).join("")}</span>${leaf + 1 < leaves ? `<span class="corner"></span>` : ""}` : "");
    page.hidden = false;
    if (s.cur) s.cur.book = 1;
  }
  const closeBook = () => { const p = $(".page"); if (p) p.hidden = true; };

  // ---- 저녁
  function evening() {
    const today = Object.keys(g.lit).filter((w) => g.lit[w] === g.day);
    const won = kept().find((v) => v.day === g.day);
    if (won && !album.stamps.some((x) => x.seed === s.seed && x.day === won.day)) keep(() => album.stamps.push({ seed: s.seed, day: won.day, kind: won.kind }));
    save();
    show("evening", `<div class="hangs">${readWall()}${stampsWon()}</div>
      <div class="sums">${won ? `<p class="keptline">${postage(won.kind)}${T.kept}</p>` : ""}<p>${say(T.sent, g.today.sent)}</p><p>${say(T.returned, g.today.returns)}</p></div>
      ${g.day < D.days.length ? `<div class="hidden-thing d${g.day}"><i></i></div>` : ""}
      <div class="foot"><button class="next" data-do="next">${T.next}</button></div>`);
    // 오늘 켜진 것은 글자가 켜진 다음 말이 떠오른다. 말의 자리는 처음부터 비워 두어 밀리지 않는다
    for (const w of today) {
      $(`.wall .w-${w}`).classList.remove("lit");
      move($(`.s-${w}`), [{ opacity: 0 }, { opacity: 1 }], 600, { delay: 600 + today.indexOf(w) * D.time.litNext });
    }
    today.forEach((w, i) => setTimeout(() => screen === "evening" && glow($(`.wall .w-${w}`)), 300 + i * D.time.litNext));
  }

  // ---- 기록 복사
  async function copy() {
    const text = RECORD.copyText(s || waiting), button = $("[data-do=copy]");
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.readOnly = true;
      area.className = "record";
      document.body.append(area);
      area.select();
      done = document.execCommand("copy");
      if (done) area.remove(); // 끝내 막혀 있으면 글 상자로 보여 준다
      else area.addEventListener("blur", () => area.remove());
    }
    if (done && button) {
      button.textContent = T.copied;
      setTimeout(() => (button.textContent = T.copy), 1500);
    }
  }

  // ---- 누르기
  // 새것이 나온 뒤 처음 누른 것과 걸린 시간, 엉뚱한 곳을 누른 수
  function noteTouch(target) {
    if (!s || screen !== "day") return;
    const what = target.closest("[data-what]")?.dataset.what || "none";
    const now = clock();
    const kind = what.startsWith("tool:") ? "tools" : what;
    const isNewChute = what.startsWith("chute:") && D.rows.findIndex((r) => r.includes(what.slice(6))) >= (D.days[g.day - 2]?.rows ?? 0);
    for (const n of s.news) {
      if (n.first === null) Object.assign(n, { first: what, after: RECORD.tenth(now - n.at) });
      const own = n.what === "start" ? kind === "letter" || what.startsWith("chute:") : n.what === "chutes" ? isNewChute : n.what === kind;
      if (own && n.own === null) n.own = RECORD.tenth(now - n.at);
    }
    if (["none", "wall", "pile", "cat"].includes(what)) s.stray++;
    if (!s.moves.length && what !== "letter" && !what.startsWith("chute:")) s.before++;
  }

  let skipClick = false;
  const chuteAt = (e) => document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.matches?.("[data-chute]"));
  app.addEventListener("pointerdown", (e) => {
    skipClick = false;
    if (e.target.closest(".dev")) return;
    if (busy) { // 결과를 다 봤으면 눌러서 바로 넘긴다. 그 누름으로 다음 편지를 넣지는 않는다
      skipClick = true;
      return busy.finish();
    }
    noteTouch(e.target);
    const box = e.target.closest("#letter");
    if (!box || screen !== "day") return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, box, on: false };
    box.setPointerCapture(e.pointerId);
    box.getAnimations().forEach((a) => a.cancel());
    box.classList.add("held");
  });
  app.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > D.drag) {
      if (!drag.on) closeBook();
      drag.on = true;
    }
    drag.box.style.transform = `translate(${dx}px, ${dy}px)`;
    const over = drag.on && chuteAt(e);
    for (const c of app.querySelectorAll("[data-chute]")) c.classList.toggle("over", c === over);
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { box, on } = drag;
    drag = null;
    box.classList.remove("held");
    app.querySelector(".over")?.classList.remove("over");
    const hole = on && e.type === "pointerup" ? chuteAt(e) : null;
    if (hole) return drop(hole.dataset.chute);
    const from = box.style.transform;
    box.style.transform = "";
    if (from) move(box, [{ transform: from }, { transform: "none" }], 150);
  };
  app.addEventListener("pointerup", release);
  app.addEventListener("pointercancel", release);

  app.addEventListener("click", (e) => {
    if (skipClick) return void (skipClick = false);
    if (busy) return;
    const b = e.target.closest("[data-do],[data-tool],[data-chute],.wall");
    if (!b || e.target.closest(".dev")) return;
    const open = b.dataset.chute || b.dataset.tool;
    if (b.dataset.chute) return drop(open);
    if (b.dataset.tool) {
      if ($(".nudge[data-tool]")) settle();
      tool = tool === open ? null : open;
      return drawLetter();
    }
    if (b.matches(".day .wall")) return b.classList.toggle("near"); // 벽의 편지는 커지기만 한다
    const act = {
      go, copy, next: () => { R.nextDay(g); dayCard(); },
      vow: () => pickVow(b.dataset.kind),
      mean: () => pickMeaning(b.dataset.mean, b),
      reply: () => flyWall(() => dayScreen(false)),
      shut: closeBook,
      book: () => {
        if (tied()) { // 한 번 누르면 알려 주고, 한 번 더 누르면 풀린다
          const note = $(".tienote");
          if (note.hidden) return void (note.hidden = false);
          s.vows.find((v) => v.day === g.day).untied = true;
          note.remove();
          b.classList.remove("tied");
          save();
        }
        if ($(".nudge.book")) settle();
        if ($(".page").hidden) openBook();
        else closeBook();
      },
      page: () => (leaf + 1 < leaves ? openBook(leaf + 1) : closeBook()),
      again: () => {
        const note = $(".again .note");
        if (note.hidden) note.hidden = false;
        else restart();
      },
    }[b.dataset.do];
    act?.();
  });

  addEventListener("visibilitychange", () => (document.hidden ? save() : tick()));
  addEventListener("pagehide", save);

  // ---- 주소 끝에 ?dev: 날 건너뛰기, 뜻 보이기, 씨앗, 되짚기 JSON 넣기
  function devBar() {
    const box = document.createElement("form");
    box.className = "dev";
    box.innerHTML = `${Array.from({ length: D.lastDay }, (_, i) => `<button type="button" data-day="${i + 1}">${i + 1}</button>`).join("")}<button type="button" data-see>see</button><input name="seed" size="6" placeholder="seed" value="${g.seed}"><input name="json" size="6" placeholder="JSON"><button>ok</button>`;
    box.onclick = (e) => {
      const day = Number(e.target.dataset.day);
      if ("see" in e.target.dataset) document.body.classList.toggle("see");
      if (day) jump(Number(box.seed.value) || newSeed(), day);
    };
    box.onsubmit = (e) => {
      e.preventDefault();
      const back = RECORD.fromLine(box.json.value.trim().split("\n").pop());
      if (!back) return jump(Number(box.seed.value) || newSeed(), 1);
      busy = null;
      g = R.replay(back);
      waiting = back;
      go();
    };
    document.querySelector(".dev")?.remove();
    app.style.paddingTop = "36px";
    app.prepend(box);
  }
  // 앞날을 모두 한 번에 맞힌 것으로 하고 그날로 간다
  function jump(seed, day) {
    busy = null;
    s = RECORD.begin(seed);
    g = R.newGame(seed);
    while (g.day < day) {
      while (!R.dayDone(g)) {
        const l = g.pile[0], move = [R.goal(g, l), R.toolNeeded(l)];
        s.moves.push([...move, 0, 0, 0, 0]);
        R.send(g, ...move);
      }
      R.nextDay(g);
    }
    s.day = day;
    since = performance.now();
    morning();
  }

  startScreen();
})();
