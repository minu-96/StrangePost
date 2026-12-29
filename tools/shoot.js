// 크롬을 켜 마우스로 셋째 날 저녁까지 실제로 눌러 가고, 기준 화면을 찍는다. 꾸러미 없음.
//   node tools/shoot.js DEV-003 [너비=390] [높이=844]   → docs/look/S1_DEV-003_after.png …
"use strict";
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { pathToFileURL } = require("node:url");
const D = require("../src/data.js"), R = require("../src/rules.js"), RECORD = require("../src/record.js");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [name = "DEV-000", W = 390, H = 844] = process.argv.slice(2);
const SEED = 7;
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
    await send("Emulation.setDeviceMetricsOverride", { width: +W, height: +H, deviceScaleFactor: 2, mobile: +W < 768 });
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
      if (!main && !["S0", "S1", "S2"].includes(n)) return; // 다른 크기는 기준 화면만 남긴다
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.mkdirSync(look, { recursive: true });
      fs.writeFileSync(path.join(look, `${n}_${name}${main ? "" : `_${W}x${H}`}_after.png`), Buffer.from(r.result.data, "base64"));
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
        if (await js(`!!document.querySelector(".evening") || !!JSON.parse(localStorage.getItem("strangepost.save")).cur`)) return wait(120); // 놓이는 움직임 0.1초
        await wait(20);
      }
      throw new Error("다음 편지가 놓이지 않음");
    };
    const put = async (place, tool = null, by = "tap") => {
      if (tool) await tap(`[data-tool=${tool}]`);
      await (by === "drag" ? dragTo : tap)(`[data-chute=${place}]`);
    };

    // 이어 하기를 견줄 것: 글, 편지, 켜진 글자, 더미
    const same = `[document.querySelector("#app").innerText, document.querySelector("#letter").innerHTML, document.querySelectorAll("#stack i").length, ...[...document.querySelectorAll(".wall .lit")].map((e) => [...e.classList].find((c) => c.startsWith("w-")))].join("|")`;

    // ---- 재기: 넘침, 누를 것의 크기와 사이, 가장 작은 글
    const over = [], sizes = { button: 1e9, font: 1e9, gap: 1e9, glyph: 1e9, day: 1e9 };
    const measure = async (what) => {
      const m = await js(`(()=>{const out=[],box=document.querySelector("#app").getBoundingClientRect();
        const vis=[...document.querySelectorAll("#app *")].filter(e=>e.getClientRects().length&&!e.closest(".cloth,svg,.wrap,.blot,.flap"));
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

    // ---- 시작
    await open();
    await wait(3200);
    await shot("S0");
    await measure("시작");
    check("처음에는 '일하러 가기'만", (await text(".foot")) === "일하러 가기");
    await tap("[data-do=go]");
    const card = await until("#letter");
    check("날 바뀜이 1초쯤", card > 800 && card < 1400, card + "ms");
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
    await put("sea"); // 산 편지를 바다에
    await wait(500);
    await shot("S1r");
    const back = await js(`({stamp:document.querySelectorAll("#letter .stamp.wrong").length,left:document.querySelector("#left").innerText})`);
    check("0.5초 안에 도장을 달고 되돌아와 남은 수가 다시 늚", back.stamp === 1 && back.left === "4");
    await tap("#letter"); // 누르면 바로 넘어감
    g = await state();
    check("되돌아온 동안 누르면 바로 다음 편지, 그 누름으로 넣지는 않음", g.moves.length === 2 && !(await has("#letter .stamp")));
    await put("mount");
    await ready();
    await put("sea");
    await ready();
    await put("mount");
    await wait(300);
    check("산을 이어서 맞히면 벽에서 켜짐", await has(".wall .w-mount.lit"));
    await ready();
    g = await state();
    check("되돌아온 편지는 더미 맨 뒤에 도장을 달고 나옴", g.pile.length === 1 && g.pile[0].returns === 1 && (await has("#letter .stamp.wrong")));
    await put("mount");
    await until(".evening");
    await wait(1500);
    await shot("E1");
    await measure("1일 저녁");
    check("저녁의 수", (await text(".sums")).replace(/\s+/g, " ") === "부친 편지 5 되돌아온 편지 1", await text(".sums"));

    // ---- 2일: 공책
    await tap("[data-do=next]");
    await until("#letter");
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
    await put(R.goal(await state(), l0), "pad"); // 끼임
    await wait(520);
    await shot("H-stuck");
    check("되돌아오면 입힌 도구가 벗겨짐", !(await has(".wrap")) && (await has(".harm-stuck")));
    await ready();
    let resumed = false, returned = false, tricked = {};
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
      }
      await put(place, tool);
      await wait(520);
      if (l.mark === "break" && !l.returns && tricked.break === 1 && (await has(".harm-break"))) await shot("H-break"), (tricked.break = 2);
      await ready();
    }
    check("껐다 켜도 그 편지부터 그대로", resumed);
    await wait(1500);
    await shot("E3");
    await measure("3일 저녁");
    check("셋째 날 저녁에 닿음", (await state()).day === 3 && R.dayDone(await state()), (await text(".sums")).replace(/\n+/g, ", "));

    // ---- 기록 복사
    await js(`navigator.clipboard.writeText = async (t) => { window.copied = t; }`);
    await tap("[data-do=copy]");
    await wait(100);
    const record = await js("window.copied");
    check("'복사했어요'", (await text("[data-do=copy]")) === "복사했어요");
    const line = record.trim().split("\n").pop();
    check("되짚기 한 줄로 같은 판", JSON.stringify(R.toRecord(R.replay(RECORD.fromLine(line)))) === JSON.stringify(R.toRecord(await state())));
    const sheet = path.join(home, "첫판.md");
    fs.writeFileSync(sheet, `# 첫판 기록: 확인\n\n종류: 첫판\n막힘: 60초\n틀림: 4번\n\n## 기록\n\n| 사람 | 배울 것 | 처음 만남 | 처음 해냄 | 틀린 수 | 도움 | 다시 혼자 |\n|---|---|---|---|---|---|---|\n${record.split("\n\n")[0]}\n`);
    // 살필 것이 있으면 1로 끝나므로 끝난 번호가 아니라 표를 본다
    const counted = spawnSync("python3", [path.join(root, ".claude/skills/game-plan/scripts/balance.py"), sheet], { encoding: "utf8" }).stdout;
    check("기록이 balance.py의 '첫판'에서 셈이 됨", (counted.match(/^\| (편지 넣기|곳 글자: 산|곳 글자: 숲|곳 글자: 마을|공책|다루는 표시: 젖음|다루는 표시: 깨짐) \|/gm) || []).length === 7);
    const news = RECORD.fromLine(line).news;
    check("새것이 나온 뒤 처음 누른 것이 남음", news.map((n) => n.what).join() === "start,chutes,book,tools" && news.every((n) => n.first), JSON.stringify(news));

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
      await until(".evening");
      check("?dev에 되짚기를 넣으면 그 화면까지 감", (await state()).seed === before.seed && (await state()).day === 3);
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
