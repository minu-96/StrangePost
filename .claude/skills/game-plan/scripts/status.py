#!/usr/bin/env python3
"""문서들을 읽어 STATUS의 자동 칸을 고치고, 현황판을 만든다.

  status.py             docs/STATUS.md의 자동 칸을 고치고 요약을 보여 준다
  status.py --보기       고치지 않고 요약만
  status.py --판         현황판 docs/board.html도 만든다. 전과 후를 나란히 보고 골라 복사할 수 있다
  status.py --요청서      맡은 명세서가 모두 끝난 아트·사운드 요청서의 상태를 완료로 맞춘다
  (가벼운 연결이면 STATUS를 고치지 않고 지금 어디인지, 비었거나 어긋난 것만 알려 준다)
  status.py --옮기기      손으로 적던 옛 STATUS를 자동 칸으로 바꾼다. 뺀 글은 docs/archive/status-old.md에 그대로 남긴다
"""
import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
from check import later_items, light_reasons, link  # noqa: E402
from docs import (DONE, PLANNED, before, closed, current_phase, field, find_root, load_docs, phases, pictures,  # noqa: E402
                  plan_modules, plan_paths, section, shots, table_rows, unseen)
from impact import since_approval  # noqa: E402
from spec import missing  # noqa: E402

START = "<!-- 자동: 여기부터 '자동 끝'까지는 scripts/status.py가 고쳐 쓴다. 직접 고치지 않는다 -->"
END = "<!-- 자동 끝 -->"
SKILL = Path(__file__).resolve().parent.parent
OLD = ("문서별 상태", "개발 명세서", "아트 요청서", "사운드 요청서", "테스트 필요", "디버깅 필요", "재확인 필요")
REQUEST = re.compile(r"\b(ART|SND)-(\d{3})(?:\s*~\s*(?:(?:ART|SND)-)?(\d{3}))?")


def number(path):
    text = path.read_text(encoding="utf-8").strip() if path.exists() else ""
    return tuple(int(n) for n in re.findall(r"\d+", text)[:3]), text


def versions(root):
    """저장소에 든 도구와 지금 도는 도구의 번호가 다르면 어떻게 맞출지"""
    (now, mine), out = number(SKILL / "VERSION"), []
    for base, name in ((root, "저장소의 도구"), (Path.home(), "개인 스킬")):
        found = [number(base / folder / "skills" / "game-plan" / "VERSION") for folder in (".claude", ".agents")]
        other = dict.fromkeys(text for have, text in found if have and have != now)
        if other:
            old = base == root and all(have < now for have, text in found if text in other)
            out.append(f"도구 번호가 다름: {name} {', '.join(other)}, 지금 도는 것은 {mine}. 훅과 안내가 어긋나므로 "
                       + ("`init.py .`로 저장소를 맞추기" if old else "새 쪽으로 맞추기 (guide/setup.md)"))
    return out


def finished_requests(docs):
    """[(요청서, [명세서])]. '요청서:' 줄에 적은 명세서가 모두 끝났는데 아직 끝났다고 적지 않은 것"""
    users = {}
    for d in docs:
        if d.kind == "개발":
            for kind, a, b in REQUEST.findall(field(d.text, "요청서")):
                for n in range(int(a), int(b or a) + 1):
                    users.setdefault(f"{kind}-{n:03d}", []).append(d)
    return [(d, users[d.id]) for d in docs if d.kind != "개발" and d.state != DONE and not d.state.startswith("재확인")
            and d.id in users and all(u.state == DONE for u in users[d.id])]


def questions(text):
    """STATUS의 '모아서 물을 것'. [(물을 것, [보기], 답)]"""
    return [(r["물을 것"], [x.strip() for x in re.split(r"\s/\s", r.get("보기", "")) if x.strip()], r.get("답", "").strip(" -"))
            for r in table_rows(section(text, "모아서 물을 것")) if r.get("물을 것")]


def must_ask(root, text, dev):
    """꼭 들을 답. [(어디, 물을 것, [보기], 답)]. 이 게임을 만드는 까닭에 답하는 것이라 차수를 닫아도 사라지지 않는다.
    STATUS의 '꼭' 칸, 재미 관문 줄에 적힌 명세서의 '나' 칸, 아직 STATUS로 옮기지 않은 기획의 '꼭 들을 답' 표에서 모은다"""
    split = lambda s: [x.strip() for x in re.split(r"\s/\s", s) if x.strip()]  # noqa: E731
    out = [("STATUS", r["물을 것"], split(r.get("보기", "")), r.get("답", "").strip(" -"))
           for r in table_rows(section(text, "모아서 물을 것")) if r.get("물을 것") and r.get("꼭", "").strip().upper() in ("O", "꼭", "예")]
    gate = set(re.findall(r"DEV-\d{3}", field(text, "재미 관문")))
    for d in dev:
        if d.id in gate:
            for r in d.rows("테스트 필요"):
                if r.get("확인할 것") and r.get("누가", "나").startswith("나"):
                    out.append((d.id, r["확인할 것"], [], r.get("느낀 점", "").strip(" -")))
    listed = {r["물을 것"] for r in table_rows(section(text, "모아서 물을 것")) if r.get("물을 것")} | {q for _, q, _, _ in out}
    for p in plan_paths(root):
        for r in table_rows(section(p.read_text(encoding="utf-8"), "꼭 들을 답")):
            if r.get("물을 것") and r["물을 것"] not in listed:
                out.append(("기획", r["물을 것"], split(r.get("보기", "")), ""))
    return out


def no_code(root):
    """기획서에 '잰 값'이 있는데 그것을 만든 코드가 저장소에 없으면. 없으면 나중에 다른 값이 나온 까닭을 가릴 수 없다"""
    n = sum(p.read_text(encoding="utf-8").count("잰 값") for p in plan_paths(root))
    if n < 3:
        return 0
    code = {".js", ".mjs", ".ts", ".py", ".cs", ".gd", ".lua", ".gml", ".cpp", ".rs", ".go", ".rb"}
    kept = any(p.suffix in code for p in (root / "docs" / "balance").rglob("*"))
    tools = any(p.suffix in code and re.search(r"measure|simulat|balance|autoplay", p.stem, re.I)
                for name in ("tools", "tests", "scripts", "sim", "Assets", "src") for p in (root / name).rglob("*"))
    return 0 if kept or tools else n


def pairs(root, g):
    """지금 차수에서 달라진 기준 화면. 차수마다 처음과 마지막만 견준다."""
    have, at = pictures(root), current_phase(g["phases"])
    specs, out = [d.id for d in at[2]] if at else [], []
    for i, place, show in shots(root):
        mine = have.get(i, {})
        seen = [s for s in specs if "after" in mine.get(s, {})]
        if seen:
            name = lambda p: p and p.relative_to(root / "docs").as_posix()  # noqa: E731
            out.append(dict(id=i, place=place, show=show, ref=name(mine.get("ref")), before=name(before(mine, seen[0])),
                            after=name(mine[seen[-1]]["after"]), spec=seen[-1]))
    return out


def unassigned(root, docs, text):
    """지금 차수에 만들기로 했지만 맡은 명세서가 없는 것. 재미 관문을 지나지 않았으면 세지 않는다."""
    at, modules = current_phase(phases(docs, text)), plan_modules(root)
    if not at or any(later_items(t) for t in modules.values()):
        return []
    return [n for _, n, _ in missing(root, at[0], modules, docs)[0]]


def gather(root):
    docs = load_docs(root)
    dev = [d for d in docs if d.kind == "개발"]
    begun = [d for d in dev if d.state not in ("작업 전", "작성 중", PLANNED)]
    made = [d for d in begun if d.state not in ("진행 중", "작업 중")]  # 만드는 중인 것은 아직 해 볼 수 없다
    status = root / "docs" / "STATUS.md"
    text = status.read_text(encoding="utf-8") if status.exists() else ""
    waiting, found = field(text, "사용자의 결정"), phases(docs, text)
    shut = {d.id for name, _, specs in found if closed(text, name) for d in specs}  # 닫은 차수의 빈칸은 다시 묻지 않는다
    must = [(at, q, c) for at, q, c, answer in must_ask(root, text, dev) if not answer]
    mine = {q for _, q, _ in must}
    return dict(
        text=text, docs=docs, dev=dev, asks=[q for q in questions(text) if not q[2] and q[0] not in mine],
        must=must, shut=[name for name, _, specs in found if specs and closed(text, name)], sim=no_code(root),
        mine=[(d, d.tests("나")) for d in made if d.tests("나") and d.id not in shut],
        dropped=sum(q not in mine for d in made if d.id in shut for q, _ in d.tests("나")),
        unseen=unseen(dev, pictures(root)), requests=finished_requests(docs), versions=versions(root),
        ai=[(d, d.tests("AI")) for d in made if d.tests("AI")],
        bugs=[(d, d.bugs() + d.ugly()) for d in docs if d.bugs() or d.ugly()],
        recheck=[d for d in docs if d.state.startswith("재확인")],
        values=[(d, d.ai_values()) for d in begun if d.ai_values()],
        waiting="" if waiting in ("", "없음", "-") else waiting,
        phases=found, lost=unassigned(root, docs, text), softened=since_approval(root), how=field(text, "결정 방식"),
        later=[c for c, t in plan_modules(root).items() if c in later_items(t)],
    )


def auto_block(g):
    out = [START, "", "## 문서별 상태", ""]
    old = [(name, [d for d in specs if d.state == DONE]) for name, _, specs in g["phases"] if closed(g["text"], name)]
    for name, specs in old:  # 닫은 차수는 한 줄로. 이어받는 AI가 읽을 것은 지금 차수다
        if specs:
            out.append(f"- {name}: 완료 {len(specs)}개 ({specs[0].id}~{specs[-1].id[-3:]})")
    folded = {d.id for _, specs in old for d in specs}
    out += [""] * bool(folded) + ["| 문서 | 제목 | 상태 | 기획 | 앞서 끝나야 할 것 |", "|---|---|---|---|---|"]
    for d in (d for d in g["dev"] if d.id not in folded):
        out.append(f"| {d.id} | {d.title} | {d.state} | {', '.join(d.codes)} | {d.after} |")
    for kind in ("아트", "사운드"):
        group = [d for d in g["docs"] if d.kind == kind]
        states = {}
        for d in group:
            states.setdefault(d.state, []).append(d.id)
        if group:
            out.append(f"\n{kind} 요청서: " + " / ".join(f"{s} {', '.join(i)}" for s, i in states.items()))
    out += ["", "## 테스트 필요", ""]
    out += [f"- 사용자, 꼭 들을 답: {q}" for at, q, _ in g["must"] if at not in {d.id for d, _ in g["mine"]}]
    out += [f"- 사용자, 모아서 물을 것: {q}" for q, _, _ in g["asks"]]
    if g["mine"]:
        last, rest = g["mine"][-1], g["mine"][:-1]
        out.append(f"- 사용자, {last[0].id}: " + " / ".join(t for t, _ in last[1][:3])
                   + (f" / 그 밖에 {len(last[1]) - 3}개" if len(last[1]) > 3 else ""))
        if rest:
            out.append("- 사용자, 밀린 것: " + ", ".join(f"{d.id} {len(t)}개" for d, t in rest) + " (`status.py --판`에서 봄)")
    out += [f"- AI, {d.id}: " + " / ".join(x for x, _ in t) for d, t in g["ai"]]
    out += [f"- AI, {d.id}: 그림으로 보지 않은 화면 {', '.join(v)}" for d, v in g["unseen"]]
    if not (g["mine"] or g["ai"] or g["asks"] or g["unseen"] or g["must"]):
        out.append("- 없음")
    out += ["", "## 디버깅 필요", ""]
    out += [f"- {d.id}: {b}" for d, bugs in g["bugs"] for b in bugs] or ["- 없음"]
    if g["recheck"]:
        out += ["", "## 재확인 필요", "", *[f"- {d.id} {d.title}" for d in g["recheck"]]]
    return "\n".join([*out, "", END])


def write_status(root, g):
    path, text = root / "docs" / "STATUS.md", g["text"]
    if not text:
        return "docs/STATUS.md가 없음. init.py로 만들기"
    block = auto_block(g)
    if START in text and END in text:
        new = text[:text.index(START)] + block + text[text.index(END) + len(END):]
    else:
        return "STATUS에 자동 칸이 없어 고치지 않음. `status.py --옮기기`로 손으로 적던 칸을 자동 칸으로 바꾸기"
    if new != text:
        path.write_text(new, encoding="utf-8")
        return "STATUS의 자동 칸을 고침"
    return "STATUS는 이미 최신"


def move_status(root, g):
    """손으로 적던 옛 칸을 빼고 자동 칸을 넣는다. 뺀 글은 버리지 않는다."""
    path, text = root / "docs" / "STATUS.md", g["text"]
    if not text or START in text:
        return "옮길 것이 없음"
    parts = re.split(r"(?m)^(?=## )", text)
    old = [i for i, x in enumerate(parts) if x[3:].split("\n")[0].strip().startswith(OLD)]
    keep = [x for i, x in enumerate(parts) if i not in old]
    at = old[0] if old else len(keep)
    archive = root / "docs" / "archive" / "status-old.md"
    archive.parent.mkdir(parents=True, exist_ok=True)
    head = archive.read_text(encoding="utf-8") if archive.exists() else "# STATUS의 옛 글\n"
    archive.write_text(f"{head}\n(옮긴 날: {date.today().isoformat()})\n\n" + "".join(parts[i] for i in old), encoding="utf-8")
    g["text"] = "".join(keep[:at]).rstrip() + f"\n\n{START}\n{END}\n\n" + "".join(keep[at:])
    path.write_text(g["text"], encoding="utf-8")
    return f"옛 칸 {len(old)}개를 docs/archive/status-old.md로 옮기고 자동 칸을 넣음. 그 글에만 있는 내용이 있으면 '기다리는 것'에 옮기기"


def close_requests(g):
    for d, users in g["requests"]:
        text = re.sub(r"(?m)^상태:.*$", f"상태: 완료 ({', '.join(u.id for u in users)}에서 만듦)", d.text, count=1)
        d.path.write_text(text, encoding="utf-8")
    return f"요청서 {len(g['requests'])}장의 상태를 완료로 맞춤"


def summary(g):
    done = sum(d.state == DONE for d in g["dev"])
    out = [f"명세서 {done}/{len(g['dev'])} 완료"]
    at = current_phase(g["phases"])
    if at:
        name, goal, specs = at
        left = [d.id for d in specs if d.state != DONE]
        out[0] = (f"{name}: {len(specs)}개 가운데 {len(specs) - len(left)}개 완료, 마지막은 {specs[-1].id}" if left or g["lost"] else
                  f"{name}: {len(specs)}개를 모두 만듦. 처음부터 끝까지 해 보고 '{goal or '끝난 모습'}'인지 확인할 차례")
        if closed(g["text"], name) and not left:
            out[0] = f"{name}: 끝남 (명세서 {len(specs)}개). 다음 차수는 만들기 전에 전체 목록부터 (`guide/handoff.md`의 '차수를 시작할 때')"
        elif g["lost"]:
            out.append(f"아직 명세서가 없는 것 {len(g['lost'])}개라 마지막 번호가 늘어남 (`spec.py --차수`): " + ", ".join(g["lost"][:5])
                       + (" 등" if len(g["lost"]) > 5 else ""))
        before = [d.id for d in g["dev"] if d.state != DONE and d not in specs]
        if before:
            out.append(f"다른 차수에 남은 것: {', '.join(before)}")
    now, nxt = field(g["text"], "진행 중"), field(g["text"], "다음에 할 일 1개")
    if now and now != "없음":
        out.append(f"진행 중: {now}")
    if nxt:
        out.append(f"다음: {nxt}")
    if g["how"] and not g["how"].startswith("묻기"):
        out.append(f"결정 방식: {g['how']}")
    if g["softened"]:
        out.append(f"승인한 뒤 설명을 고친 기법 {len(g['softened'])}개 (차수 끝에 `impact.py --승인뒤`로 보여 주기): "
                   + ", ".join(dict.fromkeys(n for _, n, _, _ in g["softened"])))
    if g["waiting"]:
        out.append(f"사용자가 정할 것: {g['waiting']}")
    if g["later"]:
        out.append(f"재미 관문 뒤에 정할 모듈 {len(g['later'])}개: {', '.join(g['later'])}")
    if g["unseen"]:
        out.append(f"그림으로 보지 않고 끝낸 명세서 {len(g['unseen'])}개 (`look.py`): " + ", ".join(d.id for d, _ in g["unseen"]))
    if g["requests"]:
        out.append(f"만들었는데 상태가 그대로인 요청서 {len(g['requests'])}장 (`--요청서`로 맞춤)")
    count = lambda k: sum(len(t) for _, t in g[k])  # noqa: E731
    old = sum(len(t) for d, t in g["mine"] if d.state == DONE)
    if old:
        out.append(f"완료했지만 느낀 점이 빈 칸 {old}개. 하나씩 묻지 말고 5개까지 골라 STATUS의 '모아서 물을 것'으로")
    if g["must"]:
        what = " / ".join(q if len(q) < 40 else q[:38] + "…" for _, q, _ in g["must"][:5])
        out.append(f"꼭 들을 답 {len(g['must'])}개가 비었음" + (f" ({', '.join(g['shut'])}를 답 없이 닫음)" if g["shut"] else "") + f": {what}. "
                   + ("지금 보기를 붙여 묻기. 넘어가기로 하면 답 칸에 '답 없이 넘어감 (날짜)'" if g["shut"] else "듣기 전에는 차수를 닫지 않기"))
        if [q for at, q, c in g["must"] if at != "기획" and not c]:
            out.append("꼭 들을 답에 보기가 없음. 글로 묻으면 비어서 돌아오므로 고를 것을 붙이기")
        if any(at == "기획" for at, _, _ in g["must"]):
            out.append("기획의 '꼭 들을 답'을 STATUS의 '모아서 물을 것'에 옮기고 '꼭' 칸에 O 적기")
    if g["sim"]:
        out.append(f"기획서의 '잰 값' {g['sim']}곳을 만든 코드가 저장소에 없음. 숫자를 맞춘 코드를 docs/balance/sim/에 넣기 (`guide/measure.md`)")
    if g["dropped"]:
        out.append(f"닫은 차수의 빈 느낌 칸 {g['dropped']}개는 다시 묻지 않음")
    if g["asks"]:
        out.append(f"차수 끝에 모아서 물을 것 {len(g['asks'])}개" + (" (5개까지로 줄이기)" if len(g["asks"]) > 5 else ""))
    out.append(f"사용자가 해 볼 것 {count('mine') - old}개 / AI가 잴 것 {count('ai')}개 / 디버깅 {count('bugs')}개"
               f" / AI가 넣은 값 {count('values')}개")
    return "\n".join([*g["versions"], *out])


def light(root, text):
    """가벼운 연결의 요약. 문서는 원래 것이므로 고치지 않는다"""
    todo = [r for r in table_rows(section(text, "이번에 할 것")) if r.get("할 것")]
    left = [r for r in todo if not r.get("상태", "").startswith(DONE)]
    design, now, stop = field(text, "지금 설계"), field(text, "진행 중"), field(text, "멈추는 곳")
    blank = lambda x: not x or x.startswith("(")  # noqa: E731
    out = [f"가벼운 연결: 할 것 {len(todo)}개 가운데 {len(todo) - len(left)}개 완료" if todo else "가벼운 연결: '이번에 할 것'이 비었음"]
    out.append("지금 설계가 비었음. 이번에 만드는 문서를 적기" if blank(design) else f"지금 설계: {design}")
    if now and now != "없음":
        out.append(f"진행 중: {now}")
    tries = [r["할 것"] for r in left if r.get("상태", "").startswith("테스트 필요")]
    make = [r for r in left if r["할 것"] not in tries]
    if tries:
        out.append(f"사용자가 해 볼 것: {', '.join(tries)}" + ("" if blank(stop) else f" / 멈추는 곳: {stop}"))
    if make:
        how = make[0].get("확인하는 방법")
        out.append(f"다음: {make[0]['할 것']}" + (f" (확인: {how})" if how else "") + (". 멈추는 곳이면 답을 들은 뒤에" if tries else ""))
    elif todo and not tries:
        out.append("모두 만듦. 해 보고 다음에 할 것을 정할 차례")
    if todo and blank(stop):
        out.append("'멈추는 곳'이 비었음. 사용자가 해 볼 곳을 하나 정하기")
    named = {n for r in table_rows(section(text, "이 게임의 문서")) for n in re.findall(r"[^\s`|,]+\.\w{2,4}", r.get("문서", ""))}
    named |= set(re.findall(r"docs/[^\s,`)]+\.md", "" if blank(design) else design))
    lost = sorted(n for n in named if not (root / n).exists())
    if lost:
        out.append(f"적혀 있지만 없는 문서: {', '.join(lost)}")
    if field(text, "사용자의 결정") not in ("", "없음", "-"):
        out.append(f"사용자가 정할 것: {field(text, '사용자의 결정')}")
    if link(root)[1] == "켬":
        out += [f"잠김: {x}" for x in light_reasons(root)]
    asks = [q for q in questions(text) if not q[2]]
    count = lambda name: len([x for x in re.findall(r"(?m)^- (.+)$", section(text, name)) if x.strip() != "없음"])  # noqa: E731
    out.append(f"모아서 물을 것 {len(asks)}개" + (" (5개까지로 줄이기)" if len(asks) > 5 else "") + f" / 테스트 필요 {count('테스트 필요')}개 / 디버깅 필요 {count('디버깅 필요')}개")
    return "\n".join([*versions(root), *out])


def lock_note(root):
    """전부 연결했지만 잠금이 꺼져 있을 때"""
    if link(root) != ("전부", "끔"):
        return ""
    from gate import lock_reasons
    return ("기획을 옮기는 중이라 잠금이 꺼져 있음. 승인받기 전에는 게임 파일을 고치지 않기" if lock_reasons(root) else
            "기획이 승인됨. `init.py . --잠금 켬`으로 잠금 켜기")


def board(root, g):
    title = re.sub(r"^진행 현황:\s*", "", next((m for m in re.findall(r"^# (.*)$", g["text"], flags=re.M)), root.name))
    steps = [dict(name=n, goal=goal, state=f"{len(s)}개 가운데 {sum(d.state == DONE for d in s)}개 완료, 마지막 {s[-1].id}"
                  if s else "목록을 아직 만들지 않음") for n, goal, s in g["phases"]]
    data = dict(
        title=title, made=date.today().isoformat(), now=field(g["text"], "진행 중"),
        next=field(g["text"], "다음에 할 일 1개"), waiting=g["waiting"], phases=steps,
        looks=pairs(root, g), asks=[dict(what=q, choices=c or ["그렇다", "아니다", "모르겠다"], must=k) for q, c, k in
                                    [(q, c, True) for at, q, c in g["must"] if at in ("STATUS", "기획")] + [(q, c, False) for q, c, _ in g["asks"]]],
        tests=[dict(id=d.id, title=d.title, items=[dict(what=a, how=b) for a, b in t]) for d, t in reversed(g["mine"])],
        ai=[dict(id=d.id, items=[a for a, _ in t]) for d, t in g["ai"]],
        bugs=[dict(id=d.id, items=b) for d, b in g["bugs"]],
        values=[dict(id=d.id, title=d.title, items=[dict(name=a, value=b) for a, b in v]) for d, v in reversed(g["values"])],
        docs=[dict(id=d.id, title=d.title, state=d.state, kind=d.kind, codes=d.codes) for d in g["docs"]],
    )
    page = (SKILL / "templates" / "board.html").read_text(encoding="utf-8")
    blob = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    path = root / "docs" / "board.html"
    path.write_text(page.replace("__DATA__", blob), encoding="utf-8")
    return path


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("root", nargs="?", default=None, help="저장소 폴더 (기본: 지금 폴더의 저장소)")
    p.add_argument("--보기", dest="view", action="store_true")
    p.add_argument("--판", dest="board", action="store_true")
    p.add_argument("--요청서", dest="requests", action="store_true")
    p.add_argument("--옮기기", dest="move", action="store_true")
    a = p.parse_args()
    root = Path(a.root).resolve() if a.root else find_root()
    g = gather(root)
    if link(root)[0] == "가볍게" and not g["docs"]:
        print(light(root, g["text"]))
        if a.board:
            print("현황판은 전부 연결했을 때만 만듦")
        return 0
    if not g["docs"] and not g["text"]:
        print("docs/에 명세서와 STATUS가 없음", file=sys.stderr)
        return 2
    for wanted, work in ((a.move, lambda: move_status(root, g)), (a.requests, lambda: close_requests(g))):
        if wanted and not a.view:
            print(work())
            g = gather(root)
    if not a.view:
        print(write_status(root, g))
    print(summary(g))
    if lock_note(root):
        print(lock_note(root))
    if a.board:
        print(f"현황판: {board(root, g)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
