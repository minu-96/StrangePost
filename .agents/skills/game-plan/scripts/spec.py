#!/usr/bin/env python3
"""개발 명세서에 빈칸이 없는지, 기획의 기법이 빠지지 않았는지 검사한다.

  spec.py DEV-003          명세서 하나 (번호나 파일). 여러 개도 됨
  spec.py --차수 [2차]       그 차수의 전체 목록, 모아서 물을 것, AI가 고른 것, 맡은 명세서가 없는 기법
  spec.py --대입            모듈의 기법 가운데 기획서에 넣지도, 뺀 이유를 적지도 않은 것
  spec.py --누락 [차수]     기획의 기법 가운데 어느 명세서에도 없는 것 (기본: 1차)
  spec.py --어긋남          이름은 같은데 값이 다른 조정값 (기획의 모듈끼리, 기획과 명세서)
재미 관문 뒤로 미룬 모듈(상태 '나중')은 --대입과 --누락에서 빼고 몇 개인지만 알린다
종료 코드: 0 이상 없음, 1 시작하기 전에 물어야 할 것이 있음
"""
import argparse
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import toc  # noqa: E402
from check import later_items  # noqa: E402
from docs import (DONE, EMPTY, PLANNED, Doc, current_phase, field, find_root, load_docs, phases, plan_modules,  # noqa: E402
                  section, sections, shots, table_rows)

VAGUE = re.compile(r"적당|적절|자연스럽|알맞|어느 정도|느낌 있게|예쁘|멋지|등등|추후|나중에 정")
OPEN = re.compile(r"\[제안\]|미정|TBD|\(\s*\)|\?\?")
COMMIT = re.compile(r"`?(feat|fix|docs|chore|refactor|perf|test|style|build)(\([^)]*\))?: .*[가-힣]")
FILE = re.compile(r"[\w/.-]+\.[A-Za-z][A-Za-z0-9]{0,9}\b|[\w-]+/[\w/-]+|(?:씬|스크립트|프리팹|파일|규칙|화면|자료|규칙서의 절|카드 표): *\S")
NEEDED = ("목적", "동작", "대상", "조정값", "작업 단계", "테스트 필요")


def filled(r, *names):
    return [n for n in names if n in r and r[n] in EMPTY - {"없음"}]


def check_look(d, views):
    """보이거나 들리는 것을 만들 때 견줄 것과 맞는 모습이 적혀 있는지"""
    warn, made = [], [x for x in re.split(r"[,·]", field(d.text, "제작 기법")) if x.strip() and not x.strip().startswith(("(", "없음"))]
    if d.views is None:
        warn.append("'보는 화면:'이 없음. 달라지는 기준 화면의 번호를 적거나, 보이고 들리는 것이 그대로면 '없음' (guide/look.md)")
    elif made and not d.views:
        warn.append("제작 기법이 있는데 '보는 화면'이 '없음'. 무엇이 달라 보이는지 볼 기준 화면을 적기")
    elif d.views and not views:
        warn.append("기준 화면 표가 없음. docs/style-guide.md의 '기준 화면'에 3~5개를 적기")
    else:
        warn += [f"기준 화면 표에 없는 번호: {v}" for v in d.views if v not in {i for i, _, _ in views}]
    if (made or d.views) and not any(r.get("기법") for r in d.rows("만드는 법")):
        warn.append("'만드는 법'이 비었음. 시작값과 맞는 모습이 없으면 AI가 제일 흔한 모양으로 만듦")
    return warn


def check_spec(d, modules, states, views=()):
    ask, warn = [], []
    ask += [f"{what}" + (f" (막히는 것: {why})" if why else "") for what, why, answer, _ in d.choices() if not answer]
    if d.state == PLANNED:
        if not section(d.text, "목적").strip():
            ask.append("목적이 비었음")
        if not d.codes:
            ask.append("기획 코드가 없음")
        return ask, [*warn, "아직 '예정'. 만들 차례가 오면 나머지 칸을 채우고 상태를 '작업 전'으로"]
    have = [t for _, t, _ in sections(d.text)]
    ask += [f"'{n}' 절이 없음" for n in NEEDED if not any(t.startswith(n) for t in have)]
    if not section(d.text, "목적").strip():
        ask.append("목적이 비었음")
    if not d.codes:
        ask.append("기획 코드가 없음")
    ask += [f"기획에 없는 코드: {c}" for c in d.codes if modules and c not in modules]
    ask += [f"재미 관문 뒤로 미룬 {c}을(를) 이 명세서가 씀. 먼저 정할 것: {', '.join(later_items(modules[c])[c])}"
            for c in dict.fromkeys(d.codes) if c in later_items(modules.get(c, ""))]

    moves = d.rows("동작")
    if not moves:
        ask.append("동작이 하나도 없음")
    for r in moves:
        for n in filled(r, "언제", "처리", "결과"):
            ask.append(f"동작 '{next(iter(r.values())) or '(빈칸)'}'의 '{n}'이(가) 비었음")
    for r in d.rows("조정값"):
        name = r.get("이름", "")
        if name:
            ask += [f"조정값 '{name}'의 '{n}'이(가) 비었음" for n in filled(r, "시작값", "바꾸는 곳") if n == "시작값"]
            warn += [f"조정값 '{name}'을(를) 바꾸는 곳이 없음" for n in filled(r, "바꾸는 곳")]
    for r in d.rows("만드는 법"):
        name = r.get("기법", "")
        if name:
            ask += [f"만드는 법 '{name}'의 '{n}'이(가) 비었음" for n in filled(r, "대상", "방법", "시작값", "맞는 모습")]

    before_tests = re.split(r"^## (?:만든 것|테스트 필요)", d.text, flags=re.M)[0]
    for line in before_tests.splitlines():
        short = re.sub(r"\s+", " ", line.strip("|- "))[:70]
        if OPEN.search(line) and not line.startswith("#"):
            ask.append(f"아직 정하지 않은 것: {short}")
        elif VAGUE.search(line) and not line.startswith(("#", ">")):
            warn.append(f"만드는 AI마다 다르게 읽을 말: {short}")

    if len(before_tests) > 6000:
        warn.append(f"명세서가 {len(before_tests)}자. 만들 AI가 읽을 것만 남기거나 둘로 나누기 (보통 2천~5천 자)")
    target = section(d.text, "대상")
    if target.strip() and not FILE.search(target):
        warn.append("대상에 고칠 파일이나 씬의 이름이 없음")
    if "건드리지 말 것" not in target:
        warn.append("'건드리지 말 것'이 없음")
    if not COMMIT.search(d.text):
        warn.append("커밋 메시지가 없거나 '종류: 한국어 설명' 꼴이 아님")
    tests = [r for r in d.rows("테스트 필요") if r.get("확인할 것")]
    mine = [r for r in tests if r.get("누가", "나").startswith("나")]
    if not tests:
        ask.append("테스트할 것이 하나도 없음")
    if mine and not d.stop:
        warn.append(f"멈추지 않는 명세서인데 사용자에게 묻는 것이 {len(mine)}개. AI가 재거나 그림으로 볼 것으로 바꾸고, "
                    "느껴야 아는 것은 STATUS의 '모아서 물을 것'으로 (차수에 5개까지)")
    elif len(mine) > 3:
        warn.append(f"사용자가 해 볼 것이 {len(mine)}개. 꼭 필요한 3개만 남기고 AI가 잴 수 있는 것은 AI로")
    if d.state != DONE:
        warn += check_look(d, views)
    for other in re.findall(r"DEV-\d{3}", d.after):
        if states.get(other, DONE) != DONE:
            warn.append(f"앞서 끝나야 할 {other}이(가) '{states[other]}'")
    return ask, warn


def spread(root, phase, names):
    """docs/coverage.md에서 (이 차수에 만들 것인데 명세서 번호가 없는 [(모듈, 이름)], 표에 있는 이름들)

    표의 칸은 '프레이밍(21)<br>움직임(13 풀)'처럼 쓴다. 괄호에 번호가 없으면 아직 맡은 명세서가 없는 것이다.
    """
    path, waiting, known = root / "docs" / "coverage.md", [], set()
    bare = lambda x: re.sub(r"\s*\([^)]*\)", "", x).strip(" *")  # noqa: E731
    for r in table_rows(path.read_text(encoding="utf-8")) if path.exists() else []:
        code = (re.findall(r"[A-Z]{3,}-\d\d", next(iter(r.values()), "")) or [""])[0]
        for column, text in list(r.items())[1:]:
            parts = [q for x in re.split(r"<br */?>", text) for q in ([x] if bare(x) in names else re.split(r",(?![^(]*\))", x))]
            for item in parts:
                if not bare(item) or bare(item) == "-":
                    continue
                known.add(bare(item))
                if column.startswith(phase) and not re.search(r"\([^)]*\d", item):
                    waiting.append((code, bare(item)))
        if phase in r.get("어디서", "") and "DEV-" not in r["어디서"]:
            waiting.append((code, r.get("만들 것", "")))
    return waiting, known


def missing(root, phase, modules, docs):
    """([(모듈, 기법, 차수)], 기법 수). 명세서의 '맡은 기법'에도 docs/coverage.md의 번호에도 없는 것"""
    names = {re.sub(r"\s*\([^)]*\)", "", r["기법"]).strip() for t in modules.values() for r in table_rows(t) if r.get("기법")}
    waiting, known = spread(root, phase, names)
    docs = [d for d in docs if d.phase in ("", phase)]
    given = "\n".join(section(d.text, "맡은 기법") + "\n" + "\n".join(
        re.findall(r"^맡은 기법:.*$", d.text, flags=re.M)) for d in docs if d.kind == "개발")
    given = re.sub(r"\s*\([^)]*\)", "", given)
    named = lambda name: re.search(  # noqa: E731
        rf"(?:^|[|,/>:]) *{re.escape(name)} *(?:$|[|,/<])", given, flags=re.M)
    data = toc.Data()
    given_as = lambda code, name: any(named(x) for x in data.spellings(code, name))  # noqa: E731
    out, total = [(c, n, phase) for c, n in waiting if not given_as(c, n)], 0
    for code, text in modules.items():
        for r in table_rows(text):
            name = re.sub(r"\s*\([^)]*\)", "", r.get("기법") or r.get("제작 기법") or "").strip()
            if not name:
                continue
            total += 1
            order = r.get("개발 순서", "")
            if not known & data.spellings(code, name) and not given_as(code, name) and (not order or phase in order):
                out.append((code, name, order))
    return out, total


def unplanned(modules):
    """[(모듈, 아예 없는 기법, 이름만 있는 기법)]"""
    data, out = toc.Data(), []
    for code, text in modules.items():
        if code not in data.modules:
            continue
        filled_rows = {}
        for r in table_rows(text):
            if r.get("기법"):
                cells = list(r.values())[1:]
                filled_rows[r["기법"]] = any(cells)
        lost = [t for t in data.techniques(code) if not any(x in text for x in data.spellings(code, t))]
        blank = [t for t, ok in filled_rows.items() if not ok]
        if lost or blank:
            out.append((code, lost, blank))
    return out


def same(a, b):
    """한쪽이 더 자세히 적은 것과 단위 표기 차이는 같은 값으로 본다."""
    one, two = (set(re.findall(r"\d+(?:\.\d+)?", x)) for x in (a, b))
    return (one <= two or two <= one) if one and two else re.sub(r"\s", "", a) == re.sub(r"\s", "", b)


def clash(modules, docs):
    """[(이름, {값: [곳]})]. 같은 이름의 조정값이 서로 다른 것"""
    seen = {}

    def add(name, value, where):
        value = re.sub(r"\s*\((?:AI가 넣은|근거|계산)[^)]*\)|`", "", value).strip()
        if name and value not in EMPTY:
            seen.setdefault(re.sub(r"\s+|`", "", name), {}).setdefault(value, []).append(where)
    for code, text in modules.items():
        for r in table_rows(text):
            if r.get("상태") == "조정값":
                add(r.get("항목", ""), r.get("내용", ""), code)
    for d in docs:
        if d.kind == "개발":
            for r in d.rows("조정값"):
                add(r.get("이름", ""), r.get("시작값", ""), d.id)
    return [(n, v) for n, v in seen.items() if any(not same(a, b) for a in v for b in v)]


def show_phase(root, name, modules, docs):
    status = root / "docs" / "STATUS.md"
    found = phases(docs, status.read_text(encoding="utf-8") if status.exists() else "")
    one = next((x for x in found if x[0] == name), None) if name else current_phase(found)
    if not one:
        print(f"{name or '차수'}의 명세서를 찾지 못함. 명세서에 '차수: 2차'를 적거나 STATUS의 차수 표에 번호를 적기", file=sys.stderr)
        return 2
    name, goal, specs = one
    print(f"{name}: 명세서 {len(specs)}개" + (f", 마지막 {specs[-1].id}" if specs else "")
          + f", 완료 {sum(d.state == DONE for d in specs)}개" + (f". 끝난 모습: {goal}" if goal else ""))
    for d in specs:
        print(f"- {d.id} {d.title} ({d.state})" + (f" ← 멈추고 해 볼 것: {d.stop}" if d.stop else ""))
    todo = [d for d in specs if d.state != DONE]
    asks = [(d.id, what, why) for d in todo for what, why, answer, _ in d.choices() if not answer]
    print(f"\n모아서 한 번에 물을 것 {len(asks)}개")
    for i, (at, what, why) in enumerate(asks, 1):
        print(f"{i}. {what} ({at})" + (f"\n   막히는 것: {why}" if why else ""))
    mine = [(d.id, what, answer) for d in specs for what, _, answer, who in d.choices() if answer and who.startswith("AI")]
    if mine:
        print(f"\nAI가 고른 것 {len(mine)}개 (사용자에게 목록으로 보여 줄 것)")
        for at, what, answer in mine:
            print(f"- {what}: {answer} ({at})")
    lost = missing(root, name, {c: t for c, t in modules.items() if c not in later_items(t)}, docs)[0]
    print(f"\n{name}에 만들기로 했지만 맡은 명세서가 없는 것 {len(lost)}개")
    for code in dict.fromkeys(c for c, _, _ in lost):
        print(f"- {code}: " + ", ".join(n for c, n, _ in lost if c == code))
    return 1 if asks or lost else 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("specs", nargs="*")
    p.add_argument("--누락", dest="missing", nargs="?", const="1차", metavar="차수")
    p.add_argument("--차수", dest="phase", nargs="?", const="", metavar="차수")
    p.add_argument("--대입", dest="unplanned", action="store_true")
    p.add_argument("--어긋남", dest="clash", action="store_true")
    a = p.parse_args()
    root = find_root(Path(a.specs[0]).parent if a.specs and Path(a.specs[0]).exists() else ".")
    docs, modules = load_docs(root), plan_modules(root)
    if a.phase is not None:
        return show_phase(root, a.phase, modules, docs)
    if a.clash:
        found = clash(modules, docs)
        print(f"이름은 같은데 값이 다른 조정값 {len(found)}개" + (". 어느 쪽이 맞는지 정하고 모두 고치기" if found else ""))
        for name, values in found:
            print(f"- {name}: " + " / ".join(f"{v} ({', '.join(w)})" for v, w in values.items()))
        return 1 if found else 0
    if a.missing or a.unplanned:
        later = [c for c, text in modules.items() if c in later_items(text)]
        modules = {c: t for c, t in modules.items() if c not in later}
        if later:
            print(f"재미 관문 뒤로 미룬 모듈 {len(later)}개는 뺌: {', '.join(later)}")

    if a.unplanned:
        if not modules:
            print("기획서가 없음 (docs/plan.md 또는 docs/design/)", file=sys.stderr)
            return 2
        found = unplanned(modules)
        print(f"모듈 {len(modules)}개 가운데 대입이 덜 된 것 {len(found)}개. 넣거나 '해당 없는 기법과 이유'에 적기")
        for code, lost, blank in found:
            print(f"- {code}: " + " / ".join(x for x in (
                f"없음: {', '.join(lost)}" if lost else "", f"빈칸: {', '.join(blank)}" if blank else "") if x))
        return 1 if found else 0

    if a.missing:
        lost, total = missing(root, a.missing, modules, docs)
        if not total:
            print("기획에서 기법 표를 찾지 못함", file=sys.stderr)
            return 2
        print(f"기획의 기법 {total}개 가운데 {a.missing}에 맡은 명세서가 없는 것 {len(lost)}개")
        for code in dict.fromkeys(c for c, _, _ in lost):
            print(f"- {code}: " + ", ".join(n if o else f"{n}(차수가 안 적힘)" for c, n, o in lost if c == code))
        return 1 if lost else 0

    if not a.specs:
        p.print_help()
        return 2
    states = {d.id: d.state for d in docs}
    views = shots(root)
    bad = False
    for want in a.specs:
        path = Path(want)
        d = Doc(path, "개발") if path.exists() else next((x for x in docs if x.id == want), None)
        if d is None:
            print(f"{want}: 없음", file=sys.stderr)
            return 2
        ask, warn = check_spec(d, modules, states, views)
        bad |= bool(ask)
        print(f"{'물어볼 것 있음' if ask else '시작해도 됨'}  {d.id} {d.title}")
        for label, items in (("정하기", ask), ("살피기", warn)):
            for x in dict.fromkeys(items):
                print(f"  - [{label}] {x}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
