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

  let s = null; // 판의 기록
  let g = null; // 규칙이 다시 푼 판
  let tool = null; // 지금 입힌 것
  let screen = "start";
  let busy = null; // 결과가 나오는 동안 { finish }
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
    oil: "M18 12H64L82 30V88H18Z M64 12V30H82 M50 42Q64 60 50 68Q36 60 50 42Z",
    pad: "M28 74Q10 72 14 54Q16 42 30 42Q34 22 54 26Q70 28 72 44Q90 46 88 62Q86 74 72 74Z",
    book: "M22 12H80V88H22Z M36 12V88 M48 34H68 M48 50H68",
    none: "M10 24H90V78H10Z M10 24L50 56L90 24", // 도구를 안 입힌 편지
  };
  const svg = (inner, cls = "", w = 6) =>
    `<svg class="${cls}" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const pic = (name, cls, w) => svg(`<path d="${PIC[name]}"/>`, cls, w);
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
  function wall(extra = "") {
    const half = D.letterOnWall.length / 2;
    const one = (w) => glyph(w, `${w in g.lit ? "lit" : ""} w-${w}`);
    return `<div class="wall ${extra}" data-what="wall">${glyph(g.reply.to, "from")}<div class="lines"><div>${D.letterOnWall.slice(0, half).map(one).join("")}</div><div>${D.letterOnWall.slice(half).map(one).join("")}</div></div></div>`;
  }

  // ---- 화면
  function show(name, html) {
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
    show("start", `${wall("big")}
      <div class="story">${T.start.map((t, i) => `<p style="animation-delay:${i * D.time.line}ms">${t}</p>`).join("")}</div>
      <div class="foot">${mine ? `${againButton()}<button class="next" data-do="go">${T.resume}</button>` : `<button class="next" data-do="go">${T.begin}</button>`}</div>`);
  }
  let waiting = null;
  const newSeed = () => 1 + Math.floor(Math.random() * 999999);
  const againButton = () => `<div class="again"><p class="note" hidden>${T.againNote}</p><button data-do="again">${T.again}</button></div>`;

  function go() {
    s = waiting;
    since = document.hidden ? null : performance.now();
    if (!s.moves.length && !s.cur) return dayCard();
    if (R.dayDone(g)) return evening();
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
  function dayCard() {
    show("card", `<h1>${T.days[g.day - 1]}</h1>`);
    hold(D.time.card, () => dayScreen(true));
  }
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
  const named = (day) => g.day - day <= 1;
  const cloth = `<span class="cloth"></span>`;

  function dayScreen(opening) {
    const fresh = opening ? newThings(g.day) : { rows: 9, tools: [], book: false };
    const chute = (p, i) => `<button class="chute" data-chute="${p}" data-what="chute:${p}">
      <span class="face">${pic(p, "pic")}${p === "sea" ? `<span class="plate">${glyph("sea")}</span>` : ""}</span>
      <span class="slot"><span class="flap"></span></span>${i >= fresh.rows * 2 ? cloth : ""}</button>`;
    show("day", `
      <div class="top">${wall()}<div class="pile" data-what="pile"><p>${T.left} <b id="left"></b></p><div id="stack"></div></div></div>
      <div class="chutes">${R.chutes(g).map(chute).join("")}<button class="page" data-do="book" data-what="page" hidden></button></div>
      <div class="desk"><div id="letter" data-what="letter"></div></div>
      <div class="bar">${R.tools(g).map((t) => `<button class="thing" data-tool="${t}" data-what="tool:${t}" aria-pressed="false">${pic(t)}${named(firstDayOf(t)) ? `<span>${T.tools[t]}</span>` : ""}${fresh.tools.includes(t) ? cloth : ""}</button>`).join("")}
        ${g.day >= 2 ? `<button class="thing book" data-do="book" data-what="book">${pic("book")}${named(2) ? `<span>${T.book}</span>` : ""}${fresh.book ? cloth : ""}</button>` : ""}</div>`);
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
    save();
    move($("#letter"), [{ transform: "translateY(16px)", opacity: 0 }, { transform: "none", opacity: 1 }], 100);
  }

  const HARM = { wet: "wet", break: "break", stuck: "stuck" };
  function drawLetter(l = g.pile[0]) {
    const harm = l.tried.map((t) => HARM[t.verdict]).filter(Boolean).pop();
    const box = $("#letter");
    box.className = `letter ${tool ? "in-" + tool : ""} ${harm ? "harm-" + harm : ""}`;
    // 같은 구멍의 같은 결과는 한 번만 찍힌다
    const stamps = new Map(l.tried.map((t) => [t.place, t.verdict !== "place"]));
    box.innerHTML = `<div class="paper">
      ${l.from ? glyph(l.from, "from") : ""}${glyph(l.to, "to", D.stroke.big)}
      ${l.mark ? glyph(l.mark, "mark") : ""}
      <div class="stamps">${[...stamps].map(([p, right]) => stamp(p, right)).join("")}</div>
      ${harm === "wet" ? `<span class="blot a"></span><span class="blot b"></span><span class="blot c"></span>` : ""}</div>
      ${tool ? `<div class="wrap"></div>` : ""}`;
    for (const b of app.querySelectorAll("[data-tool]")) b.setAttribute("aria-pressed", b.dataset.tool === tool);
  }
  function drawPile(n = g.pile.length) {
    $("#left").textContent = n;
    const thick = n ? 1 + D.pileSteps.filter((x) => n >= x).length : 0;
    $("#stack").innerHTML = "<i></i>".repeat(thick);
  }

  const move = (el, frames, ms, more = {}) => el.animate(frames, { duration: calm.matches ? 1 : ms, easing: "ease-out", fill: "both", ...more });

  // ---- 넣기
  function drop(place) {
    if (busy || !g.pile.length) return;
    closeBook();
    const at = s.cur.at, spent = RECORD.tenth(clock() - at);
    s.moves.push([place, tool, at, spent, s.cur.book, 0]);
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
        at_(into, () => lightUp(r.lit));
        if (r.dayDone) wait = into + lit;
      }
    } else {
      drawPile(g.pile.length - 1);
      const only = g.pile.length === 1;
      at_(into * 1.5, () => {
        tool = null;
        drawLetter(r.letter);
        drawPile();
        move($("#left"), [{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], 300);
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
      for (const w of r.lit) $(`.wall .w-${w}`)?.classList.add("lit");
      if (r.dayDone) evening();
      else putLetter();
    });
  }
  function lightUp(words) {
    $(".top .wall")?.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.35)", offset: 0.3 }, { filter: "brightness(1)" }], D.time.lit);
    for (const w of words) glow($(`.wall .w-${w}`));
  }
  function glow(el) {
    if (!el) return;
    el.classList.add("lit");
    move(el, [{ transform: "scale(1)" }, { transform: "scale(1.6)", offset: 0.3 }, { transform: "scale(1)" }], D.time.lit);
  }

  // ---- 공책
  function openBook() {
    const pages = R.notebook(g);
    const page = $(".page");
    if (!page) return;
    const line = (p) => (p ? `${glyph(p.word)}<span class="tries">${p.tries.map((t) => stamp(t.what || "none", t.right)).join("")}</span>` : "");
    page.innerHTML = Array.from({ length: Math.max(D.bookRows, pages.length) }, (_, i) => `<span class="line">${line(pages[i])}</span>`).join("");
    page.hidden = false;
    if (s.cur) s.cur.book = 1;
  }
  const closeBook = () => { const p = $(".page"); if (p) p.hidden = true; };

  // ---- 저녁
  function evening() {
    const last = g.day >= D.lastDay;
    const today = Object.keys(g.lit).filter((w) => g.lit[w] === g.day);
    save();
    show("evening", `${wall("big")}
      <div class="sums"><p>${say(T.sent, g.today.sent)}</p><p>${say(T.returned, g.today.returns)}</p></div>
      ${last ? "" : `<div class="hidden-thing d${g.day}"><i></i></div>`}
      <div class="foot">${last ? `${againButton()}<button class="next" data-do="copy">${T.copy}</button>` : `<button class="next" data-do="next">${T.next}</button>`}</div>`);
    for (const w of today) $(`.wall .w-${w}`).classList.remove("lit");
    today.forEach((w, i) => setTimeout(() => screen === "evening" && glow($(`.wall .w-${w}`)), 300 + i * D.time.litNext));
  }

  // ---- 기록 복사
  async function copy() {
    const text = RECORD.copyText(s), button = $("[data-do=copy]");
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
    if (["none", "wall", "pile"].includes(what)) s.stray++;
    if (!s.moves.length && what !== "letter" && !what.startsWith("chute:")) s.before++;
  }

  let drag = null, skipClick = false;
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
      tool = tool === open ? null : open;
      return drawLetter();
    }
    if (b.matches(".day .wall")) return b.classList.toggle("near"); // 벽의 편지는 커지기만 한다
    const act = {
      go, copy, next: () => { R.nextDay(g); dayCard(); },
      book: () => ($(".page").hidden ? openBook() : closeBook()),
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
    dayScreen(true);
  }

  startScreen();
})();
