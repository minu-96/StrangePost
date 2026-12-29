#!/usr/bin/env python3
"""눈으로 볼 그림이 있는지 확인한다. 보는 방법과 질문은 guide/look.md에 있다.

  look.py                기준 화면마다 어떤 그림이 있는지, 그림 없이 끝낸 명세서
  look.py DEV-029        이 명세서에서 열어 볼 그림(기준, 전, 후)과 찍어야 할 파일 이름
그림과 소리는 docs/look/에 둔다: S1_ref.jpg, S1_DEV-029_before.jpg, S1_DEV-029_after.jpg
종료 코드: 0 다 있음, 1 없는 것이 있음, 2 기준 화면이나 명세서가 없음
"""
import argparse
import sys

sys.dont_write_bytecode = True
from docs import before, find_root, load_docs, pictures, shots, unseen  # noqa: E402


def one(root, d, views, have):
    if d.views is None:
        print(f"{d.id}에 '보는 화면:'이 없음. 달라지는 기준 화면의 번호를 적거나, 보이고 들리는 것이 그대로면 '없음'", file=sys.stderr)
        return 2
    if not d.views:
        print(f"{d.id}: 보이고 들리는 것이 바뀌지 않는 명세서라 볼 그림이 없음")
        return 0
    lost = 0
    for v in d.views:
        place, show = next(((a, b) for i, a, b in views if i == v), ("기준 화면 표에 없는 번호", ""))
        mine = have.get(v, {})
        print(f"{v} {place}" + (f": {show}" if show else ""))
        for name, path, file in (("기준", mine.get("ref"), f"{v}_ref.jpg"), ("전", before(mine, d.id), f"{v}_{d.id}_before.jpg"),
                                 ("후", mine.get(d.id, {}).get("after"), f"{v}_{d.id}_after.jpg")):
            lost += path is None and name != "기준"
            print(f"  {name}: " + (path.relative_to(root).as_posix() if path else f"없음 → docs/look/{file}"))
    print("\n없는 것을 같은 자리, 같은 크기로 찍기" if lost else "\n모두 열어 보고 guide/look.md의 질문에 답해 '눈으로 본 것'에 적기")
    return 1 if lost else 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("spec", nargs="?")
    a = p.parse_args()
    root = find_root()
    docs, views, have = [d for d in load_docs(root) if d.kind == "개발"], shots(root), pictures(root)
    if a.spec:
        d = next((d for d in docs if d.id == a.spec.upper()), None)
        if not d:
            print(f"{a.spec}을(를) 찾지 못함", file=sys.stderr)
            return 2
        return one(root, d, views, have)
    if not views:
        print("기준 화면이 없음. docs/style-guide.md의 '기준 화면' 표에 3~5개를 적기 (guide/look.md)", file=sys.stderr)
        return 2
    for i, place, show in views:
        mine = have.get(i, {})
        last = max((k for k in mine if k != "ref" and "after" in mine[k]), default=None)
        print(f"{i} {place}: 기준 그림 {'있음' if 'ref' in mine else '없음'}, 마지막으로 찍은 것 {last or '없음'}")
    lost = unseen(docs, have)
    blank = [d.id for d in docs if d.views is None and d.state not in ("완료", "예정")]
    print(f"\n그림 없이 끝낸 명세서 {len(lost)}개" + "".join(f"\n- {d.id} {d.title}: {', '.join(v)}" for d, v in lost))
    if blank:
        print(f"'보는 화면'을 적지 않은 명세서: {', '.join(blank)}")
    return 1 if lost or any("ref" not in have.get(i, {}) for i, _, _ in views) else 0


if __name__ == "__main__":
    sys.exit(main())
