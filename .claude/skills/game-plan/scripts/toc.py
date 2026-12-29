#!/usr/bin/env python3
"""게임에 맞는 목차 초안과 기획서 뼈대를 만들고, 필요한 모듈과 카드만 꺼내 보여 준다.

  toc.py --모양 판 --장르 덱빌딩로그라이크 --규모 소형 --방향 전략 --목적 상용 \\
         --플랫폼 PC --시점 고정화면 --진행 턴제 --인원 혼자      목차 초안
  toc.py (같은 옵션) --기획서 docs/plan.md --제목 "이름"          빈칸이 채워질 기획서 뼈대 (폴더를 주면 모듈마다 한 파일)
      핵심과 시험판에 꼭 필요한 모듈은 '미정', 나머지는 '나중'(재미 관문 뒤에 정함)으로 만든다.
      --먼저 TELL-04  시험판에 필요해서 지금 정할 모듈.  --한번에  미루지 않고 전부 지금
  toc.py --모듈 PLAY-05 RISK-06        모듈 본문만 보기
  toc.py --표 시점 3인칭               목차 조립표에서 필요한 줄만 보기 (이름을 빼면 표 전체)
  toc.py --장르카드 타이쿤 / --모양카드 판   카드만 보기
  toc.py --목록                        고를 수 있는 것
  toc.py --점검                        표와 장 파일이 맞는지
"""
import argparse
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import docs  # noqa: E402,F401  (글자 인코딩 설정)

DIR = Path(__file__).resolve().parent.parent / "modules"
INDEX = DIR / "index.md"
CODE = re.compile(r"^[A-Z]+-\d\d$")
CORE = 3  # 이 점수부터 핵심
BASE = {"FEEL-01", "PLAY-02"}  # 느낌과 규칙은 모든 모듈의 기준이라 상한과 관계없이 핵심
FIRST = ("PLAY-01", "PLAY-05", "MAKE-01", "MAKE-02")  # 비중과 관계없이 조작, 차례, 범위, 엔진 없이는 시험판을 만들 수 없음
WEIGHTS = ("핵심", "기본", "간단")
AXES = ("모양", "장르", "규모", "경험 방향", "목적", "플랫폼", "시점", "진행", "인원")
CARD_KEYS = {"genres.md": ("보통", "재미", "관문", "시험판", "관습", "실패", "계산"),
             "shapes.md": ("뜻", "보기", "구간이란", "시험판", "관문 질문", "1차", "2차", "3차", "순서", "먼저 볼 숫자", "흔한 실패")}


def key(s):
    return re.sub(r"[\s·\-_/]", "", s).lower()


def rows(text):
    for line in text.splitlines():
        if line.startswith("|") and not re.match(r"^\|[\s\-|:]+\|$", line):
            yield [c.strip() for c in line.strip().strip("|").split("|")]


def cards(name):
    """{이름: (다른 이름들, {항목: 내용}, 본문)}"""
    out = {}
    for block in re.split(r"^### ", (DIR / name).read_text(encoding="utf-8"), flags=re.M)[1:]:
        head, _, body = re.split(r"^## ", block, flags=re.M)[0].partition("\n")
        m = re.match(r"^(.*?)\s*(?:\((.*)\))?$", head.strip())
        names = [x.strip() for x in (m.group(2) or "").split(",") if x.strip()]
        out[m.group(1)] = (names, dict(re.findall(r"^- ([^:]+): (.*)$", body, flags=re.M)), body.strip())
    return out


class Data:
    def __init__(self):
        text = INDEX.read_text(encoding="utf-8")
        self.chapters, self.modules = [], {}
        for block in re.split(r"^### ", text, flags=re.M)[1:]:
            title = re.sub(r"\s*\(.*\)$", "", block.splitlines()[0]).strip()
            self.chapters.append(title)
            for r in rows(block.split("\n## ")[0]):
                if CODE.match(r[0]):
                    self.modules[r[0]] = dict(name=r[1], when=r[2], must=r[3], tech=r[4], chapter=title)
        parts = {s.splitlines()[0].strip(): s for s in re.split(r"^## ", text, flags=re.M)[1:]}
        self.axis = {a: {r[0]: r[1:] for r in list(rows(parts[a]))[1:]} for a in AXES}
        self.genres, self.shapes = cards("genres.md"), cards("shapes.md")
        self.olds = [r for r in rows((DIR / "old-names.md").read_text(encoding="utf-8")) if CODE.match(r[0])]  # [모듈, 예전, 지금]

    def spellings(self, code, name):
        """이 기법을 부르는 이름들. 용어의 괄호를 뺀 것과, 이름을 바꾸기 전의 것"""
        bare = re.sub(r"\s*\([^)]*\)", "", name).strip()
        pairs = [(old, new) for c, old, new in self.olds if c == code]
        return {name, bare, *(old for old, new in pairs if new == bare), *(new for old, new in pairs if old == bare)}

    def codes(self, axis, name, col=0):
        return re.findall(r"[A-Z]+-\d\d", self.axis[axis][name][col])

    def body(self, code):
        path = DIR / (code.split("-")[0].lower() + ".md")
        if not path.exists():
            return None
        m = re.search(rf"^## {code} .*?(?=^## |\Z)", path.read_text(encoding="utf-8"), flags=re.M | re.S)
        return m.group(0).rstrip() if m else None

    def techniques(self, code):
        return [r[0] for r in rows(self.body(code) or "") if len(r) == 5 and r[0] != "기법"]

    def card_of(self, name):
        for title, (others, _, _) in self.genres.items():
            if key(name) in [key(title), *map(key, others)]:
                return title
        return None

    def big_genres(self, name):
        """쓴 이름 → 목차를 만들 때 쓰는 큰 장르들"""
        title = next((g for g in self.axis["장르"] if key(g) == key(name)), None) or self.card_of(name)
        if title in self.axis["장르"]:
            return [title]
        return self.genres[title][1]["섞기"].split() if title else None


def lint(d):
    bad = []
    for axis in ("모양", "장르", "경험 방향", "목적", "플랫폼", "시점", "진행", "인원"):
        for name, cols in d.axis[axis].items():
            bad += [f"{axis} '{name}'에 없는 모듈 {c}" for c in re.findall(r"[A-Z]+-\d\d", " ".join(cols)) if c not in d.modules]
    for m, v in d.modules.items():
        if bool(d.body(m)) != (v["tech"] == "O"):
            bad.append(f"{m}: 기법 칸과 장 파일이 다름")
        names = d.techniques(m)
        bad += [f"{m}: 기법 '{n}'이(가) 두 번" for n in {n for n in names if names.count(n) > 1}]
        now = {re.sub(r"\s*\([^)]*\)", "", n).strip() for n in names}
        bad += [f"old-names.md: {m}에 '{new}'이(가) 없음" for c, _, new in d.olds if c == m and new not in now]
        bad += [f"old-names.md: {m}의 '{old}'이(가) 아직 쓰임" for c, old, _ in d.olds if c == m and old in now]
    for name, loaded in (("genres.md", d.genres), ("shapes.md", d.shapes)):
        seen = {}
        for title, (others, items, _) in loaded.items():
            bad += [f"{name}: '{title}'에 '{k}' 없음" for k in CARD_KEYS[name] if k not in items]
            for n in [title, *others]:
                if key(n) in seen:
                    bad.append(f"{name}: '{n}'이(가) '{seen[key(n)]}'에도 있음")
                seen[key(n)] = title
    for title, (_, items, _) in d.genres.items():
        bad += [f"genres.md: '{title}'의 더하기 {c}은(는) 없는 모듈" for c in items.get("더하기", "").split() if c not in d.modules]
        if title not in d.axis["장르"]:
            mix = items.get("섞기", "").split()
            bad += [f"genres.md: '{title}'의 섞기 '{g}'은(는) 큰 장르가 아님" for g in mix or ["(빈칸)"] if g not in d.axis["장르"]]
    bad += [f"큰 장르 '{g}'의 카드가 없음" for g in d.axis["장르"] if g not in d.genres]
    bad += [f"모양 '{s}'의 카드가 없음" for s in d.axis["모양"] if s not in d.shapes]
    return bad


def compose(d, pick, asked, more=(), less=()):
    """({모듈: 핵심·기본·간단·확인·제외}, 상한 때문에 핵심에서 밀린 모듈)"""
    score, order = {m: 0 for m in d.modules}, {}

    def add(codes, point):
        for c in dict.fromkeys(codes):
            score[c] += point
            order.setdefault(c, len(order))

    # 그 장르를 그 장르답게 하는 것이 같은 점수에서 앞서도록 '더하기'를 먼저 넣는다.
    # 섞은 장르는 첫 번째가 뼈대이고 나머지는 한 단계 낮다. 모두 같게 하면 어느 게임에나 있는 모듈만 남는다.
    for g in asked:
        title = d.card_of(g)
        add(d.genres[title][1].get("더하기", "").split() if title else [], 3)
    for g in asked:
        for i, big in enumerate(d.big_genres(g)):
            add(d.codes("장르", big, 0), 2 if i else 3)
    add([c for g in pick["장르"] for c in d.codes("장르", g, 1)], 1)
    for axis, point in (("모양", 3), ("경험 방향", 2)):
        for name in pick[axis]:
            add(d.codes(axis, name), point)
    for axis in ("목적", "플랫폼", "시점", "진행", "인원"):
        add([c for name in pick[axis] for c in d.codes(axis, name)], 1)
    always = {m for m, v in d.modules.items() if v["when"] == "항상"}
    drops = [set(d.codes("플랫폼", p, 1)) for p in pick["플랫폼"]]
    gone = (set.intersection(*drops) if drops else set()) - set(more) | set(less)
    ranked = sorted((m for m in d.modules if score[m] >= CORE and m not in BASE | gone),
                    key=lambda m: (-score[m], order[m]))
    limit = int(d.axis["규모"][pick["규모"][0]][-1])
    core = (BASE - gone) | set(ranked[:limit])
    return {m: "제외" if m in gone else "핵심" if m in core else "기본" if score[m] or m in always else
            "간단" if m in more else "확인" for m in d.modules}, ranked[limit:]


def chapters_in_order(d, weight):
    def cores(ch):
        return sum(v["chapter"] == ch and weight[m] == "핵심" for m, v in d.modules.items())
    middle = sorted(d.chapters[1:-1], key=lambda c: (-cores(c), d.chapters.index(c)))
    out = []
    for ch in [d.chapters[0], *middle, d.chapters[-1]]:
        picked = [m for m, v in d.modules.items() if v["chapter"] == ch and weight[m] in WEIGHTS]
        if picked:
            out.append((re.sub(r"^[0-9]+장 ", "", ch), sorted(picked, key=lambda m: WEIGHTS.index(weight[m]))))
    return out


def show(d, pick, weight, asked):
    print(" / ".join(f"{a} {', '.join(pick[a]) or '미정'}" for a in AXES))
    named = [d.card_of(g) for g in asked if d.card_of(g)]
    empty = [a for a in ("모양", "경험 방향", "목적", "플랫폼", "시점", "진행", "인원") if not pick[a]]
    if empty:
        print(f"※ 정하지 않은 것: {', '.join(empty)}. 정해지면 목차가 바뀜")
        for g in named:
            print(f"  {g}은(는) 보통 {d.genres[g][1]['보통']}. 대신 정하지 말고 물을 때 참고")
    print("\n| 장 | 모듈 | 비중 | 꼭 정할 것 |\n|---|---|---|---|")
    for title, picked in chapters_in_order(d, weight):
        for m in picked:
            print(f"| {title} | {m} {d.modules[m]['name']} | {weight[m]} | {d.modules[m]['must']} |")
    gone = [m for m in d.modules if weight[m] == "제외"]
    if gone:
        print("\n빠진 모듈 (플랫폼에 보통 없거나 --빼기로 뺀 것. 있으면 --더하기로 다시 넣기): "
              + ", ".join(f"{m} {d.modules[m]['name']}" for m in gone))
    print("\n확인할 모듈 (게임에 있으면 '간단', 없으면 '제외'와 이유)")
    for m, v in d.modules.items():
        if weight[m] == "확인":
            print(f"- {m} {v['name']}: {v['when']}")
    for s in pick["모양"]:
        c = d.shapes[s][1]
        print(f"\n모양 '{s}'\n- 구간이란: {c['구간이란']}\n- 시험판: {c['시험판']}\n- 관문 질문: {c['관문 질문']}\n- 순서: {c['순서']}")
    for g in named:
        c = d.genres[g][1]
        print(f"\n장르 '{g}'\n- 재미: {c['재미']}\n- 관문: {c['관문']}\n- 관습: {c['관습']}\n- 실패: {c['실패']}\n- 계산: {c['계산']}")


# 비중마다 적는 깊이. 기법은 모두 넣되, 적게 적은 것은 만들 차례가 왔을 때 명세서의 '만드는 법'에서 자세히 적는다.
DEPTH = {"핵심": ("어디에", "어떻게와 시작값", "느낄 것", "맞는 모습", "필요한 아트·사운드", "개발 순서"),
         "기본": ("어디에, 어떻게와 시작값", "맞는 모습", "개발 순서"),
         "간단": ("이 게임에서", "개발 순서")}


def module_part(d, m, weight, depth, state):
    must = d.modules[m]["must"]
    out = [f"## {m} {d.modules[m]['name']}", "", f"비중: {weight}", "",
           "| 항목 | 내용 | 상태 | 필수 |", "|---|---|---|---|"]
    out += [f"| {x.strip()} |  | {state} | O |" for x in ([must] if depth == "간단" else must.split(", "))]
    names = [n for n in d.techniques(m) if m != "FEEL-01" or n not in must.split(", ")]  # 느낌은 위의 칸이 곧 기법
    if names:
        cols = DEPTH[depth]
        out += ["", f"| 기법 | {' | '.join(cols)} |", "|---" * (len(cols) + 1) + "|"]
        out += [f"| {n} {'|  ' * len(cols)}|" for n in names]
    return "\n".join([*out, "", "해당 없는 기법과 이유:", ""])


def card_part(d, pick, asked, title):
    paper = pick["플랫폼"] == ["종이"]
    given = {"모양": pick["모양"], "장르": asked, "규모": pick["규모"], "경험 방향": pick["경험 방향"], "목적": pick["목적"],
             "플랫폼": pick["플랫폼"], "시점": pick["시점"], "진행": pick["진행"], "인원": pick["인원"]}
    out = [f"# {title}", "", "승인: 없음", "", "## 들은 그대로", "", "> ", "", "## 게임 카드", "",
           "| 항목 | 내용 | 상태 | 필수 |", "|---|---|---|---|", "| 한 줄 소개 |  | 미정 | O |"]
    for name, value in given.items():
        text = ", ".join(value)
        out.append(f"| {name} | {text} | {'해석' if text else '미정'} | {'X' if paper and name == '시점' else 'O'} |")
    for name, must in (("조작 장치", "X" if paper else "O"), ("플레이 시간", "O"), ("엔진이나 만드는 도구", "O"), ("버전", "O"),
                       ("만드는 사람", "X"), ("참고 게임과 다른 점", "X")):
        out.append(f"| {name} |  | 미정 | {must} |")
    return out


def tail_part(d, pick):
    s = d.shapes[pick["모양"][0]][1] if pick["모양"] else {}
    out = ["## 차수", "", "| 차수 | 끝났다고 보는 모습 |", "|---|---|"]
    out += [f"| {n} | {s.get(n, '')} |" for n in ("1차", "2차", "3차")]
    out.append("| 배포 | 다른 사람이 받아서 끝까지 할 수 있음 (내놓기로 할 때만) |")
    return [*out, "", f"재미 관문: (어느 명세서 뒤에) {s.get('관문 질문', '')}", "", "## 꼭 들을 답", "",
            "이 게임을 만드는 까닭에 답하는 물음 1~5개. 답이 없으면 차수를 닫지 않는다. 글로 묻지 않고 고르게 한다. 보기는 ` / `로 나눈다.", "",
            "| 알고 싶은 것 | 물을 것 | 보기 |", "|---|---|---|", "", "## 결정 기록", "",
            "| 날짜 | 결정 | 이유 |", "|---|---|---|", ""]


def write_plan(d, pick, asked, weight, near, target, title, first=(), all_now=False):
    small = pick["규모"] == ["미니"]
    now = {m for m in d.modules if all_now or weight[m] == "핵심" or m in FIRST or m in first}

    def part(m):
        depth = "간단" if small and weight[m] == "기본" else weight[m]
        return module_part(d, m, weight[m], depth, "미정" if m in now else "나중")
    toc = ["", "## 목차", "", "| 장 | 모듈 | 비중 |", "|---|---|---|"]
    order = chapters_in_order(d, weight)
    toc += [f"| {ch} | {m} {d.modules[m]['name']} | {weight[m]} |" for ch, ms in order for m in ms]
    toc += ["", "제외한 모듈과 이유:", ""]
    toc += [f"- {m} {v['name']}: 없음 (넣는 조건: {v['when']})" for m, v in d.modules.items() if weight[m] in ("확인", "제외")]
    if target.suffix == ".md":
        parts = [*card_part(d, pick, asked, f"기획서: {title}"), *toc, ""]
        for ch, ms in order:
            parts += [f"# {ch}", ""] + [part(m) for m in ms]
        files = {target: "\n".join([*parts, *tail_part(d, pick)])}
    else:
        files = {target.parent / "game-card.md": "\n".join([*card_part(d, pick, asked, f"게임 카드: {title}"), *toc, "", *tail_part(d, pick)])}
        for _, ms in order:
            for m in ms:
                body = part(m).replace("\n", "\n\n승인: 없음\n", 1).replace(f"## {m}", f"# {m}", 1)
                files[target / f"{m}.md"] = body + "\n## 결정 기록\n\n| 날짜 | 결정 | 이유 |\n|---|---|---|\n"
    there = [f for f in files if f.exists()]
    if there:
        print(f"이미 있어서 만들지 않음: {', '.join(map(str, there))}", file=sys.stderr)
        return 2
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    used = [m for _, ms in order for m in ms]
    count = lambda ms: sum(len(d.techniques(m)) for m in ms)  # noqa: E731
    early, late = [m for m in used if m in now], [m for m in used if m not in now]
    print(f"만듦: {target} (파일 {len(files)}개)\n"
          f"지금: 모듈 {len(early)}개, 정할 것 {sum(t.count('| 미정 | O |') for t in files.values())}개, 대입할 기법 {count(early)}개")
    if late:
        print(f"재미 관문 뒤: 모듈 {len(late)}개, 정할 것 {sum(t.count('| 나중 | O |') for t in files.values())}개, 대입할 기법 {count(late)}개\n"
              f"  {', '.join(late)}")
        near = [m for m in near if m in late]
        print("  시험판에 필요한 것이 여기 있으면 상태를 '미정'으로 바꿔 지금 정하기"
              + (f". 이 게임에서 먼저 볼 것: {', '.join(near)}" if near else ""))
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for name, many in (("모양", "?"), ("장르", "+"), ("규모", "?"), ("방향", "*"), ("목적", "?"),
                       ("플랫폼", "*"), ("시점", "*"), ("진행", "?"), ("인원", "*")):
        p.add_argument(f"--{name}", dest={"방향": "경험 방향"}.get(name, name), nargs=many, default=[])
    p.add_argument("--더하기", dest="more", nargs="*", default=[], help="'간단'으로 넣을 모듈")
    p.add_argument("--빼기", dest="less", nargs="*", default=[], help="대상이 없어 뺄 모듈")
    p.add_argument("--기획서", dest="plan", type=Path)
    p.add_argument("--제목", dest="title", default="(제목)")
    p.add_argument("--먼저", dest="first", nargs="*", default=[], help="재미 관문 전에 정할 모듈")
    p.add_argument("--한번에", dest="all_now", action="store_true", help="'나중' 없이 모두 지금 정하기")
    p.add_argument("--모듈", dest="show", nargs="+")
    p.add_argument("--표", dest="table", nargs="+", metavar="축")
    p.add_argument("--장르카드", dest="genre_card", nargs="+")
    p.add_argument("--모양카드", dest="shape_card", nargs="+")
    p.add_argument("--목록", dest="list", action="store_true")
    p.add_argument("--점검", dest="lint", action="store_true")
    a = p.parse_args()
    d = Data()

    if a.lint:
        bad = lint(d)
        techs = sum(len(d.techniques(m)) for m in d.modules)
        print("\n".join(bad) if bad else f"이상 없음 (모듈 {len(d.modules)}개, 기획 기법 {techs}개, "
                                         f"큰 장르 {len(d.axis['장르'])}개, 장르 카드 {len(d.genres)}개, 모양 {len(d.shapes)}개)")
        return 1 if bad else 0
    if a.list:
        for axis in AXES:
            print(f"{axis}: {', '.join(d.axis[axis])}")
        print("세부 장르: " + ", ".join(g for g in d.genres if g not in d.axis["장르"]))
        return 0
    if a.table:
        axis = {"방향": "경험 방향"}.get(a.table[0], a.table[0])
        if axis not in AXES:
            print(f"'{a.table[0]}' 표가 없음. {', '.join(AXES)}", file=sys.stderr)
            return 2
        lines = [x for x in re.search(rf"^## {axis}$.*?(?=^## |\Z)", INDEX.read_text(encoding="utf-8"), flags=re.M | re.S)
                 .group(0).splitlines() if x.startswith("|")]
        want = [key(x) for x in a.table[1:]]
        print("\n".join(lines[:2] + [x for x in lines[2:] if not want or key(x.split("|")[1]) in want]))
        return 0
    if a.show or a.genre_card or a.shape_card:
        out = []
        for m in a.show or []:
            out.append(d.body(m.upper()) or f"{m}: 없는 모듈")
        for g in a.genre_card or []:
            t = d.card_of(g)
            out.append(f"### {t}\n{d.genres[t][2]}" if t else f"{g}: 카드가 없음. 가까운 장르 2개를 섞기")
        for s in a.shape_card or []:
            out.append(f"### {s}\n{d.shapes[s][2]}" if s in d.shapes else f"{s}: 없는 모양. {', '.join(d.shapes)}")
        print("\n\n".join(out))
        return 1 if any(re.search(r": (?:없는|카드가 없음)", x.splitlines()[0]) for x in out) else 0

    pick, asked = {}, []
    for axis in AXES:
        given = getattr(a, axis)
        given = [given] if isinstance(given, str) else list(given or [])
        found = []
        for v in given:
            if axis == "장르":
                move = next((x for x in d.axis["플랫폼"] if key(x) == key(v)), None)
                big = d.big_genres(v)
                if not big and move:
                    print(f"※ {move}은(는) 장르가 아니라 플랫폼으로 봄", file=sys.stderr)
                    getattr(a, "플랫폼").append(move)
                    continue
                if not big:
                    print(f"장르 '{v}'을(를) 모름. 가까운 것 2개를 섞거나 --목록 보기", file=sys.stderr)
                    return 2
                asked.append(v)
                found += [g for g in big if g not in found]
                continue
            name = next((x for x in d.axis[axis] if key(x) == key(v)), None)
            if not name:
                print(f"{axis} '{v}'은(는) 없음. 고를 수 있는 것: {', '.join(d.axis[axis])}", file=sys.stderr)
                return 2
            found.append(name)
        pick[axis] = list(dict.fromkeys(found))
    if not pick["장르"] or not pick["규모"]:
        print("--장르와 --규모는 꼭 있어야 함", file=sys.stderr)
        return 2
    if len(asked) > 3 or len(pick["경험 방향"]) > 2:
        print("장르는 3개, 방향은 2개까지", file=sys.stderr)
        return 2
    pick["장르"] = pick["장르"][:4]

    unknown = [m for m in a.more + a.less + a.first if m not in d.modules]
    if unknown:
        print(f"없는 모듈: {', '.join(unknown)}", file=sys.stderr)
        return 2
    weight, near = compose(d, pick, asked, a.more, a.less)
    if a.plan:
        return write_plan(d, pick, asked, weight, near, a.plan, a.title, a.first, a.all_now)
    show(d, pick, weight, asked)
    return 0


if __name__ == "__main__":
    sys.exit(main())
