"""기획 문서 읽기. status, spec, impact가 함께 쓴다."""
import re
import signal
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
if hasattr(signal, "SIGPIPE"):
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)  # `| head`로 끊어도 오류를 내지 않는다
for stream in (sys.stdin, sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

CODE = re.compile(r"\b(?!DEV|ART|SND)[A-Z]{3,}-\d\d\b")
DOC_ID = re.compile(r"\b(?:DEV|ART|SND)-\d{3}\b")
KINDS = {"dev": "개발", "art": "아트", "sound": "사운드"}
DONE = "완료"
PLANNED = "예정"  # 차수를 시작할 때 목록에만 올린 명세서. 만들 차례가 오면 나머지 칸을 채운다
AI_VALUE = re.compile(r"AI가 넣은|\[AI 값\]")
EMPTY = {"", "-", "없음", "미정"}
VIEW = re.compile(r"(?<![A-Za-z0-9-])([A-Z]\d{0,2})(?![A-Za-z0-9-])")
PICTURE = re.compile(r"^([A-Z]\d{0,2})_(?:(ref)|(DEV-\d{3})_(before|after))\.(png|jpe?g|webp|gif|mp4|webm|wav|ogg|mp3)$", re.I)


def cells(line):
    return [c.strip() for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


def sections(text):
    """[(단계, 제목, 본문)]. 코드 블록 안의 #은 제목으로 보지 않는다."""
    out, level, title, body, fenced = [], 0, "", [], False
    for line in text.splitlines():
        if line.startswith("```"):
            fenced = not fenced
        head = None if fenced else re.match(r"^(#+)\s+(.*)$", line)
        if head:
            out.append((level, title, "\n".join(body)))
            level, title, body = len(head.group(1)), head.group(2).strip(), []
        else:
            body.append(line)
    out.append((level, title, "\n".join(body)))
    return out


def table_rows(body):
    """본문 속 모든 표의 행. [{칸 이름: 내용}]"""
    rows, header = [], None
    for line in body.splitlines():
        if not line.startswith("|"):
            header = None
            continue
        row = cells(line)
        if header is None:
            header = row
        elif not all(re.fullmatch(r":?-+:?", c) for c in row):
            rows.append(dict(zip(header, row + [""] * (len(header) - len(row)))))
    return rows


def section(text, name):
    return "\n".join(b for _, t, b in sections(text) if t.startswith(name))


def field(text, name):
    m = re.search(rf"^(?:- )?{re.escape(name)}:[ \t]*(.*(?:\n[ \t]+- .*)*)$", text, flags=re.M)
    return re.sub(r"\s*\n[ \t]+- ", " / ", m.group(1)).strip(" /") if m else ""


def modules_of(text):
    """{모듈 코드: 그 모듈의 글}. 제목에 코드가 있는 곳부터 같은 단계의 다음 제목 앞까지."""
    out, code, depth = {}, None, 0
    for level, title, body in sections(text):
        found = CODE.search(title)
        if code and level <= depth:
            code = None
        if found and (code is None or level <= depth):
            code, depth = found.group(0), level
        if code:
            out[code] = out.get(code, "") + f"{'#' * level} {title}\n{body}\n"
    return out


def plan_paths(root):
    docs = Path(root) / "docs"
    if (docs / "plan.md").exists():
        return [docs / "plan.md"]
    return [p for p in [docs / "game-card.md", *sorted((docs / "design").glob("*.md"))] if p.exists()]


def plan_modules(root):
    out = {}
    for p in plan_paths(root):
        out.update(modules_of(p.read_text(encoding="utf-8")))
    return out


class Doc:
    """개발 명세서, 아트·사운드 요청서 한 장."""

    def __init__(self, path, kind):
        self.path, self.kind = path, kind
        self.text = path.read_text(encoding="utf-8")
        head = re.search(r"^# .*?((?:DEV|ART|SND)-\d{3})[: ]*(.*)$", self.text, flags=re.M)
        self.id = head.group(1) if head else path.stem
        self.title = head.group(2).strip() if head else path.stem
        self.note = field(self.text, "상태")
        self.state = re.split(r"\s*[(/]", self.note)[0].strip() or "작업 전"
        self.codes = CODE.findall(field(self.text, "기획 코드"))
        self.after = field(self.text, "앞서 끝나야 할 것") or "없음"
        self.phase = field(self.text, "차수").split(" ")[0]
        stop = field(self.text, "멈추는 곳")
        self.stop = "" if stop in ("", "없음", "-") or stop.startswith("(") else stop
        seen = field(self.text, "보는 화면")
        self.views = None if not seen or seen.startswith("(") else list(dict.fromkeys(VIEW.findall(seen)))  # None: 적지 않음

    def rows(self, name):
        return table_rows(section(self.text, name))

    def choices(self):
        """'시작 전에 정할 것' 표. [(결정할 것, 막히는 것, 답, 정한 사람)]"""
        return [(r["결정할 것"], r.get("정하지 않으면 막히는 것", ""), "" if r.get("답", "") in ("", "-", "미정") else r["답"],
                 r.get("정한 사람", "")) for r in self.rows("시작 전에 정") if r.get("결정할 것")]

    def tests(self, who):
        """아직 결과가 없는 테스트. who: '나' 또는 'AI'"""
        out = []
        for r in self.rows("테스트 필요"):
            felt = r.get("느낀 점", r.get("결과", ""))
            if r.get("확인할 것") and r.get("누가", "나").startswith(who) and felt in ("", "-"):
                out.append((r["확인할 것"], r.get("해 보는 방법", "")))
        return out

    def bugs(self):
        out = []
        for r in self.rows("디버깅 필요"):
            what = r.get("증상", "")
            if what and not re.search(r"고침|고쳤|해결|통과", r.get("결과", "")):
                out.append(what)
        return out

    def ugly(self):
        """'눈으로 본 것'에서 고쳐야 한다고 적고 아직 고치지 않은 것"""
        rows = [([*r.values(), "", "", ""])[:4] for r in self.rows("눈으로 본 것")]  # 화면, 어색한 것, 정도, 고친 것
        return [f"{at} {what}".strip() for at, what, much, fixed in rows if what and much.startswith("고쳐야") and fixed in ("", "-")]

    def ai_values(self):
        out = []
        for r in self.rows("조정값"):
            line = " ".join(r.values())
            if AI_VALUE.search(line):
                name, value, *_ = list(r.values()) + [""]
                out.append((name, re.sub(r"\s*(?:\(AI가 넣은[^)]*\)|\[AI 값\])", "", value)))
        return out


def load_docs(root):
    out = []
    for folder, kind in KINDS.items():
        for p in sorted((Path(root) / "docs" / folder).glob("*.md")):
            if DOC_ID.search(p.stem):
                out.append(Doc(p, kind))
    return out


def shots(root):
    """기준 화면 표. [(번호, 자리, 보여 줄 것)]. 스타일 기준서에 없으면 craft.md에서 찾는다."""
    for name in ("style-guide.md", "craft.md"):
        path = Path(root) / "docs" / name
        rows = table_rows(section(path.read_text(encoding="utf-8"), "기준 화면")) if path.exists() else []
        out = [(v[0], v[1], v[2]) for v in ([*r.values(), "", ""] for r in rows) if VIEW.fullmatch(v[0])]
        if out:
            return out
    return []


def pictures(root):
    """docs/look의 그림과 소리. {번호: {'ref': 길이름, 'DEV-029': {'before': …, 'after': …}}}"""
    out = {}
    for p in sorted((Path(root) / "docs" / "look").glob("*")):
        m = PICTURE.match(p.name)
        if m:
            one = out.setdefault(m.group(1).upper(), {})
            if m.group(2):
                one["ref"] = p
            else:
                one.setdefault(m.group(3).upper(), {})[m.group(4).lower()] = p
    return out


def before(have, spec):
    """이 명세서를 만들기 전 모습. 따로 찍지 않았으면 앞 명세서가 끝났을 때의 그림을 쓴다."""
    own = have.get(spec, {}).get("before")
    earlier = [have[k]["after"] for k in sorted(k for k in have if k != "ref" and k < spec) if "after" in have[k]]
    return own or (earlier[-1] if earlier else None)


def unseen(docs, have):
    """[(명세서, [그림이 없는 기준 화면])]. 만들었다고 적었지만 끝난 모습을 찍어 두지 않은 것"""
    done = [d for d in docs if d.views and d.state in (DONE, "테스트 필요", "디버깅 필요")]
    lost = [(d, [v for v in d.views if "after" not in have.get(v, {}).get(d.id, {})]) for d in done]
    return [(d, v) for d, v in lost if v]


def phases(docs, status):
    """[(차수, 끝났다고 보는 모습, [개발 명세서])]. 명세서의 '차수:'가 없으면 STATUS 차수 표의 'DEV-013~023'에서 찾는다."""
    dev, out = [d for d in docs if d.kind == "개발"], {}
    for r in table_rows(section(status, "차수")):
        line = r.get("상태", "")
        nums = {int(n) for n in re.findall(r"(?:DEV-|~ *(?:DEV-)?|, *)(\d{3})\b", line)}
        for a, b in re.findall(r"DEV-(\d{3}) *~ *(?:DEV-)?(\d{3})", line):
            nums |= set(range(int(a), int(b) + 1))
        out[r.get("차수", "")] = (r.get("끝났다고 보는 모습", ""), nums)
    names = list(dict.fromkeys([*out, *[d.phase for d in dev if d.phase]]))
    found = []
    for name in names:
        goal, nums = out.get(name, ("", set()))
        found.append((name, goal, [d for d in dev if (d.phase == name if d.phase else int(d.id[-3:]) in nums)]))
    return found


def closed(status, name):
    """STATUS의 차수 표에 끝났다고 적은 차수인지"""
    return any(r.get("차수") == name and re.search(r"끝남|끝냄|끝났음", r.get("상태", "")) for r in table_rows(section(status, "차수")))


def current_phase(found):
    """명세서가 있는 마지막 차수"""
    return next((x for x in reversed(found) if x[2]), None)


def git(root, *args):
    run = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, encoding="utf-8")
    return run.stdout if run.returncode == 0 else None


def find_root(start="."):
    top = git(start, "rev-parse", "--show-toplevel")
    return Path(top.strip()) if top else Path(start).resolve()
