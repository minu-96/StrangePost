#!/usr/bin/env python3
"""기획 문서를 검사해 개발로 넘어가도 되는지 알려 준다.

'상태'와 '필수' 칸이 있는 표와 '승인:' 줄을 읽는다. 종료 코드 0이면 열림, 1이면 잠김.
"""
import hashlib
import re
import sys
from pathlib import Path

# 한국어 Windows는 기본 글자 방식이 달라, 맞추지 않으면 훅이 한글을 읽지 못하고 모든 작업을 막는다.
for stream in (sys.stdin, sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

STATES = {"확정", "해석", "미정", "조정값", "나중"}
MODULE = re.compile(r"\b(?!DEV|ART|SND)[A-Z]{3,}-\d\d\b")
APPROVAL = re.compile(r"^승인:.*$", flags=re.M)
DATED = re.compile(r"^승인:[ \t]*\d{4}-\d{2}-\d{2}[ \t]+\S", flags=re.M)
SIGNED = re.compile(r"^승인:[ \t]*(\d{4}-\d{2}-\d{2})[ \t]+\S.*\(확인값 ([0-9a-f]{10})\)[ \t]*$", flags=re.M)
# 승인한 뒤에도 고칠 수 있는 곳
FREE_SECTIONS = ("결정 기록", "진행 현황")
FREE_LINES = ("승인:", "연결 문서:")
WHOLE = {"FEEL-01", "PLAY-02", "STORY-01", "STORY-05"}  # 느낌, 규칙, 이야기 뼈대, 결말은 설명이 바뀌어도 다시 승인받는다


def link(root):
    """(연결 방식, 잠금). STATUS에 적힌 것. 적혀 있지 않으면 빈 글"""
    path = Path(root) / "docs" / "STATUS.md"
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    look = lambda name: (re.search(rf"^- {name}:[ \t]*(\S+)", text, flags=re.M) or [None, ""])[1]  # noqa: E731
    return look("연결"), look("잠금")


def light_reasons(root):
    """가벼운 연결에서 잠금을 켰을 때. '지금 설계'에 사용자의 승인 줄이 있어야 열린다"""
    text = (Path(root) / "docs" / "STATUS.md").read_text(encoding="utf-8")
    line = re.search(r"^- 지금 설계:(.*)$", text, flags=re.M)
    names = re.findall(r"docs/[^\s,`)]+\.md", line.group(1)) if line else []
    if not names:
        return ["지금 만들 설계가 정해지지 않음 (docs/STATUS.md의 '지금 설계')"]
    out = []
    for name in names:
        path = Path(root) / name
        if not path.exists():
            out.append(f"{name}: 파일이 없음")
        elif not DATED.search(path.read_text(encoding="utf-8")):
            out.append(f"{name}: 사용자 승인 없음 ('승인: 날짜 이름' 줄)")
    return out


def cells(line):
    return [c.strip() for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


def signature(text, strict=False):
    """승인한 내용의 확인값. 바꿔도 값이 그대로인 것: 조정값, 결정 기록, 진행 현황, 기법 표의 설명 칸.

    기법의 이름은 지킨다. 더하거나 빼면 만들 양이 달라지기 때문이다. WHOLE의 모듈은 설명도 지킨다.
    strict는 5.1까지 쓰던 방식으로, 기법의 설명까지 모두 넣는다.
    """
    kept, skip, code, depth, header = [], 0, None, 0, None
    for line in text.splitlines():
        head = re.match(r"^(#+)\s+(.*)$", line)
        if head:
            level = len(head.group(1))
            found = MODULE.search(line)
            if found and (code is None or level <= depth):
                code, depth = found.group(0), level
            elif code and level <= depth:
                code = None
            if skip and level <= skip:
                skip = 0
            if not skip and head.group(2).startswith(FREE_SECTIONS):
                skip = level
        if not line.startswith("|"):
            header = None  # 빈 줄에서도 표가 끝난다
        if skip or not line.strip() or line.startswith(FREE_LINES):
            continue
        if line.startswith("|"):
            row = cells(line)
            if "조정값" in row:
                continue
            header = header or row
            if not strict and code and code not in WHOLE and header[0] in ("기법", "제작 기법") and row != header:
                line = row[0]
        kept.append(re.sub(r"\s+", " ", line.strip()))
    return hashlib.sha256("\n".join(kept).encode("utf-8")).hexdigest()[:10]


def signed_now(text):
    """승인란의 확인값이 지금 내용과 맞는지. 5.1까지의 확인값도 받아들인다."""
    m = SIGNED.search(text or "")
    return bool(m) and m.group(2) in (signature(text), signature(text, strict=True))


def in_progress(status):
    """STATUS의 '진행 중'에 적힌 명세서 번호. 여럿이 만들면 아래에 들여 쓴 줄도 본다."""
    m = re.search(r"^- 진행 중:.*(?:\n[ \t]+- .*)*", status, flags=re.M)
    return list(dict.fromkeys(re.findall(r"DEV-\d+", m.group(0)))) if m else []


def later_items(text):
    """{모듈: [재미 관문 뒤로 미룬 항목]}"""
    out = {}
    scan(text, lambda code, weight, r, name: out.setdefault(code, []).append(name) if r["상태"] == "나중" else None)
    return out


def read_items(text):
    """(항목 수, 문제 목록)"""
    problems = []

    def look(code, weight, r, name):
        state, must = r["상태"], r["필수"].upper() == "O"
        if state not in STATES:
            problems.append(f"상태를 알 수 없음: {name} ({state or '빈칸'})")
        elif state == "미정" and must:
            problems.append(f"미정: {name}")
        elif state == "나중" and weight not in ("기본", "간단"):
            problems.append(f"미룰 수 없음: {name} ('나중'은 비중이 기본이나 간단인 모듈에서만)")
        elif state == "해석":
            problems.append(f"확인 필요한 해석: {name} = {r.get('내용', '')}")
        elif state in ("확정", "조정값") and not r.get("내용", "-"):
            problems.append(f"내용이 비었음: {name}")
    items, broken = scan(text, look)
    return items, broken + problems


def scan(text, each):
    """'상태'와 '필수' 칸이 있는 표의 행마다 each(모듈, 비중, 행, 항목 이름)를 부른다. (항목 수, 칸 수가 틀린 행)"""
    problems, items, header, code, weight, depth = [], 0, None, None, None, 0
    for line in text.splitlines():
        head = re.match(r"^(#+) ", line)
        if head:
            found = MODULE.search(line)
            if found:
                code, weight, depth = found.group(0), None, len(head.group(1))
            elif code and len(head.group(1)) <= depth:
                code = weight = None
        elif line.startswith("비중:"):
            weight = line[3:].strip()
        if not line.startswith("|"):
            header = None
            continue
        row = cells(line)
        if header is None:
            header = row
            continue
        if all(re.fullmatch(r":?-+:?", c) for c in row):
            continue
        if not {"상태", "필수"} <= set(header):
            continue
        if len(row) != len(header):
            problems.append(f"칸 수가 맞지 않음: {line.strip()}")
            continue
        items += 1
        each(code, weight, dict(zip(header, row)), row[0])
    return items, problems


def check_approval(text):
    line = APPROVAL.search(text)
    if not line or not re.search(r"\d{4}-\d{2}-\d{2}", line.group(0)):
        return ["사용자 승인 없음"]
    if not SIGNED.search(text):
        return ["승인에 확인값이 없음 (approve.py로 승인해야 함)"]
    if not signed_now(text):
        return ["승인한 뒤 기획 내용이 바뀜 (다시 승인받아야 함)"]
    return []


def waits(text):
    """모든 항목이 재미 관문 뒤를 기다리는 모듈 파일인지. 아직 승인받지 않아도 된다."""
    items, problems = read_items(text)
    return bool(items) and not problems and sum(map(len, later_items(text).values())) == items


def check(path):
    """문제 목록. 정할 항목이 하나도 없는 문서면 None."""
    text = Path(path).read_text(encoding="utf-8")
    items, problems = read_items(text)
    return problems + check_approval(text) if items else None


def main():
    if len(sys.argv) < 2:
        print("사용법: check.py <파일 또는 폴더>...", file=sys.stderr)
        return 2
    files, named = [], set()
    for a in sys.argv[1:]:
        p = Path(a)
        if not p.exists():
            print(f"없음: {a}", file=sys.stderr)
            return 2
        files += sorted(p.rglob("*.md")) if p.is_dir() else [p]
        if p.is_file():
            named.add(p)
    locked, seen = False, 0
    for f in files:
        problems = check(f)
        if problems is None:
            if f not in named:
                continue
            problems = ["정할 항목이 하나도 없음"]
        seen += 1
        text = f.read_text(encoding="utf-8")
        later = later_items(text)
        if waits(text):
            print(f"나중  {f}")
            continue
        print(f"{'잠김' if problems else '열림'}  {f}" + (f"  (재미 관문 뒤에 정할 것 {sum(map(len, later.values()))}개: "
              f"{', '.join(k or '?' for k in later)})" if later else ""))
        for x in problems:
            print(f"  - {x}")
        locked |= bool(problems)
    if not seen:
        print("검사할 기획 항목이 없음 → 잠김")
        return 1
    return 1 if locked else 0


if __name__ == "__main__":
    sys.exit(main())
