// 크롬을 켜 마우스로 실제로 눌러 가고, 기준 화면을 찍는다. 꾸러미 없음. 앞(1~3일)과 뒤(late, 4~6일), 끝(last, 이레째), 도움(help, 11칸), 두 번째 판(again)을 따로 돌린다.
//   node tools/shoot.js DEV-003 [너비=390] [높이=844] [late | last | help | again]   → docs/look/S1_DEV-003_after.png …
"use strict";
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { pathToFileURL } = require("node:url");
const D = require("../src/data.js"), R = require("../src/rules.js"), RECORD = require("../src/record.js");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [name = "DEV-000", W = 390, H = 844, part = "early"] = process.argv.slice(2);
const SEED = 7;
let LATE_SEED = 21;
// 뜻 둘을 모두 눌러 본다: 뒤는 너비 1280에서만, 끝은 너비 390에서만 '건너보냄'인 판
const wantTurn = (part === "late" && +W === 1280) || (part === "last" && +W === 390) ? "across" : "back";
while (require("../src/rules.js").newGame(LATE_SEED).turnMeans !== wantTurn) LATE_SEED++;
const root = path.join(__dirname, ".."), look = path.join(root, "docs/look");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (what, ok, more = "") => {
  checks.push(`${ok ? "통과" : "실패"}  ${what} ${more}`);
  if (!ok) process.exitCode = 1;
};

async function main() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "strangepost-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${home}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    const base = await new Promise((ok, no) => {
      let t = "";
      chrome.stderr.on("data", (d) => {
        t += d;
        const m = t.match(/ws:\/\/([^/]+)/);
        if (m) ok("http://" + m[1]);
      });
      chrome.on("exit", () => no(new Error("크롬이 켜지지 않음")));
    });
    const page = (await (await fetch(base + "/json")).json()).find((x) => x.type === "page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const waiting = new Map(), errors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) return waiting.get(d.id)(d);
      if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description);
      if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push(d.params.entry.text);
    };
    const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
    const js = async (x) => {
      const r = (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
      return r.result.value;
    };
    for (const d of ["Page", "Runtime", "Log"]) await send(d + ".enable");
    await send("Emulation.setDeviceMetricsOverride", { width: +W, height: +H, deviceScaleFactor: +W === 390 ? 2 : 1, mobile: +W < 768 });
    const url = pathToFileURL(path.join(root, "index.html")).href;
    const open = async (tail = `?seed=${SEED}`) => {
      await js("window.old = true");
      await send("Page.navigate", { url: url + tail });
      for (let i = 0; i < 200; i++) {
        if (await js(`!window.old && document.readyState === "complete" && !!document.querySelector("#app > *")`).catch(() => false)) return;
        await wait(25);
      }
      throw new Error("화면이 열리지 않음");
    };
    const main = +W === 390 && +H === 844;
    const shot = async (n) => {
      if (!main && !["S0", "S1", "S2", "S3", "S4", "S6", "E5", "S5", "S5r", "S5e", "R7", "Z7"].includes(n)) return; // 다른 크기는 기준 화면만 남긴다
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.mkdirSync(look, { recursive: true });
      fs.writeFileSync(path.join(look, `${n}_${name}${main ? "" : `_${W}x${H}`}_after.png`), Buffer.from(r.result.data, "base64"));
      if (!main || !/^S[1-5]$/.test(n)) return;
      // DEV-007: 글을 모두 지운 같은 그림
      await js(`document.head.insertAdjacentHTML("beforeend", '<style id="mute">*{-webkit-text-fill-color:transparent!important}</style>')`);
      const muted = await send("Page.captureScreenshot", { format: "png" });
      await js(`document.getElementById("mute").remove()`);
      fs.writeFileSync(path.join(look, `${n}x_${name}_after.png`), Buffer.from(muted.result.data, "base64"));
    };
    const has = (sel) => js(`!!document.querySelector(${JSON.stringify(sel)})`);
    const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.innerText.trim() || ""`);
    const until = async (sel, ms = 4000) => {
      const t0 = Date.now();
      while (!(await has(sel))) {
        if (Date.now() - t0 > ms) throw new Error("나오지 않음: " + sel);
        await wait(20);
      }
      return Date.now() - t0;
    };
    // 화면에 보이는 그 자리. 가려져 있으면 오류
    const spot = async (sel) => {
      const p = await js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return null;const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return b.contains(document.elementFromPoint(x,y))?{x,y}:null})()`);
      if (!p) throw new Error("누를 수 없음: " + sel);
      return p;
    };
    const mouse = (type, p) => send("Input.dispatchMouseEvent", { type, ...p, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    const tap = async (sel) => {
      const p = await spot(sel);
      await mouse("mousePressed", p);
      await mouse("mouseReleased", p);
    };
    const dragTo = async (sel) => {
      const a = await spot("#letter"), b = await spot(sel);
      await mouse("mousePressed", a);
      for (let i = 1; i <= 6; i++) await mouse("mouseMoved", { x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6 });
      await mouse("mouseReleased", b);
    };
    const saved = () => js(`localStorage.getItem("strangepost.save")`);
    const state = async () => R.replay(JSON.parse(await saved()));
    // 편지가 놓이고 결과가 다 끝날 때까지
    const ready = async () => {
      for (let i = 0; i < 200; i++) {
        if (await js(`!!document.querySelector(".evening, .end") || !!JSON.parse(localStorage.getItem("strangepost.save")).cur`)) return wait(120); // 놓이는 움직임 0.1초
        await wait(20);
      }
      throw new Error("다음 편지가 놓이지 않음");
    };
    const put = async (place, tool = null, by = "tap") => {
      if (tool) await tap(`[data-tool=${tool}]`);
      await (by === "drag" ? dragTo : tap)(`[data-chute=${place}]`);
    };

    // 잠깐 지나가는 모습을 찍을 때만 그 시간을 늘린다. 걸리는 시간은 timed로 화면 안에서 따로 잰다
    const REAL = { ...D.time };
    const slow = (t = REAL) => js(`void Object.assign(DATA.time, ${JSON.stringify(t)})`);
    const timed = (press, seen) => js(`(async()=>{const t=performance.now();document.querySelector(${JSON.stringify(press)}).click();while(!document.querySelector(${JSON.stringify(seen)})){if(performance.now()-t>5000)return 9999;await new Promise(requestAnimationFrame)}return Math.round(performance.now()-t)})()`);

    // 이어 하기를 견줄 것: 글, 편지, 켜진 글자, 더미
    const same = `[document.querySelector("#app").innerText, document.querySelector("#letter").innerHTML, document.querySelectorAll("#stack i").length, ...[...document.querySelectorAll(".wall .lit")].map((e) => [...e.classList].find((c) => c.startsWith("w-")))].join("|")`;

    // ---- 재기: 넘침, 누를 것의 크기와 사이, 가장 작은 글
    const over = [], sizes = { button: 1e9, font: 1e9, gap: 1e9, glyph: 1e9, day: 1e9 };
    const measure = async (what) => {
      const m = await js(`(()=>{document.querySelectorAll(".thing").forEach(e=>e.getAnimations().forEach(a=>a.cancel()));const out=[],box=document.querySelector("#app").getBoundingClientRect();
        const vis=[...document.querySelectorAll("#app *")].filter(e=>e.getClientRects().length&&!e.closest(".cloth,svg,.wrap,.drop,.shard,.ghost,.flap"));
        for(const e of vis){const r=e.getBoundingClientRect();if(r.right>box.right+1||r.left<box.left-1||r.bottom>innerHeight+1||r.top<-1)out.push(e.className||e.tagName)}
        for(const e of vis.filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth&&e.matches("button,p,.thing span,.story")))out.push("cut "+e.className);
        const b=[...document.querySelectorAll("button")].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
        let gap=1e9;for(const p of b)for(const q of b)if(p!==q&&!document.querySelector(".page:not([hidden])")){const dx=Math.max(q.left-p.right,p.left-q.right),dy=Math.max(q.top-p.bottom,p.top-q.bottom);gap=Math.min(gap,Math.max(dx,dy))}
        const fonts=vis.filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())).map(e=>parseFloat(getComputedStyle(e).fontSize));
        const gl=[...document.querySelectorAll(".glyph")].filter(e=>e.getClientRects().length).map(e=>parseFloat(getComputedStyle(e).width));
        return{out,button:Math.min(...b.map(r=>Math.min(r.width,r.height))),gap,font:Math.min(...fonts),glyph:Math.min(...gl),scroll:document.documentElement.scrollHeight-innerHeight}})()`);
      if (m.out.length || m.scroll > 0) over.push(`${what}: ${[...new Set(m.out)].join(",")} ${m.scroll}`);
      if (await has(".day")) m.day = m.button;
      for (const k of Object.keys(sizes)) if (m[k]) sizes[k] = Math.min(sizes[k], m[k]);
    };

    // ---- 기록을 보는 두 가지
    let record = "";
    const counted = (names) => {
      const sheet = path.join(home, "첫판.md");
      fs.writeFileSync(sheet, `# 첫판 기록: 확인\n\n종류: 첫판\n막힘: 60초\n틀림: 4번\n\n## 기록\n\n| 사람 | 배울 것 | 처음 만남 | 처음 해냄 | 틀린 수 | 도움 | 다시 혼자 |\n|---|---|---|---|---|---|---|\n${record.split("\n\n")[0]}\n`);
      // 살필 것이 있으면 1로 끝나므로 끝난 번호가 아니라 표를 본다
      const out = spawnSync("python3", [path.join(root, ".claude/skills/game-plan/scripts/balance.py"), sheet], { encoding: "utf8" }).stdout;
      check("기록이 balance.py의 '첫판'에서 셈이 됨", names.every((n) => out.includes(`| ${n} |`)), names.join(", "));
    };
    const news = (want) => {
      const all = RECORD.fromLine(record.trim().split("\n").pop()).news;
      check("새것이 나온 뒤 처음 누른 것이 남음", all.map((n) => n.what).join() === want && all.every((n) => n.first), JSON.stringify(all));
    };

    if (part === "help") {
      // 어떤 편지를 몇 번 틀린 자리의 저장을 만들어 연다
      const at = async (seed, day, wrong, stop) => {
        const s = RECORD.begin(seed), game = R.newGame(seed);
        for (;;) {
          if (R.dayDone(game)) R.nextDay(game);
          const l = game.pile[0];
          if (game.day === day && stop(game, l)) break;
          const hand = (game.day === day && wrong(game, l)) || [R.goal(game, l), R.toolNeeded(l)];
          s.moves.push([...hand, 0, 1, 0, 0]);
          R.send(game, ...hand);
        }
        s.day = game.day;
        for (let d = 4; d <= s.day; d++) s.vows.push({ day: d, kind: null, untied: false, at: 0, t: 1 });
        s.cur = { at: 0, book: 0 };
        await open("");
        await js(`localStorage.setItem("strangepost.save", ${JSON.stringify(JSON.stringify(s))})`);
        await open("");
        await tap("[data-do=go]");
        await until("#letter .paper");
        await wait(450);
        return JSON.parse(await saved()).cur.help;
      };
      const seedOf = (means) => { let n = 1; while (R.newGame(n).turnMeans !== means) n++; return n; };
      const count = (g, is, v) => g.history.filter((h) => is(h.letter) && h.verdict === v).length;
      const cat = () => js(`document.querySelector(".cat").className`);

      // 첫 편지: 8, 14, 22초. 기다리는 시간만 줄여 본다
      await open("?seed=7");
      check("첫 편지의 도움은 8, 14, 22초", D.helpAt.first.join() === "8,14,22" && (await js("DATA.helpAt.first.join()")) === "8,14,22");
      await js("void (DATA.helpAt.first = [1, 2.5, 5.5])");
      await tap("[data-do=go]");
      await until("#letter .paper");
      await wait(500);
      check("고양이는 졸고 있고 도움이 없음", (await cat()) === "cat" && !(await has(".hand, .helpnote, .nudge")));
      const lean = await js(`(async()=>{let y=0;const t=performance.now();while(performance.now()-t<1300){y=Math.min(y,new DOMMatrix(getComputedStyle(document.querySelector("#letter")).transform).m42);await new Promise(requestAnimationFrame)}return y})()`);
      check("1단계: 편지가 구멍 쪽으로 기움", lean < -10, lean.toFixed(0) + "px");
      await until(".hand");
      await wait(900);
      await shot("P1");
      check("2단계: 손이 끌어 보임", true);
      await until(".helpnote", 6000);
      check("3단계: 글 한 줄", (await text(".helpnote")) === "편지를 구멍에 넣어 보세요");
      await shot("P1t");
      await measure("첫 편지의 도움");
      await put("sea");
      await ready();
      check("넣으면 도움이 사라지고 기록에 남음", !(await has(".hand, .helpnote")) && JSON.parse(await saved()).moves[0][5] === "first3");

      // 곳 글자
      let help = await at(3, 2, (g, l) => g.today.returns < 2 && [R.chutes(g).find((p) => p !== l.to), null], (g) => g.today.returns === 2);
      check("곳 글자를 이어서 2번: 공책이 들썩임", help === "place1" && (await has(".book.nudge")) && (await cat()) === "cat");
      await shot("Hplace");
      await tap(".thing.book");
      check("공책을 열면 들썩임이 멈춤", !(await has(".nudge")));

      // 다루는 표시
      const wet = (l) => l.mark === "wet";
      for (const n of [2, 3]) {
        help = await at(3, 3, (g, l) => wet(l) && [R.goal(g, l), null], (g, l) => wet(l) && count(g, wet, "wet") === n);
        check(`다루는 표시 ${n}번`, help === "mark" + (n - 1) && (await has("[data-tool=oil].nudge")) && (await cat()) === (n === 2 ? "cat" : "cat up look"));
        await shot("Hmark" + n);
      }
      // 돌리는 표시: 뜻 둘
      for (const means of ["back", "across"])
        for (const n of [2, 3, 4]) {
          help = await at(seedOf(means), 5, (g, l) => l.turn && [l.to, null], (g, l) => l.turn && count(g, (x) => x.turn, "place") === n);
          const clue = await has(means === "back" ? ".postmark.guide" : ".across-line");
          const words = await text(".helpnote");
          check(`돌리는 표시 ${n}번 (${means})`, help === "turn" + (n - 1) && (await cat()) === "cat up point" && clue === n >= 3 && words === (n < 4 ? "" : means === "back" ? "돌려보내라는 표시 같다" : "맞은편으로 보내라는 표시 같다"), words);
          if (n !== 3 || means === "across") await wait(300);
          await shot(`Hturn${n}${means}`);
          await measure(`돌리는 표시 ${n}`);
        }
      // 포갠 글자
      for (const n of [2, 3]) {
        help = await at(3, 6, (g, l) => D.joined[l.to] && [R.opposite(l.to), null], (g, l) => D.joined[l.to] && count(g, (x) => D.joined[x.to], "place") === n);
        check(`포갠 글자 ${n}번`, help === "joined" + (n - 1) && (await has("#letter .to.guide")) && (await js(`document.querySelectorAll(".chute.guide").length`)) === (n === 2 ? 0 : 2) && (await cat()) === "cat");
        await wait(200);
        await shot("Hjoined" + n);
      }
      // 움직임 줄이기: 움직이지 않고 짚기만
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      await at(3, 3, (g, l) => wet(l) && [R.goal(g, l), null], (g, l) => wet(l) && count(g, wet, "wet") === 2);
      check("움직임 줄이기에서는 색으로 짚기만", (await has("[data-tool=oil].nudge")) && (await js(`document.querySelector("[data-tool=oil]").getAnimations().length`)) === 0);
      record = RECORD.copyText(JSON.parse(await saved()));
    } else if (part === "again") {
      const store = (k) => js(`JSON.parse(localStorage.getItem("strangepost.${k}"))`);
      const nearly = async (day, vows, moves = 99) => { // 그날 저녁(또는 몇 통 넣은 뒤)까지 다 맞힌 판
        const s = RECORD.begin(SEED), game = R.newGame(SEED);
        for (;;) {
          while (!R.dayDone(game) && !(game.day === day && game.today.sent === moves)) {
            const l = game.pile[0], hand = [R.goal(game, l), R.toolNeeded(l)];
            s.moves.push([...hand, 0, 1, 0, 0]);
            R.send(game, ...hand);
          }
          if (game.day === day) break;
          R.nextDay(game);
        }
        Object.assign(s, { day, vows, cur: moves === 99 ? null : { at: 0, book: 0 } });
        if (day === 7) s.readAt = 0;
        await open("?dev"); // 저장하지 않는 시작 화면에서 바꾼다
        await js(`localStorage.setItem("strangepost.save", ${JSON.stringify(JSON.stringify(s))})`);
      };
      const later = () => js(`[...document.querySelectorAll(".story p")].map((p) => getComputedStyle(p).animationDelay).join()`);
      await open("");
      check("처음 하는 사람에게는 줄이 하나씩, 단추는 하나", (await later()) === "0s,1.2s,2.4s" && (await js(`document.querySelectorAll(".foot button").length`)) === 1);
      const vow = (day, kind) => ({ day, kind, untied: false, at: 0, t: 1 });
      await nearly(4, [vow(4, "returns")]);
      await open("");
      check("하던 판이 있으면 이어서, 처음부터, 기록 복사", (await js(`[...document.querySelectorAll(".foot button")].map((b) => b.innerText).join()`)) === "처음부터,기록 복사,이어서 하기");
      await js(`navigator.clipboard.writeText = async (t) => { window.copied = t; }`);
      await tap("[data-do=copy]");
      await wait(100);
      record = (await js("window.copied")) || "";
      check("시작 화면에서도 기록을 복사함", !!RECORD.fromLine(record.trim().split("\n").pop()) && (await text("[data-do=copy]")) === "복사했어요");
      await tap("[data-do=go]");
      await until(".evening");
      await open("");
      await tap("[data-do=go]");
      await until(".evening");
      check("약속을 지킨 저녁의 우표가 한 번만 모임", JSON.stringify((await store("album")).stamps) === JSON.stringify([{ seed: SEED, day: 4, kind: "returns" }]));

      // 마지막 세 통
      await nearly(3, [], 6);
      await open("");
      await tap("[data-do=go]");
      await until("#letter .paper");
      await wait(300);
      const three = [await text("#left"), await has("#left.few"), await js(`document.querySelectorAll("#stack i").length`)].join();
      await measure("남은 편지 3");
      await shot("G3");
      for (let i = 0; i < 2; i++) {
        const s = await state();
        await put(R.goal(s, s.pile[0]), R.toolNeeded(s.pile[0]));
        await ready();
      }
      const one = [await text("#left"), await has("#left.few"), await js(`document.querySelectorAll("#stack i").length`)].join();
      check("3통부터 숫자가 커지고, 마지막 한 통은 더미 없이", three === "3,true,2" && one === "1,true,0", `${three} / ${one}`);
      await shot("G1");

      // 한 판을 끝낸 뒤의 두 번째 판
      await js(`localStorage.setItem("strangepost.album", JSON.stringify({ stamps: Array.from({ length: 20 }, (_, i) => ({ seed: 90 + i, day: 4 + (i % 3), kind: ["returns", "closed", "streak"][i % 3] })), done: [99] }))`);
      await open("");
      await wait(700);
      await shot("M2");
      await measure("우표가 많은 시작 화면");
      check("끝낸 적이 있으면 세 줄이 한꺼번에, 우표는 16장까지", (await later()) === "0s,0s,0s" && (await js(`document.querySelectorAll(".start .postage").length`)) === 16);
      await tap("[data-do=again]");
      await tap("[data-do=again]");
      await until("#letter .paper");
      check("새 판을 해도 우표가 남음", (await store("album")).stamps.length === 20);
      await nearly(3, [], 1);
      await open("");
      await tap("[data-do=go]");
      await until("#letter .paper");
      await wait(300);
      check("두 번째 판에는 도구와 공책의 이름이 없음", (await text(".bar")) === "" && (await js(`document.querySelectorAll(".bar button").length`)) === 3);
      await measure("두 번째 판");
      await shot("G2");
      await js(`localStorage.setItem("strangepost.album", "{깨짐")`);
      await open("");
      check("모음이 깨져 있어도 열림", (await later()) === "0s,1.2s,2.4s");
    } else if (part === "early") {
      // ---- 시작
      await open();
      if (main) await wait(3200);
      await shot("S0");
      await measure("시작");
      check("처음에는 '일하러 가기'만", (await text(".foot")) === "일하러 가기");
      const box = (q) => js(`(()=>{const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)})()`);
      const large = (await box(".wall"))[2];
      await slow({ card: 3000, hang: 1800 });
      check("시작의 편지는 '바다 따라,' 한 마디만 읽힘", (await text(".parts")) === "바다 따라,", await text(".parts"));
      await tap("[data-do=go]");
      await wait(700);
      const flying = (await box(".card .wall"))[2];
      await shot("W1");
      await wait(1200);
      const hung = await box(".card .wall");
      await until("#letter");
      await slow();
      const stay = await box(".day .wall");
      check("시작의 편지가 줄며 날아가 낮의 벽 자리에 걸림", flying < large && flying > hung[2] && hung.join() === stay.join(), `${large} → ${flying} → ${hung} / ${stay}`);
      await wait(900);
      await shot("S1");
      await measure("1일");
      check("첫날 화면의 글은 '남은 편지 5'뿐", (await text("#app")).replace(/\s+/g, " ") === "남은 편지 5", await text("#app"));

      // ---- 1일: 끌어 넣기, 틀리기, 켜짐
      await put("sea", null, "drag");
      await wait(60);
      const quick = Date.now();
      await ready();
      let g = await state();
      check("끌어 넣기로 첫 편지가 감", g.moves.length === 1 && g.pile.length === 4 && (await text("#left")) === "4", `${Date.now() - quick}ms`);
      await slow({ stay: 4000 });
      const took = await timed("[data-chute=sea]", "#letter .stamp.wrong"); // 산 편지를 바다에
      await wait(500);
      await shot("S1r");
      await slow();
      check("0.5초 안에 도장을 달고 되돌아와 남은 수가 다시 늚", took < 500 && (await text("#left")) === "4", took + "ms");
      await tap("#letter"); // 누르면 바로 넘어감
      g = await state();
      check("되돌아온 동안 누르면 바로 다음 편지, 그 누름으로 넣지는 않음", g.moves.length === 2 && !(await has("#letter .stamp")));
      await put("mount");
      await ready();
      await put("sea");
      await ready();
      await slow({ lit: 4000, fly: 1400 });
      await put("mount");
      await wait(1100);
      await shot("L1");
      const mark = await js(`(()=>{const a=document.querySelector(".tock").getBoundingClientRect(),b=document.querySelector("[data-chute=mount]").getBoundingClientRect(),c=document.querySelector("[data-chute=mount] .slot").getBoundingClientRect(),d=document.querySelector("[data-chute=sea] .slot").getBoundingClientRect();return b.right-a.right<12&&a.top-b.top<12&&c.top===d.top})()`);
      check("맞은 도장은 구멍의 오른쪽 위에 찍히고 그림을 밀지 않음", mark);
      const grown = await js(`(()=>{const w=document.querySelector(".wall");return w.getBoundingClientRect().width/w.offsetWidth})()`);
      const ghosts = await js(`document.querySelectorAll(".ghost").length`);
      await until(".wall .w-mount.lit");
      check("산을 이어서 맞히면 벽의 편지가 커지고 그 글자가 날아가 켜짐", grown > 1.4 && ghosts === 1, `${grown.toFixed(2)}배, ${ghosts}자`);
      await ready();
      await slow();
      check("켜진 뒤 날아간 글자가 남지 않음", !(await has(".ghost")) && !(await has(".wall.front")));
      g = await state();
      check("되돌아온 편지는 더미 맨 뒤에 도장을 달고 나옴", g.pile.length === 1 && g.pile[0].returns === 1 && (await has("#letter .stamp.wrong")));
      await put("mount");
      await until(".evening");
      if (main) await wait(1500);
      await shot("E1");
      await measure("1일 저녁");
      check("저녁의 편지에 오늘 켜진 마디가 더해짐", (await text(".parts")).replace(/\s+/g, " ") === "산 넘고, 바다 따라,", (await text(".parts")).replace(/\s+/g, " "));
      check("저녁의 수", (await text(".sums")).replace(/\s+/g, " ") === "부친 편지 5 되돌아온 편지 1", await text(".sums"));

      // ---- 2일: 공책
      const card = await timed("[data-do=next]", "#letter");
      check("날 바뀜이 1초쯤", card > 900 && card < 1300, card + "ms");
      await wait(900);
      await tap(".thing.book");
      await wait(100);
      check("공책에 첫날 것이 적혀 있고 나머지 줄은 빔", (await js(`document.querySelectorAll(".page .line .glyph").length`)) === 2 && (await js(`document.querySelectorAll(".page .line").length`)) === 6);
      await tap(".thing.book");
      for (let i = 0; !(await has(".evening")); i++) {
        g = await state();
        const l = g.pile[0];
        const wrong = R.chutes(g).find((p) => p !== l.to && !l.tried.some((t) => t.place === p));
        if (i === 5) {
          await tap(".thing.book");
          await wait(100);
          await shot("B2");
          await measure("2일 공책");
          await tap(".page");
        }
        await put(i === 1 || i === 2 ? wrong : l.to);
        await ready();
      }
      await measure("2일 저녁");
      await tap("[data-do=next]");

      // ---- 3일: 도구, 자국 셋, 되돌아온 편지, 껐다 켜기
      await until("#letter");
      await wait(900);
      await measure("3일");
      const [l0] = (await state()).pile;
      await tap("[data-tool=oil]");
      await tap("[data-tool=pad]");
      await shot("T3");
      check("도구를 누르면 바뀌고, 다시 누르면 벗겨짐", (await has(".letter.in-pad")) && !(await has(".letter.in-oil")) && (await tap("[data-tool=pad]"), !(await has(".wrap"))));
      await slow({ stay: 2500 });
      await put(R.goal(await state(), l0), "pad"); // 끼임
      await until(".harm-stuck");
      await wait(450);
      await shot("H-stuck");
      check("되돌아오면 입힌 도구가 벗겨짐", !(await has(".wrap")) && (await has(".harm-stuck")));
      await slow();
      await ready();
      let resumed = false, returned = false, tricked = {}, helped = false, badHelp = [];
      while (!(await has(".evening"))) {
        g = await state();
        const l = g.pile[0];
        if (l.tried.some((t) => t.verdict === "wet") && !returned) {
          await shot("S2");
          await measure("3일 되돌아온 편지");
          returned = true;
          const was = await js(same);
          await open("");
          check("껐다 켜면 '이어서 하기'가 있음", /이어서 하기/.test(await text(".foot")));
          await shot("S0b");
          await measure("시작 (하던 판)");
          await tap("[data-do=go]");
          await wait(300);
          resumed = was === (await js(same));
        }
        let place = R.goal(g, l), tool = R.toolNeeded(l);
        if (l.mark && !tricked[l.mark] && !l.returns) {
          const step = (tricked[l.mark] = 1);
          tool = step && l.mark === "wet" ? "pad" : null;
        } else if (l.mark === "wet" && tricked.wet === 1 && !l.returns) {
          tricked.wet = 2;
          place = R.opposite(place);
        } else if (l.mark === "wet" && tricked.wet === 2 && !l.returns) {
          tricked.wet = 3;
          tool = null; // 젖음으로 두 번째 망가짐
        }
        const { kind, stage } = R.helpFor(g, l), help = kind === "mark" ? stage : 0, shown = await js(`document.querySelector(".nudge[data-tool]")?.dataset.tool || ""`);
        if (help && !helped) await shot("N3");
        helped ||= help > 0;
        if (shown !== (help ? D.toolFor[l.mark] : "")) badHelp.push(`${l.mark} ${help} ${shown}`);
        const showBreak = l.mark === "break" && !l.returns && tricked.break === 1;
        if (showBreak) await slow({ stay: 2500 });
        await put(place, tool);
        if (showBreak) {
          await until(".harm-break");
          await wait(450);
          await shot("H-break");
          await slow();
          tricked.break = 2;
        }
        await ready();
      }
      check("껐다 켜도 그 편지부터 그대로", resumed);
      check("같은 표시로 두 번 망가지면 맞는 도구만 들썩이고, 해낸 뒤에는 멈춤", helped && !badHelp.length, badHelp.join(" / "));
      if (main) await wait(1500);
      await shot("E3");
      await measure("3일 저녁");
      const lit3 = Object.keys((await state()).lit).length;
      check("켜진 글자 수만큼 말이 보임", (await js(`document.querySelectorAll(".said").length`)) === lit3, `${lit3}마디`);
      check("셋째 날 저녁에 닿음", (await state()).day === 3 && R.dayDone(await state()), (await text(".sums")).replace(/\n+/g, ", "));

      check("셋째 날 저녁에서 넷째 날로 갈 수 있음", (await text(".foot")) === "다음 날");
      record = RECORD.copyText(JSON.parse(await saved()));
      check("나온 도움이 젖음 줄에 적히고 깨짐 줄에는 없음", /젖음 \|.*\| 1 \| [^|]*\|$/m.test(record) && /깨짐 \|.*\| 0 \| [^|]*\|$/m.test(record));
      counted(["편지 넣기", "곳 글자: 산", "곳 글자: 숲", "곳 글자: 마을", "공책", "다루는 표시: 젖음", "다루는 표시: 깨짐"]);
      news("start,chutes,book,tools");
    } else {
      // ---- 뒤는 셋째 날, 끝은 여섯째 날 저녁까지 모두 한 번에 맞힌 판에서 시작한다
      let g = null;
      const old = RECORD.begin(LATE_SEED), og = R.newGame(LATE_SEED);
      for (;;) {
        while (!R.dayDone(og)) {
          const l = og.pile[0], hand = [R.goal(og, l), R.toolNeeded(l)];
          old.moves.push([...hand, 0, 1, 0, 0]);
          R.send(og, ...hand);
        }
        if (og.day === (part === "late" ? 3 : 6)) break;
        R.nextDay(og);
      }
      old.day = og.day;
      await open("");
      await js(`localStorage.setItem("strangepost.save", ${JSON.stringify(JSON.stringify(old))})`);
      await open("");
      await tap("[data-do=go]");
      await until(".evening");
      const right = async () => { const s = await state(), l = s.pile[0]; await put(R.goal(s, l), R.toolNeeded(l)); await ready(); };
      const evening = async (day) => {
        await until(".evening");
        if (main) await wait(1500);
        await shot("E" + day);
        await measure(`${day}일 저녁`);
        return (await text(".sums")).replace(/\n+/g, ", ");
      };
      const cards = () => js(`[...document.querySelectorAll(".cards button")].map((b) => b.innerText.trim()).join(" / ")`);

      if (part === "late") {
        // ---- 4일: 약속 셋, 묶인 공책, 끈
        await tap("[data-do=next]");
        await until(".vow");
        await wait(300);
        await shot("S4");
        await measure("4일 아침");
        check("넷째 날 아침에 약속 셋과 '그냥 시작'", (await cards()) === "되돌아온 편지 1통까지 / 공책 덮고, 2통까지 / 6통 이어서 한 번에" && (await text(".foot")) === "그냥 시작", await cards());
        await open("");
        await tap("[data-do=go]");
        await until(".vow");
        check("약속을 고르다 껐다 켜면 그 화면부터", (await js(`JSON.parse(localStorage.getItem("strangepost.save")).vows.length`)) === 1);
        await tap("[data-kind=closed]");
        await until("#letter");
        await wait(900);
        await tap(".thing.book");
        check("묶인 공책은 한 번 누르면 알려 주기만 함", (await text(".tienote")) === "풀면 약속이 깨져요" && !(await has(".page:not([hidden])")));
        await shot("T4");
        await measure("4일");
        await slow({ stay: 2500 });
        await put(R.goal(await state(), (await state()).pile[0])); // 흩어짐에 도구 없이
        await until(".harm-loose");
        await wait(450);
        await shot("H-loose");
        await slow();
        await ready();
        let strung = false;
        while (!(await has(".evening"))) {
          const l = (await state()).pile[0];
          if (l.mark === "loose" && !strung) {
            await tap("[data-tool=string]");
            await wait(150);
            await shot("T4s");
            await tap("[data-tool=string]");
            strung = true;
          }
          await right();
        }
        const four = await evening(4);
        check("공책을 덮고 되돌아온 편지 1통이면 약속을 지킴, 우표 한 장", /^약속을 지켰다/.test(four) && (await js(`document.querySelectorAll(".won .postage").length`)) === 1, four);

        // ---- 5일: 어제 고른 약속은 쉼, 돌리는 표시, 공책 둘째 장
        await tap("[data-do=next]");
        await until(".vow");
        check("다섯째 날에는 어제 고른 약속이 없음", (await cards()) === "되돌아온 편지 2통까지 / 5통 이어서 한 번에", await cards());
        await wait(300);
        await measure("5일 아침");
        await tap("[data-kind=streak]");
        await until("#letter");
        await wait(900);
        await right();
        let l5 = (await state()).pile[0];
        await wait(200);
        await shot("S3");
        await measure("5일 돌리는 표시");
        check("돌리는 표시가 오른쪽 위에, 다루는 표시와 같은 크기", l5.turn && (await js(`getComputedStyle(document.querySelector(".tag.turn .glyph")).width`)) === "40px");
        await put(l5.to); // 알던 대로 넣음
        await until("#letter .stamp.wrong");
        await ready();
        let paged = false;
        while (!(await has(".evening"))) {
          const s = await state();
          if (s.history.filter((h) => h.letter.turn && h.verdict === "ok").length === 3 && !paged) {
            await tap(".thing.book");
            await wait(100);
            const one = await js(`document.querySelectorAll(".page .line").length`);
            await measure("5일 공책 첫 장");
            await tap(".page");
            await wait(100);
            await shot("B5");
            await measure("5일 공책 둘째 장");
            const went = await js(`document.querySelectorAll(".went").length`);
            await tap(".page");
            paged = one === 6 && went === 3 && !(await has(".page:not([hidden])"));
          }
          await right();
        }
        check("공책 둘째 장에 돌리는 표시의 편지 3통, 한 번 더 누르면 덮임", paged);
        const five = await evening(5);
        check("이어서 5통이면 약속을 지킴, 우표 두 장", /^약속을 지켰다/.test(five) && (await js(`document.querySelectorAll(".won .postage").length`)) === 2, five);

        // ---- 6일: 포갠 글자, 끈을 풀면 약속이 깨짐
        await tap("[data-do=next]");
        await until(".vow");
        await tap("[data-kind=closed]");
        await until("#letter");
        await wait(900);
        await shot("S6");
        await measure("6일");
        check("구멍 여섯, 포갠 글자", (await js(`document.querySelectorAll(".chute").length`)) === 6 && (await js(`document.querySelectorAll("#letter .to g").length`)) === 2);
        await tap(".thing.book");
        await tap(".thing.book");
        check("한 번 더 누르면 풀려 공책이 열림", (await has(".page:not([hidden])")) && !(await has(".tied")));
        await tap(".thing.book");
        const l6 = (await state()).pile[0];
        await put(R.partsOf(l6.to)[0]); // 부분만 보고 넣음
        await until("#letter .stamp.wrong");
        await ready();
        while (!(await has(".evening"))) await right();
        const six = await evening(6);
        check("1통만 되돌아와도 끈을 풀었으면 지킨 것이 아님", six === "부친 편지 10, 되돌아온 편지 1" && (await js(`document.querySelectorAll(".won .postage").length`)) === 2, six);
        check("여덟 마디가 모두 읽힘", (await js(`document.querySelectorAll(".said").length`)) === 8, (await text(".parts")).replace(/\s+/g, " "));
        check("여섯째 날 저녁에서 이레째로 갈 수 있음", (await text(".foot")) === "다음 날");
        record = RECORD.copyText(JSON.parse(await saved()));
        counted(["돌리는 표시", "포갠 글자", "다루는 표시: 흩어짐", "약속"]);
        news("tools,chutes");
      } else {
        // ---- 이레째: 읽기
        await tap("[data-do=next]");
        await until(".read");
        await wait(1000);
        const hidden = await js(`[...document.querySelectorAll(".said")].filter((e) => getComputedStyle(e).visibility === "visible").length`);
        check("이레째에는 말이 모두 가려지고 뜻 그림 9장", hidden === 0 && (await js(`document.querySelectorAll(".tray button").length`)) === 9);
        if (main) await wait(1200);
        await shot("S5");
        await measure("이레째 읽기");
        const parts = `JSON.stringify([...document.querySelectorAll(".part .glyph")].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }))`;
        const placed = await js(parts);
        const mean = (w) => (w === "turn" ? og.turnMeans : w);
        const words = [...D.letterOnWall];
        await tap("[data-mean=sea]"); // 마을을 두 번 틀림
        check("한 번 틀리면 공책은 그대로 덮여 있음", !(await has(".page:not([hidden])")));
        await tap("[data-mean=loose]");
        await wait(300);
        check("두 번 틀리면 공책이 그 글자를 짚으며 펼쳐짐", await has(".page:not([hidden]) .line.here"));
        await shot("R7");
        await measure("이레째 공책");
        const spoken = await js(`(async()=>{const t=performance.now();document.querySelector("[data-mean=${mean(words[0])}]").click();while(!document.querySelectorAll(".part")[1].classList.contains("now")){if(performance.now()-t>5000)break;await new Promise(requestAnimationFrame)}return Math.round(performance.now()-t)})()`);
        check("한 마디가 1.2초쯤", spoken > 1100 && spoken < 1500, spoken + "ms");
        await slow({ read: 60 });
        const nth = (n) => `.part:nth-child(${n}).now`;
        for (let i = 1; i < 4; i++) {
          await tap(`[data-mean=${mean(words[i])}]`);
          await until(nth(i + 2));
        }
        check("말이 나와도 글자의 자리가 밀리지 않음", placed === (await js(parts)));
        await shot("S5r");
        await open("");
        await tap("[data-do=go]");
        await until(nth(5));
        check("읽다가 껐다 켜면 읽던 글자부터", (await text(".parts")).replace(/\s+/g, " ") === "마을을 떠난 지 오래구나. 산 넘고, 숲 지나, 바다 따라,", (await text(".parts")).replace(/\s+/g, " "));
        await slow({ read: 60 });
        for (let i = 4; i < 8; i++) {
          await tap(`[data-mean=${mean(words[i])}]`);
          await until(i < 7 ? nth(i + 2) : ".envelope");
        }
        await wait(900);
        await shot("S5e");
        await measure("이레째 답장 봉투");
        const whole = (await text(".parts")).replace(/\s+/g, " ");
        check("편지를 다 읽으면 봉투가 나옴", whole === `마을을 떠난 지 오래구나. 산 넘고, 숲 지나, 바다 따라, 비 맞지 말고, 조심히 ${og.turnMeans === "back" ? "돌아와." : "건너와."} 함께 있자.` && (await text(".story")) === "보낸 곳이 적혀 있다.", whole);

        // ---- 답장
        await tap("[data-do=reply]");
        await until("#letter");
        await wait(900);
        await measure("답장");
        check("봉투에는 다루는 표시만, 구멍 여섯과 도구 셋", !(await has("#letter .to, #letter .postmark, #letter .turn")) && (await has("#letter .tag")) && (await js(`document.querySelectorAll(".chute").length + document.querySelectorAll("[data-tool]").length`)) === 9);
        await tap(".thing.book");
        check("답장을 부칠 때는 공책을 펼 수 있음", await has(".page:not([hidden])"));
        await tap(".thing.book");
        await put(R.opposite(og.reply.to));
        await until("#letter .stamp.wrong");
        await ready();
        await open("");
        await tap("[data-do=go]");
        await until("#letter .stamp.wrong");
        check("답장이 되돌아온 뒤 껐다 켜도 도장이 남음", true);
        await wait(300);
        await shot("P7");
        await slow({ stay: 60 });
        await put(og.reply.to);
        await until(`.harm-${og.reply.mark}`);
        await ready();
        await put(og.reply.to, D.toolFor[og.reply.mark]);
        await until(".end");
        if (main) await wait(2200);
        await shot("Z7");
        await measure("끝");
        check("답장이 가면 끝 화면", (await text(".end h1")) === "답장이 떠났다." && (await js(`document.querySelectorAll(".alphabet .glyph").length`)) === 8);
        const over7 = await text("#app");
        await open("");
        await tap("[data-do=go]");
        await until(".end");
        check("끝난 판을 다시 열면 끝 화면", over7 === (await text("#app")));

        // ---- 기록 복사
        await js(`navigator.clipboard.writeText = async (t) => { window.copied = t; }`);
        await tap("[data-do=copy]");
        await wait(100);
        record = await js("window.copied");
        check("'복사했어요'", (await text("[data-do=copy]")) === "복사했어요");
        const line = record.trim().split("\n").pop();
        check("되짚기 한 줄로 같은 판", JSON.stringify(R.toRecord(R.replay(RECORD.fromLine(line)))) === JSON.stringify(R.toRecord(await state())));
        counted(["편지 읽기", "포갠 글자"]);

        // ---- 처음부터, 깨진 저장, ?dev (화면 크기와 상관없으므로 한 번만)
        if (main) {
          const before = await state();
          await tap("[data-do=again]");
          const asked = await text(".again .note");
          await measure("처음부터 묻기");
          const t1 = Date.now();
          await tap("[data-do=again]");
          await until(".card");
          check("'처음부터'는 한 번 묻고, 다시 누르면 1초 안에 첫날", asked === "글자의 뜻이 모두 바뀌어요" && Date.now() - t1 < 1000);
          await until("#letter");
          g = await state();
          check("새 판은 씨앗이 다르고 첫날부터", g.seed !== before.seed && g.day === 1 && !g.moves.length);
          await open(""); // 시작 화면에서는 저장하지 않으므로 여기서 깨뜨린다
          await js(`localStorage.setItem("strangepost.save", "{깨짐")`);
          await open("");
          check("깨진 저장이면 새 판으로 열림", (await text(".foot")) === "일하러 가기");
          check("?dev가 없으면 시험 도구가 안 보임", !(await has(".dev")));
          await open("?dev&seed=5");
          await tap('.dev [data-day="3"]');
          await wait(900);
          check("?dev로 3일로 건너뜀", (await state()).day === 3 && (await state()).seed === 5);
          await js(`document.querySelector(".dev").json.value = ${JSON.stringify(line)}`);
          await tap(".dev button:last-child");
          await until(".end");
          check("?dev에 되짚기를 넣으면 그 화면까지 감", (await state()).seed === before.seed && (await state()).day === 7 && R.dayDone(await state()));
        }
      }
    }

    check("넘치거나 잘린 곳 없음, 스크롤 없음", !over.length, over.join(" | "));
    check("낮의 누를 것 72px 위, 다른 화면의 단추 48px 위, 사이 8px 위", sizes.day >= 72 && sizes.button >= 48 && sizes.gap >= 7.9, `${Math.round(sizes.day)}px, ${Math.round(sizes.button)}px, 사이 ${sizes.gap.toFixed(1)}px`);
    check("가장 작은 한글 16px, 마을 글자 28px 위", sizes.font >= 16 && sizes.glyph >= 28, `${sizes.font}px, ${sizes.glyph}px`);
    check("콘솔 오류 0개", !errors.length, errors.join(" / "));
    console.log(record.split("\n\n")[0]);
    ws.close();
  } finally {
    const gone = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([gone, wait(3000)]);
    chrome.stderr.destroy();
    try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 임시 폴더라 남아도 됨 */ }
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
}).finally(() => {
  console.log(checks.join("\n"));
  process.exit();
});
