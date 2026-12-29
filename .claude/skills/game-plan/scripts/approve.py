#!/usr/bin/env python3
"""사용자가 승인한 기획서에 날짜, 이름, 확인값을 적는다.

사용법: approve.py <기획서>... <승인한 사람>
AI는 사용자가 승인한다고 말한 뒤에만 실행한다.
가벼운 연결에서는 원래 쓰던 설계 문서에 날짜와 이름만 적는다. 내용이 바뀌었는지는 지켜보지 않는다.
"""
import re
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
from check import APPROVAL, later_items, link, read_items, signature  # noqa: E402


def main():
    if len(sys.argv) < 3 or not sys.argv[-1].strip() or sys.argv[-1].endswith(".md"):
        print("사용법: approve.py <기획서>... <승인한 사람>", file=sys.stderr)
        return 2
    return max([approve(Path(p), sys.argv[-1].strip()) for p in sys.argv[1:-1]])


def is_light(path):
    home = next((p.parent for p in path.resolve().parents if p.name == "docs"), None)
    return bool(home) and link(home)[0] == "가볍게"


def approve(path, name):
    text = path.read_text(encoding="utf-8")
    items, problems = read_items(text)
    if not items and is_light(path):
        line = f"승인: {date.today().isoformat()} {name}"
        if APPROVAL.search(text):
            text = APPROVAL.sub(lambda _: line, text, count=1)
        else:
            text = re.sub(r"\A(# .*\n)?", lambda m: f"{m.group(0)}\n{line}\n", text, count=1)
        path.write_text(text, encoding="utf-8")
        print(f"{path}: {line}")
        return 0
    if not items:
        problems = ["정할 항목이 하나도 없음"]
    if not APPROVAL.search(text):
        problems.append("'승인:' 줄이 없음")
    if problems:
        print(f"승인할 수 없음: {path}")
        for x in problems:
            print(f"  - {x}")
        return 1
    line = f"승인: {date.today().isoformat()} {name} (확인값 {signature(text)})"
    path.write_text(APPROVAL.sub(lambda _: line, text, count=1), encoding="utf-8")
    later = later_items(text)
    print(f"{path}: {line}" + (f"\n재미 관문 뒤에 정할 것: {', '.join(k or '?' for k in later)}. 이 모듈은 정하기 전에는 만들 수 없음" if later else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
