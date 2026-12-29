#!/usr/bin/env python3
"""craft/의 제작 기법 카드에서 필요한 것만 꺼내 보여 준다.

  craft.py --목록 [분야]        분야별 기법 이름
  craft.py --찾기 안개 물       이름과 본문에서 찾기 (모든 낱말이 들어 있는 것)
  craft.py 노멀 SSAO "톤 매핑"  카드 내용 보기 (이름의 일부, 한국어와 영어)
  craft.py --점검               카드 양식 검사
"""
import argparse
import re
import sys
from pathlib import Path

DIR = Path(__file__).resolve().parent.parent / "craft"
NEED = ("효과", "방법", "시작값", "맞는 모습", "흔한 실패")
KNOWN = NEED + ("앞 단계", "보여 줄 곳", "도구", "대신할 것")


def load():
    """[(분야 파일, 분야 이름, 기법 이름, 본문, 카드인지)]"""
    items = []
    for path in sorted(DIR.glob("*.md")):
        if path.name == "index.md":
            continue
        text = path.read_text(encoding="utf-8")
        field = text.splitlines()[0].lstrip("# ").strip()
        cards, _, more = text.partition("\n## 더 있는 기법")
        for block in re.split(r"^### ", cards, flags=re.M)[1:]:
            name, _, body = block.partition("\n")
            items.append((path.stem, field, name.strip(), body.strip(), True))
        for line in more.splitlines():
            if not line.startswith("|") or re.match(r"^\|[\s\-|]+\|$", line):
                continue
            c = [x.strip() for x in line.strip().strip("|").split("|")]
            if c[0] != "기법":
                body = f"- 효과: {c[1]}\n- 방법과 시작값: {c[2]}\n- 조심할 것: {c[3]}"
                items.append((path.stem, field, c[0], body, False))
    return items


def key(s):
    return re.sub(r"[\s\-_/·]", "", s).lower()


def lint(items):
    bad, seen = [], {}
    for file, _, name, body, card in items:
        k = key(name)
        if k in seen:
            bad.append(f"{file}: '{name}'이(가) {seen[k]}에도 있음")
        seen[k] = file
        if card:
            have = re.findall(r"^- ([^:]+):", body, flags=re.M)
            bad += [f"{file}: '{name}'에 '{n}' 없음" for n in NEED if n not in have]
            bad += [f"{file}: '{name}'에 모르는 항목 '{h}'" for h in have if h not in KNOWN]
            fail = re.search(r"^- 흔한 실패: (.*)$", body, flags=re.M)
            if fail and "→" not in fail.group(1):
                bad.append(f"{file}: '{name}'의 흔한 실패에 고치는 법 없음")
    names = [key(n) for _, _, n, _, _ in items]
    for path in [*DIR.glob("*.md"), *(DIR.parent / "modules").glob("*.md")]:
        if path.name.startswith("_"):
            continue
        for ref in re.findall(r"제작: ([^|→\n.]+)", path.read_text(encoding="utf-8")):
            ref = ref.strip()
            whole = [ref] if any(n.startswith(key(ref)) for n in names) else ref.split(", ")
            bad += [f"{path.name}: '제작: {r}'에 맞는 카드 없음" for r in whole
                    if not any(n.startswith(key(r)) for n in names)]
    return bad


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("names", nargs="*", metavar="기법")
    p.add_argument("--목록", dest="list", nargs="?", const="", metavar="분야")
    p.add_argument("--찾기", dest="find", nargs="+", metavar="낱말")
    p.add_argument("--점검", dest="lint", action="store_true")
    a = p.parse_args()
    items = load()

    if a.lint:
        bad = lint(items)
        cards = sum(1 for i in items if i[4])
        print("\n".join(bad) or f"이상 없음 (카드 {cards}개, 짧은 설명 {len(items) - cards}개)")
        return 1 if bad else 0
    if a.list is not None:
        shown = [i for i in items if a.list in i[0] or a.list in i[1]]
        for file in dict.fromkeys(i[0] for i in shown):
            group = [i for i in shown if i[0] == file]
            print(f"\n[{group[0][1]}] {file}.md")
            print("카드: " + " / ".join(i[2] for i in group if i[4]))
            print("짧게: " + " / ".join(i[2] for i in group if not i[4]))
        return 0 if shown else 1
    if a.find:
        words = [key(w) for w in a.find]
        hits = [i for i in items if all(w in key(i[2] + i[3]) for w in words)]
        hits.sort(key=lambda i: (not any(w in key(i[2]) for w in words), not i[4]))
        for file, field, name, body, card in hits:
            effect = re.search(r"^- 효과: (.*)$", body, flags=re.M).group(1)
            print(f"{name} [{file}]{'' if card else ' (짧게)'}: {effect}")
        if not hits:
            print("찾은 기법이 없음. 낱말을 줄이거나 --목록으로 확인")
        return 0 if hits else 1
    if not a.names:
        p.print_help()
        return 0
    missing = 0
    for want in a.names:
        k = key(want)
        hits = [i for i in items if key(re.sub(r"\(.*\)", "", i[2])) == k] or [i for i in items if k in key(i[2])]
        if not hits:
            missing += 1
            print(f"\n'{want}': 없음. --찾기 {want}")
        for file, _, name, body, _ in hits:
            print(f"\n### {name} [{file}.md]\n{body}")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
