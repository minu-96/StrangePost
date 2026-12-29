#!/usr/bin/env python3
"""지금까지 어떻게 진행됐는지 문서와 Git 기록에서 센다. 차수 끝과 게임을 마칠 때 guide/finish.md와 함께 쓴다.

  audit.py            차수마다 명세서, 걸린 시간, 묻고 답한 것, 눈으로 본 것
세는 것은 숫자뿐이다. 왜 그랬는지와 무엇을 바꿀지는 기록을 읽고 적는다.
"""
import argparse
import re
import sys
from datetime import datetime

sys.dont_write_bytecode = True
from docs import DONE, field, find_root, git, load_docs, phases, pictures, plan_paths, table_rows, unseen  # noqa: E402
from status import finished_requests, must_ask, versions  # noqa: E402


def hours(root, paths):
    """이 문서들을 고친 첫 커밋부터 마지막 커밋까지"""
    log = git(root, "log", "--format=%ct", "--", *[p.relative_to(root).as_posix() for p in paths]) if paths else ""
    times = [int(x) for x in (log or "").split()]
    return (max(times) - min(times)) / 3600 if times else None


def approvals(root):
    """기획의 승인 줄이 바뀐 날짜들. 자주 바뀌었으면 한 번에 정하지 못했다는 뜻이다."""
    seen = []
    for path in plan_paths(root):
        rel = path.relative_to(root).as_posix()
        for line in reversed((git(root, "log", "--format=%H %cs", "--", rel) or "").splitlines()):
            commit, day = line.split()
            m = re.search(r"^승인:.*확인값 (\w+)", git(root, "show", f"{commit}:{rel}") or "", flags=re.M)
            if m and (not seen or seen[-1][0] != m.group(1)):
                seen.append((m.group(1), day))
    return [day for _, day in seen]


def row(root, name, specs):
    asked = answered = checked = 0
    for d in specs:
        for r in d.rows("테스트 필요"):
            if r.get("확인할 것"):
                felt = r.get("느낀 점", r.get("결과", "")).strip(" -")
                if r.get("누가", "나").startswith("AI"):
                    checked += bool(felt)
                else:
                    asked, answered = asked + 1, answered + bool(felt)
    picked = [who for d in specs for _, _, answer, who in d.choices() if answer]
    took = hours(root, [d.path for d in specs])
    size = sum(len(d.text) for d in specs) // max(len(specs), 1)
    seen = [d for d in specs if d.views]
    lost = {d.id for d, _ in unseen(seen, pictures(root))}
    return [name, f"{sum(d.state == DONE for d in specs)}/{len(specs)}", f"{took:.0f}시간" if took is not None else "-", f"{size:,}자",
            f"{len(picked)} (AI {sum(w.startswith('AI') for w in picked)})", f"{answered}/{asked}", str(checked),
            f"{len(seen) - len(lost)}/{len(seen)}" if seen else "적지 않음"]


def main():
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    root = find_root()
    docs, status = load_docs(root), root / "docs" / "STATUS.md"
    text = status.read_text(encoding="utf-8") if status.exists() else ""
    found = [(n, s) for n, _, s in phases(docs, text) if s]
    if not found:
        print("명세서가 없음", file=sys.stderr)
        return 2
    print("| 차수 | 완료 | 첫 커밋~끝 커밋 | 명세서 길이 | 정한 것 | 느낀 점 답 | AI가 잰 것 | 그림으로 본 명세서 |\n|---|---|---|---|---|---|---|---|")
    for name, specs in found:
        print("| " + " | ".join(row(root, name, specs)) + " |")
    dev, days = [d for d in docs if d.kind == "개발"], approvals(root)
    print(f"\n- 기획을 승인한 횟수: {len(days)}" + (f" ({', '.join(f'{d} {days.count(d)}번' for d in dict.fromkeys(days))})" if days else ""))
    used = {}
    for d in dev:
        name = re.split(r"[.(,/]", field(d.text, "고른 것"))[0].strip()
        used[name or "적지 않음"] = used.get(name or "적지 않음", 0) + 1
    print("- 고른 것: " + ", ".join(f"{k} {v}" for k, v in sorted(used.items(), key=lambda x: -x[1])))
    print(f"- 해 본 뒤 고친 것: {sum(bool(r.get('느낀 점')) for d in dev for r in d.rows('해 본 뒤 고치는 것'))}건")
    must = must_ask(root, text, dev)
    if must:
        heard = [a for _, _, _, a in must if a and not a.startswith("답 없이")]
        print(f"- 꼭 들을 답: {len(heard)}/{len(must)}" + ("" if len(heard) == len(must) else ". 비었거나 답 없이 넘어감: "
              + " / ".join(q[:40] for _, q, _, a in must if not a or a.startswith("답 없이"))))
    print(f"- 남은 디버깅: {sum(len(d.bugs()) for d in dev)}개, 고치지 않은 어색한 곳: {sum(len(d.ugly()) for d in dev)}개")
    print(f"- AI가 넣은 값: {sum(len(d.ai_values()) for d in dev)}개")
    stale = finished_requests(docs)
    if stale:
        print(f"- 만들었는데 상태가 그대로인 요청서: {len(stale)}장 (`status.py --요청서`)")
    credits = root / "docs" / "credits.md"
    rows = table_rows(credits.read_text(encoding="utf-8")) if credits.exists() else []
    print(f"- 출처를 적은 리소스: {len(rows)}줄, 임시로 표시한 것 {sum('임시' in ' '.join(r.values()) for r in rows)}줄")
    for line in versions(root):
        print(f"- {line}")
    print(f"\n센 날: {datetime.now():%Y-%m-%d}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
