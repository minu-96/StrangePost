#!/usr/bin/env python3
"""이미 있는 게임을 읽기 전에 무엇이 얼마나 있는지 알려 준다. 게임 파일은 고치지 않는다.

  scan.py [저장소]             엔진, 문서, 코드와 자료의 크기, 숫자를 둔 곳, 만든 기록, 읽는 순서
  scan.py --숫자 engine.js     그 파일에서 조정값일 수 있는 숫자들
  scan.py --빠진것             docs/built.md에 아직 적히지 않은 코드 파일
"""
import argparse
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from docs import find_root, git, table_rows  # noqa: E402

CODE = {".cs", ".gd", ".js", ".jsx", ".mjs", ".ts", ".tsx", ".vue", ".svelte", ".lua", ".luau", ".gml", ".cpp", ".cc", ".h", ".hpp", ".rs",
        ".kt", ".swift", ".dart", ".java", ".go", ".py", ".rpy", ".ink", ".yarn"}
KINDS = (
    ("코드", CODE),
    ("화면·장면", {".html", ".css", ".unity", ".prefab", ".tscn", ".umap", ".uxml", ".uss", ".rbxl", ".rbxlx", ".yy", ".tmx"}),
    ("자료", {".json", ".csv", ".tsv", ".yaml", ".yml", ".xml", ".toml", ".asset", ".tres", ".uasset", ".xlsx"}),
    ("셰이더", {".shader", ".hlsl", ".glsl", ".wgsl", ".gdshader", ".shadergraph", ".cginc", ".frag", ".vert"}),
    ("그림·모델", {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".psd", ".aseprite", ".fbx", ".glb", ".gltf", ".obj", ".blend"}),
    ("소리", {".wav", ".ogg", ".mp3", ".flac", ".aif", ".aiff"}),
    ("문서", {".md", ".txt", ".pdf", ".docx", ".pptx", ".hwp", ".hwpx"}),
)
CLOSED = {".uasset", ".umap", ".psd", ".xlsx", ".pdf", ".docx", ".pptx", ".hwp", ".hwpx", ".blend", ".aseprite"}  # 글로 열리지 않음
SKIP = {".git", ".claude", ".agents", ".codex", "node_modules", "Library", "Temp", "Logs", "obj", "bin", "dist", "build", ".godot", "Intermediate",
        "Saved", "Binaries", "DerivedDataCache", "__pycache__", "vendor", "third_party", "Plugins", "addons"}
TESTS = re.compile(r"(^|/)(tests?|specs?|tools|sim|editor)/|[._-](test|spec)\.|Tests?\.cs$", re.I)
NUMBER = re.compile(
    r"""(?:const|let|var|static|readonly|public|private|protected|float|int|double|number|@export|@export_range\([^)]*\)|\[SerializeField\]|local|final|\s)*
        [\s{,]*(?P<name>[A-Za-z_가-힣][\w가-힣]*)\s*(?::\s*\w+\s*)?(?::=|=|:)\s*(?P<value>-?\d+(?:\.\d+)?|\[\s*-?\d[^\]]{0,80}\])[fFdm]?(?![\w"'])""", re.X)


def files(root):
    """저장소의 파일. Git이 있으면 올린 것과 새로 만든 것만"""
    listed = git(root, "-c", "core.quotepath=off", "ls-files", "-co", "--exclude-standard")
    names = listed.splitlines() if listed else [p.relative_to(root).as_posix() for p in Path(root).rglob("*") if p.is_file()]
    return [n for n in dict.fromkeys(names) if not SKIP & set(Path(n).parts[:-1]) and not n.endswith(".meta") and (Path(root) / n).is_file()]


def code_files(root):
    return [n for n in files(root) if Path(n).suffix.lower() in CODE and not n.startswith("docs/")]


def read(root, name):
    try:
        return (Path(root) / name).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def numbers(text):
    """[(줄 번호, 이름, 값)]. 0, 1, -1 하나짜리는 세는 값일 때가 많아 뺀다"""
    out = []
    for i, line in enumerate(text.splitlines(), 1):
        if len(line) > 4000 or line.lstrip().startswith(("//", "#", "*", "for ", "for(", "return", "if")):
            continue
        for m in NUMBER.finditer(line):
            if m["value"] not in ("0", "1", "-1", "0.0", "1.0"):
                out.append((i, m["name"], re.sub(r"\s+", "", m["value"])))
    return out


def report(root):
    from init import detect
    names = files(root)
    kinds, rest = {k: [] for k, _ in KINDS}, []
    for n in names:
        next((kinds[k] for k, ext in KINDS if Path(n).suffix.lower() in ext), rest).append(n)
    lines = {n: read(root, n).count("\n") + 1 for n in kinds["코드"]}
    size = lambda ns: sum((Path(root) / n).stat().st_size for n in ns)  # noqa: E731
    out = [f"엔진: {detect(Path(root)) or '알 수 없음'}", ""]
    out += [f"- {k}: {len(v)}개" + (f", {sum(lines.values()):,}줄" if k == "코드" else "") + f" ({size(v) / 1024:,.0f}KB)" for k, v in kinds.items() if v]

    own = [n for n in kinds["문서"] if not re.match(r"docs/(dev|art|sound|qa|archive|look|balance)/|(AGENTS|CLAUDE)\.md$", n)
           and (Path(n).suffix.lower() != ".txt" or n.count("/") == 0 or n.startswith("docs/"))]
    own.sort(key=lambda n: (not re.search(r"기획|설계|명세|gdd|design|spec|plan", n, re.I), "readme" not in n.lower(), n))
    out += ["", "## 문서 (기획이 있을 만한 곳)", ""]
    for n in own[:20]:
        head = "" if Path(n).suffix.lower() in CLOSED else next((x.lstrip("# ").strip() for x in read(root, n).splitlines() if x.strip()), "")
        out.append(f"- `{n}`" + (f": {head[:60]}" if head else " (글로 바로 열리지 않음)"))
    out += ["- 없음"] if not own else [f"- 그 밖에 {len(own) - 20}개"] if len(own) > 20 else []

    game = [n for n in lines if not TESTS.search(n)]
    out += ["", "## 읽는 순서", "", "1. README와 위의 문서. 바라는 모습을 먼저 안다"]
    hits = {n: numbers(read(root, n)) for n in game}
    dense = sorted((n for n in game if hits[n]), key=lambda n: -len(hits[n]))[:6]
    out.append("2. 숫자와 표가 많은 파일(규칙과 자료): " + (", ".join(f"`{n}` ({len(hits[n])}개)" for n in dense) or "없음"))
    big = [n for n in sorted(game, key=lambda n: -lines[n]) if n not in dense][:8]
    out.append("3. 나머지 큰 파일: " + (", ".join(f"`{n}` ({lines[n]:,}줄)" for n in big) or "없음"))
    out.append("4. 화면과 장면: " + (", ".join(f"`{n}`" for n in sorted(kinds["화면·장면"], key=lambda n: (Path(n).suffix in (".prefab", ".yy", ".uss"), n))[:6]) or "없음"))
    out.append("5. 실제로 켜서 처음 3분을 해 보고 기준 화면을 찍는다. 코드에 있어도 닿을 수 없는 기능이 있다")
    tokens = sum((Path(root) / n).stat().st_size for n in game) / 3
    out += ["", f"게임 코드를 모두 읽으면 약 {tokens / 1000:,.0f}천 토큰. " + ("한 번에 읽을 수 있음" if tokens < 60000 else
            "한 대화에 다 읽지 말고 나눠 읽으며 docs/built.md에 적기" if tokens < 400000 else "핵심 모듈이 쓰는 파일부터 읽고 나머지는 '읽지 못한 것'에 적기")]

    shut = [n for n in names if Path(n).suffix.lower() in CLOSED]
    if shut:
        out += ["", f"글로 열리지 않는 파일 {len(shut)}개: " + ", ".join(f"`{n}`" for n in shut[:6]) + (" 등" if len(shut) > 6 else "")
                + ". 에디터나 알맞은 도구로 열고, 못 열면 '읽지 못한 것'에 적기"]
    notes = [(n, i, x.strip()) for n in game for i, x in enumerate(read(root, n).splitlines(), 1) if re.search(r"\b(TODO|FIXME|HACK)\b", x) and len(x) < 400]
    if notes:
        out += ["", "## 코드에 남긴 할 일", "", *[f"- `{n}:{i}` {x[:110]}" for n, i, x in notes[:10]]]

    log = [x.split("\t") for x in (git(root, "log", "--format=%ad\t%s", "--date=short") or "").splitlines()]
    if log:
        tags = (git(root, "tag") or "").split()
        heads = sorted({b.split("/", 1)[-1] for b in (git(root, "for-each-ref", "--format=%(refname:short)", "refs/remotes", "refs/heads") or "").split()} - {"HEAD", "origin"})
        out += ["", "## 만든 기록", "", f"- 커밋 {len(log)}개, {log[-1][0]} ~ {log[0][0]}", f"- 브랜치: {', '.join(heads[:15])}"]
        out += [f"- 태그: {', '.join(tags[-8:])}"] if tags else []
        out += [f"- {d} {s}" for d, s in log[:8]]
    return "\n".join(out)


def unwritten(root):
    """(built.md에 이름이 나오지 않는 게임 코드, 전체 수). 파일 이름만 적어도 센다"""
    path = Path(root) / "docs" / "built.md"
    if not path.exists():
        return None, 0
    text = path.read_text(encoding="utf-8")
    rows = " ".join(x for r in table_rows(text) for x in r.values())
    said = lambda n: any(re.search(rf"(?<![\w./-]){re.escape(x)}(?![\w-])", rows) for x in (n, Path(n).name)) or any(  # noqa: E731
        re.search(rf"(?<![\w./-]){re.escape(p.as_posix())}/(?:\*|`|,|\s|$)", rows) for p in Path(n).parents if p.as_posix() != ".")
    game = [n for n in code_files(root) if not TESTS.search(n)]
    return [n for n in game if not said(n)], len(game)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("root", nargs="?", default=None)
    p.add_argument("--숫자", dest="numbers", metavar="파일")
    p.add_argument("--빠진것", dest="left", action="store_true")
    a = p.parse_args()
    root = Path(a.root).resolve() if a.root else find_root()
    if a.numbers:
        found = numbers(read(root, a.numbers))
        print("\n".join(f"{i}: {n} = {v}" for i, n, v in found[:200]) or "찾은 숫자가 없음")
        if len(found) > 200:
            print(f"그 밖에 {len(found) - 200}개")
        return 0
    if a.left:
        lost, total = unwritten(root)
        if lost is None:
            print("docs/built.md가 없음. templates/built.md로 만들기", file=sys.stderr)
            return 2
        print(f"코드 {total}개 가운데 {total - len(lost)}개를 적음" + ("" if not lost else ". 아직 적지 않은 것:\n" + "\n".join(f"- {n}" for n in lost)))
        return 1 if lost else 0
    if not code_files(root):
        print("읽을 게임 코드가 없음", file=sys.stderr)
        return 2
    print(report(root))
    return 0


if __name__ == "__main__":
    sys.exit(main())
