#!/usr/bin/env python3
"""기획이 바뀌었을 때 무엇이 바뀌었고 어느 문서를 다시 봐야 하는지 알려 준다.

  impact.py                 마지막으로 승인한 기획과 지금을 견준다
  impact.py --기준 <커밋>     그 커밋의 기획과 견준다
  impact.py --승인뒤         승인한 뒤 다시 승인받지 않고 고친 기법 (차수 끝에 사용자에게 보여 준다)
Git 기록을 읽기만 하고 아무것도 고치지 않는다.
"""
import argparse
import re
import sys

sys.dont_write_bytecode = True
from check import APPROVAL, FREE_SECTIONS, signature, signed_now  # noqa: E402
from docs import find_root, git, load_docs, modules_of, plan_paths, table_rows  # noqa: E402


def values(text):
    return {next(iter(r.values())): r.get("내용", "") for r in table_rows(text) if r.get("상태") == "조정값"}


def approved(root, rel):
    """가장 최근에 승인된 기획의 (커밋, 글). 확인값이 글과 맞는 것만 승인된 것으로 본다."""
    for commit in (git(root, "log", "--format=%h", "-G", "^승인:", "--", rel) or "").split():
        text = git(root, "show", f"{commit}:{rel}")
        if signed_now(text):
            yield commit, text


def pick(root, rel, now, base):
    if base:
        text = git(root, "show", f"{base}:{rel}")
        return (base, text) if text is not None else None
    found = list(approved(root, rel))
    for commit, text in found:
        if signature(text, strict=True) != signature(now, strict=True) or values(text) != values(now):
            return commit, text
    return found[-1] if found else None


def techniques(text):
    """{(모듈, 기법): 설명}"""
    return {(c, r["기법"]): " / ".join(v for k, v in r.items() if k != "기법" and v)
            for c, t in modules_of(text).items() for r in table_rows(t) if r.get("기법")}


def since_approval(root):
    """[(모듈, 기법, 전, 후)]. 지금 승인을 받을 때와 설명이 달라진 기법"""
    out = []
    for path in plan_paths(root):
        now = path.read_text(encoding="utf-8")
        line = APPROVAL.search(now)
        old = next((t for _, t in approved(root, path.relative_to(root).as_posix())
                    if line and APPROVAL.search(t).group(0) == line.group(0)), None)
        if old and signed_now(now):
            a, b = techniques(old), techniques(now)
            out += [(*k, a[k], b[k]) for k in b if k in a and a[k] != b[k]]
    return out


def plain(text):
    return re.sub(r"\s+", " ", "\n".join(l for l in text.splitlines() if "조정값" not in l)).strip()


def compare(old, new):
    a, b = modules_of(old), modules_of(new)
    changed = [c for c in b if c not in a or plain(a[c]) != plain(b[c])]
    gone = [c for c in a if c not in b]
    va, vb = values(old), values(new)
    moved = [(k, va.get(k, "없음"), vb.get(k, "없음")) for k in dict.fromkeys([*va, *vb]) if va.get(k) != vb.get(k)]
    owner = {k: next((c for c, t in {**a, **b}.items() if k in values(t)), "") for k, _, _ in moved}
    return changed, gone, moved, owner


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--기준", dest="base")
    p.add_argument("--승인뒤", dest="after", action="store_true")
    a = p.parse_args()
    root = find_root()
    if a.after:
        found = since_approval(root)
        print(f"승인한 뒤 설명을 고친 기법 {len(found)}개")
        for code, name, x, y in found:
            print(f"- {code} {name}\n    전: {x}\n    후: {y}")
        return 0
    docs, any_change = load_docs(root), False
    codes, names = set(), []
    for path in plan_paths(root):
        rel = path.relative_to(root).as_posix()
        now = path.read_text(encoding="utf-8")
        old = pick(root, rel, now, a.base)
        if not old:
            print(f"{rel}: 견줄 기획이 Git 기록에 없음. --기준 <커밋>으로 알려 주기")
            continue
        changed, gone, moved, owner = compare(old[1], now)
        if not (changed or gone or moved):
            print(f"{rel}: {old[0]}과 같음")
            continue
        any_change = True
        print(f"{rel}: {old[0]}과 견줌")
        if changed or gone:
            print("  내용이 바뀐 모듈: " + ", ".join(changed + [f"{c}(사라짐)" for c in gone]))
        for k, x, y in moved:
            print(f"  조정값 {k}: {x} → {y}")
        codes |= set(changed) | set(gone) | {c for c in owner.values() if c}
        names += [k for k, _, _ in moved]
        for title in re.findall(r"^#+ (.*계산.*)$", now, flags=re.M):
            if moved:
                print(f"  다시 계산할 것: {title}")
    if not any_change:
        return 0
    print("\n다시 볼 문서")
    seen = False
    for d in docs:
        why = [c for c in d.codes if c in codes] + [f"'{n}'" for n in names if n and n in d.text]
        if why:
            seen = True
            print(f"- {d.id} {d.title} ({d.state}): {', '.join(dict.fromkeys(why))}")
    if not seen:
        print("- 없음")
    print("- AGENTS.md: 규칙이 바뀐 기획과 어긋나지 않는지")
    print(f"※ {', '.join(FREE_SECTIONS)}은(는) 견주지 않음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
