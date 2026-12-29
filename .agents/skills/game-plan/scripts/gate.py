#!/usr/bin/env python3
"""개발 잠금 훅. AI가 파일을 고치거나 명령을 실행하기 직전에 불린다.

- 기획이 승인되지 않았으면 게임 파일 수정을 막는다. 문서 수정은 막지 않는다.
- AI가 승인란을 채우려 하면 Claude Code에서는 사용자에게 묻고, Codex(--codex)에서는 막는다.
사람이 직접 고치는 것에는 관여하지 않는다.
"""
import json
import os
import re
import shlex
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from check import APPROVAL, check, in_progress, later_items, light_reasons, link, waits  # noqa: E402

CODEX = "--codex" in sys.argv
GAME_EXT = {
    # Unity
    ".cs", ".asmdef", ".shader", ".hlsl", ".cginc", ".compute", ".shadergraph", ".unity", ".prefab", ".asset", ".mat",
    ".anim", ".controller", ".inputactions", ".uxml", ".uss",
    # Godot, Unreal, Roblox, GameMaker
    ".gd", ".tscn", ".tres", ".gdshader", ".uasset", ".umap", ".uproject", ".luau", ".rbxl", ".rbxlx", ".rbxm", ".gml", ".yy", ".yyp",
    # 웹, 앱, 그 밖의 코드와 글
    ".js", ".jsx", ".mjs", ".ts", ".tsx", ".css", ".html", ".vue", ".svelte", ".glsl", ".wgsl", ".frag", ".vert",
    ".lua", ".rs", ".cpp", ".cc", ".h", ".hpp", ".kt", ".swift", ".dart", ".java", ".go", ".rpy", ".ink", ".yarn", ".tmx",
}
UNITY_DIRS = {"Assets", "Packages", "ProjectSettings"}
# 그 폴더에 이 파일이 있으면 그 엔진의 프로젝트다. (표시, 게임 파일이 있는 폴더. None이면 글 문서를 뺀 전부)
ENGINES = (
    ("project.godot", None),
    ("*.yyp", None),
    ("*.uproject", {"Content", "Source", "Config", "Plugins"}),
    ("ProjectSettings", UNITY_DIRS),
    ("default.project.json", {"src", "places", "assets"}),
    ("package.json", {"src", "public", "assets", "data"}),
)
PLAIN = {".md", ".txt", ".gitignore", ".gitattributes", ".gitkeep", ".editorconfig", ""}
FREE_DIRS = {"docs", ".claude", ".agents", ".codex", ".github", ".git"}
MCP_ENGINE = re.compile(r"unity|godot|unreal|roblox|game_?maker|gms|uefn", re.I)
EXTRA = {"폴더": [], "확장자": [], "빼기": []}  # docs/gate.json에서 읽음
DOC_WORD = re.compile(r"docs/[^\s'\"]*\.md|(?:plan|game-card)\.md")
# 파일을 읽거나, 이 컴퓨터의 게임 파일을 바꾸지 않는 명령
READ_ONLY = {
    "cat", "head", "tail", "less", "more", "ls", "grep", "rg", "wc", "file", "stat", "du", "tree", "diff", "cmp",
    "pwd", "echo", "printf", "true", "false", "sort", "uniq", "cut", "tr", "jq", "awk", "test", "[", "[[", "basename",
    "dirname", "realpath", "readlink", "which", "gh", "curl", "open", "code", "sleep", "export", "read", "md5", "shasum",
    "sha256sum",
}
GIT_WRITES = {"checkout", "restore", "reset", "rm", "mv", "clean", "apply", "stash", "switch"}
CODE_RUNNERS = {"python", "python3", "node", "perl", "ruby", "osascript", "deno", "bun"}
SHELLS = {"sh", "bash", "zsh", "eval"}
PREFIXES = {"sudo", "env", "time", "nohup", "command", "exec", "then", "do", "else", "if", "while", "!", "{"}
OPERATOR = set(";<>|&()\n")
# PowerShell. 이름은 소문자로 견준다. 앞에 paths가 없어도 파이프로 받은 파일을 바꾸는 명령은 PS_WRITES
PS_READ = READ_ONLY | {
    "get-content", "gc", "type", "get-childitem", "gci", "dir", "select-string", "sls", "test-path", "get-item", "gi",
    "resolve-path", "rvpa", "split-path", "join-path", "get-filehash", "measure-object", "measure", "select-object", "select",
    "where-object", "where", "?", "sort-object", "group-object", "format-table", "ft", "format-list", "fl", "write-output",
    "write-host", "compare-object", "convertfrom-json", "convertto-json", "invoke-item", "ii", "findstr", "get-location", "gl",
    "foreach-object", "%", "foreach", "if", "param", "import-csv", "get-itemproperty", "get-acl", "start-sleep",
}
PS_WRITES = {
    "set-content", "sc", "add-content", "ac", "clear-content", "clc", "out-file", "tee-object", "tee", "new-item", "ni", "remove-item",
    "ri", "rm", "del", "erase", "rd", "rmdir", "move-item", "mi", "mv", "move", "copy-item", "cpi", "cp", "copy", "rename-item", "rni",
    "ren", "set-itemproperty", "export-csv", "expand-archive",
}
PS_CONTENT = {"set-content", "sc", "add-content", "ac", "out-file", "new-item", "ni", "tee-object", "tee"}
PS_HERE = re.compile(r"@(['\"])[ \t]*\r?\n.*?^\1@", flags=re.M | re.S)
PS_NET = re.compile(r"(?:Write|Append|Delete|Move|Copy|Replace|Create)\w*\s*\(", re.I)
HEREDOC = re.compile(r"<<-?[ \t]*(['\"]?)(\w+)\1([^\n]*)\n(.*?)(?:^[ \t]*\2[ \t]*$|\Z)", flags=re.M | re.S)
READ_MCP = re.compile(r"(?:^|_)(?:get|list|read|find|search|console|logs?|screenshot|capture|status|info|docs?|describe|inspect|run_tests?)(?:_|$)")


def answer(decision, reason):
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": decision, "permissionDecisionReason": reason,
    }}, ensure_ascii=False))
    sys.exit(0)


def find_root(cwd):
    run = subprocess.run(["git", "-C", cwd, "rev-parse", "--show-toplevel"], capture_output=True, text=True, encoding="utf-8")
    if run.returncode == 0:
        return Path(run.stdout.strip()).resolve()
    return Path(os.environ.get("CLAUDE_PROJECT_DIR") or cwd).resolve()


def locate(root, cwd, name):
    """저장소 안의 상대 경로. 밖이면 None."""
    p = Path(name).expanduser()
    p = Path(os.path.normpath(str(p if p.is_absolute() else Path(cwd) / p)))
    for base in (p, p.parent.resolve() / p.name):
        try:
            return base.relative_to(root)
        except ValueError:
            continue
    return None


def load_extra(root):
    """엔진 표에 없는 도구나 종이 게임은 docs/gate.json에 게임 파일을 적는다."""
    path = root / "docs" / "gate.json"
    if path.exists():
        given = json.loads(path.read_text(encoding="utf-8"))
        for k in EXTRA:
            EXTRA[k] = [str(x).strip("/") for x in given.get(k, [])]


def game_word():
    """다른 언어로 된 코드 조각에서 게임 파일을 가리키는 낱말"""
    exts = sorted(GAME_EXT | {e if e.startswith(".") else "." + e for e in EXTRA["확장자"]}, key=len, reverse=True)
    dirs = "|".join(map(re.escape, [*UNITY_DIRS, *EXTRA["폴더"]]))
    return re.compile(rf"(?<![\w.-])(?:{dirs})/|[\w/.-]+(?:" + "|".join(map(re.escape, exts)) + r")(?![A-Za-z0-9_])")


def engine_dirs(root, rel):
    """(그 파일을 품은 엔진 프로젝트의 폴더 깊이, 게임 폴더들). 없으면 None"""
    for depth in range(len(rel.parts) - 1, -1, -1):
        base = root.joinpath(*rel.parts[:depth])
        for sign, dirs in ENGINES:
            if any(base.glob(sign)) if "*" in sign else (base / sign).exists():
                return depth, dirs
    return None


def is_game(root, rel):
    if rel is None or not rel.parts or rel.parts[0] in FREE_DIRS:
        return False
    path, suffix = rel.as_posix(), rel.suffix.lower()
    under = lambda names: any(path == n or path.startswith(n + "/") for n in names)  # noqa: E731
    if under(EXTRA["빼기"]):
        return False
    if under(EXTRA["폴더"]) or suffix.lstrip(".") in {e.lstrip(".") for e in EXTRA["확장자"]} - {""}:
        return True
    if rel.parts[0] in UNITY_DIRS or suffix in GAME_EXT:
        return True
    found = engine_dirs(root, rel)
    if not found:
        return suffix == ".py" and rel.parts[0] not in ("tools", "sim")
    depth, dirs = found
    if dirs is None:
        return suffix not in PLAIN
    return len(rel.parts) > depth + 1 and rel.parts[depth] in dirs


def is_doc(rel):
    return rel is not None and rel.parts[:1] == ("docs",) and rel.suffix == ".md"


def plan_files(root):
    docs = root / "docs"
    if (docs / "plan.md").exists():
        return [docs / "plan.md"]
    card, design = docs / "game-card.md", docs / "design"
    files = sorted(design.glob("*.md"))
    # 진행 중인 명세서가 있으면 그 명세서가 쓰는 모듈만 본다. 다른 모듈은 기획 중이어도 된다.
    wanted = wanted_modules(root)
    files = [f for f in files if any(f.stem.startswith(c) for c in wanted)] or [
        f for f in files if not waits(f.read_text(encoding="utf-8"))]
    return ([card] if card.exists() else []) + files


def wanted_modules(root):
    """진행 중인 명세서들이 쓰는 기획 모듈"""
    status, wanted = root / "docs" / "STATUS.md", set()
    for spec in in_progress(status.read_text(encoding="utf-8")) if status.exists() else []:
        spec = root / "docs" / "dev" / f"{spec}.md"
        codes = re.search(r"^기획 코드:(.*)$", spec.read_text(encoding="utf-8"), flags=re.M) if spec.exists() else None
        wanted |= set(re.findall(r"[A-Z]+-\d\d", codes.group(1))) if codes else set()
    return wanted


def lock_reasons(root):
    if link(root)[0] == "가볍게":
        return light_reasons(root)
    files = plan_files(root)
    if not files:
        return ["기획서가 없음 (docs/plan.md 또는 docs/design/)"]
    out = []
    for f in files:
        problems = check(f)
        problems = ["정할 항목이 하나도 없음"] if problems is None else problems
        out += [f"{f.relative_to(root)}: {x}" for x in problems]
        later = later_items(f.read_text(encoding="utf-8"))
        out += [f"{c}: 재미 관문 뒤로 미룬 것을 먼저 정해야 만들 수 있음 ({', '.join(later[c][:3])})"
                for c in sorted(wanted_modules(root)) if c in later]
    return out


def deny_locked(what, reasons):
    shown = "\n".join(f"- {r}" for r in reasons[:8])
    more = f"\n- 그 밖에 {len(reasons) - 8}개" if len(reasons) > 8 else ""
    answer("deny", f"개발 잠김: {what}\n{shown}{more}\n"
                   "다른 방법으로 게임 파일을 고치지 마세요. 사용자에게 부족한 것, 그래서 막히는 항목, 결정할 것을 "
                   "질문하고, 기획서를 채운 뒤 승인받으세요.")


def guard_approval(changed):
    if not changed:
        return
    if CODEX:
        answer("deny", "승인은 사용자만 할 수 있습니다. 확인받을 내용을 보여 주고, 사용자에게 터미널에서 "
                       "approve.py를 직접 실행해 달라고 하세요.")
    answer("ask", "기획 승인란을 바꾸려고 합니다. 기획 내용을 확인했고 승인할 때만 허용하세요.")


LOOSE = re.compile(r"^- (?:연결:[ \t]*가볍게|잠금:[ \t]*끔)", flags=re.M)


def guard_lock(loosened):
    """잠금을 끄거나 가벼운 연결로 바꾸는 것도 사용자만 정한다"""
    if not loosened:
        return
    if CODEX:
        answer("deny", "잠금을 끄거나 연결 방식을 바꾸는 것은 사용자만 할 수 있습니다. 사용자에게 터미널에서 init.py를 직접 실행해 달라고 하세요.")
    answer("ask", "개발 잠금을 끄거나 느슨하게 바꾸려고 합니다. 직접 말한 것이 맞을 때만 허용하세요.")


def approvals(text):
    return APPROVAL.findall(text)


def by_file(data, tool, cwd, root):
    """(고치는 파일들, 승인란이 바뀌는지, 잠금이 느슨해지는지)"""
    inp = data.get("tool_input") or {}
    if tool == "apply_patch":
        patch = inp.get("command") or inp.get("input") or ""
        names = re.findall(r"^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$", patch, flags=re.M)
        minus = re.findall(r"^-(승인:.*)$", patch, flags=re.M)
        plus = re.findall(r"^\+(승인:.*)$", patch, flags=re.M)
        return ([n.strip() for n in names], any(re.search(r"\d{4}-\d{2}-\d{2}", x) and x not in minus for x in plus),
                bool(LOOSE.search(re.sub(r"(?m)^\+", "", "\n".join(re.findall(r"^\+.*$", patch, flags=re.M))))))
    name = inp.get("file_path") or inp.get("notebook_path") or ""
    changed = loosened = False
    rel = locate(root, cwd, name) if name else None
    if is_doc(rel):
        f = root / rel
        before = f.read_text(encoding="utf-8") if f.exists() else ""
        if tool == "Write":
            after = inp.get("content") or ""
        else:
            count = -1 if inp.get("replace_all") else 1
            after = before.replace(inp.get("old_string") or "\0", inp.get("new_string") or "", count)
        new = [x for x in approvals(after) if x not in approvals(before)]
        changed = any(re.search(r"\d{4}-\d{2}-\d{2}", x) for x in new)
        loosened = rel.as_posix() == "docs/STATUS.md" and len(LOOSE.findall(after)) > len(LOOSE.findall(before))
    return [name] if name else [], changed, loosened


def writes(command, cwd, hit, word):
    """명령이 hit(경로)인 파일에 쓰는지. 글 속에 이름만 나오는 것은 세지 않는다.

    word: 다른 언어로 된 코드 조각에서 그 파일을 가리키는 낱말. 코드 조각은 읽는지 쓰는지 알 수 없어 쓴다고 본다.
    """
    bodies = []

    def cut(m):
        bodies.append(m.group(4))
        return f" <<HERE{len(bodies) - 1} {m.group(3)}\n"

    plain = HEREDOC.sub(cut, command)
    for inner in re.findall(r"\$\(((?:[^()]|\([^()]*\))*)\)", plain) + re.findall(r"`([^`]*)`", plain):
        if writes(re.sub(r"<<HERE\d+", "", inner), cwd, hit, word):
            return True
    lexer = shlex.shlex(plain, posix=True, punctuation_chars=";<>|&()\n")
    lexer.whitespace, lexer.commenters = " \t\r", ""
    lexer.whitespace_split = True
    tokens = list(lexer)

    parts, part = [], []
    for t in tokens:
        if t and set(t) <= OPERATOR and not set(t) & set("<>"):
            parts.append(part)
            part = []
        else:
            part.append(t)
    parts.append(part)

    for part in parts:
        words, target, i = [], None, 0
        while i < len(part):
            t = part[i]
            if t and set(t) <= OPERATOR:
                nxt = part[i + 1] if i + 1 < len(part) else ""
                if ">" in t and hit(cwd, nxt):
                    return True
                if "<" in t and nxt.startswith("HERE") and nxt[4:].isdigit():
                    target = bodies[int(nxt[4:])]
                i += 2
                continue
            words.append(t)
            i += 1
        while words and (words[0] in PREFIXES or re.match(r"^\w+=", words[0])):
            words = words[1:]
        if not words:
            continue
        name, args = os.path.basename(words[0]), words[1:]
        paths = [a for a in args if not a.startswith("-") and hit(cwd, a)]
        if name == "cd":
            cwd = os.path.normpath(os.path.join(cwd, os.path.expanduser(args[0]))) if args else cwd
        elif name in SHELLS:
            code = [a for a in args if " " in a] + ([target] if target else [])
            if any(writes(c, cwd, hit, word) for c in code):
                return True
        elif name in CODE_RUNNERS:
            code = [a for a in args if re.search(r"[\s(]", a)] + ([target] if target else [])
            if any(word.search(c) for c in code) or (name == "perl" and paths):
                return True
        elif name == "git":
            rest = [a for i, a in enumerate(args) if not a.startswith("-") and (i == 0 or args[i - 1] != "-C")]
            if rest and rest[0] in GIT_WRITES and paths:
                return True
        elif name in ("cp", "rsync", "ln", "install"):
            if "-t" in args and paths or args and hit(cwd, args[-1]):
                return True
        elif name == "sed":
            if any(re.match(r"^(-[a-zA-Z]*i|--in-place)", a) for a in args) and paths:
                return True
        elif name == "find":
            if paths and any(a in ("-delete", "-exec", "-execdir", "-ok") for a in args):
                run = next((args[i + 1] for i, a in enumerate(args[:-1]) if a.startswith(("-exec", "-ok"))), "rm")
                if run not in READ_ONLY:
                    return True
        elif name == "xargs":
            run = next((a for a in args if not a.startswith("-") and not a.isdigit()), "")
            if run not in READ_ONLY and any(hit(cwd, t) for t in tokens):
                return True
        elif name not in READ_ONLY and paths:
            return True
    return False


def bash_writes(command, cwd, hit, word):
    try:
        return writes(command, cwd, hit, word)
    except (ValueError, RecursionError, IndexError):
        # 따옴표가 맞지 않는 등 읽을 수 없으면, 이름이 나오는지로 판단한다.
        return bool(word.search(command))


def powershell_writes(command, cwd, hit, word):
    """PowerShell 명령이 hit(경로)인 파일에 쓰는지. 여러 줄 글(here-string)의 내용은 보지 않는다."""
    plain = re.sub(r"`\r?\n", " ", PS_HERE.sub("''", command))
    fixed = lambda s: s.strip("'\"").replace("\\", "/")  # noqa: E731

    def here(name):
        outside = name.lower().startswith("$env:") or os.name != "nt" and re.match(r"[A-Za-z]:/", name)
        return not outside and hit(cwd, name)

    seen = False  # 같은 줄의 앞 명령이 게임 파일을 가리켰는지
    for token in re.finditer(r"""(?P<end>;|&&|\|\||\r?\n|[{}])|(?P<pipe>\|)|(?P<cmd>(?:'[^']*'|"[^"]*"|[^;|&\n{}'"]|&(?!&))+)""", plain):
        if token.group("end"):
            seen = seen and token.group("end") in "{}"  # ForEach-Object { ... } 안에서는 앞의 파일을 물려받는다
            continue
        if token.group("pipe"):
            continue
        part = re.sub(r"^\s*(?:\$[\w:.]+\s*[+]?=\s*|&\s*|\(+)*", "", token.group("cmd"))
        for target in re.findall(r"(?:\d|\*)?>>?\s*('[^']*'|\"[^\"]*\"|[^\s>]+)", re.sub(r"'[^']*>[^']*'|\"[^\"]*>[^\"]*\"", "''", part)):
            if here(fixed(target)):
                return True
        words = [fixed(w) for w in re.findall(r"(?:'[^']*'|\"[^\"]*\"|[^\s'\",()=])+", part)]
        if not words:
            continue
        name, args = re.sub(r"\.exe$", "", os.path.basename(words[0]).lower()), words[1:]
        paths = [a for a in args if not a.startswith("-") and here(a)]
        if part.lstrip().startswith("[") or re.match(r"\(?\[", part):
            if PS_NET.search(part) and word.search(part.replace("\\", "/")):
                return True
        elif name in ("cd", "sl", "set-location", "push-location", "pushd") and args:
            cwd = os.path.normpath(os.path.join(cwd, next((a for a in args if not a.startswith("-")), ".")))
        elif name in {"powershell", "pwsh", "cmd", "invoke-expression", "iex"} | SHELLS:
            if powershell_writes(" ".join(a for a in args if not a.startswith(("-", "/"))), cwd, hit, word):
                return True
        elif name in CODE_RUNNERS | {"py"}:
            if any(word.search(a) for a in args if re.search(r"[\s(]", a)):
                return True
        elif name == "git":
            rest = [a for i, a in enumerate(args) if not a.startswith("-") and (i == 0 or args[i - 1] != "-C")]
            if rest and rest[0] in GIT_WRITES and paths:
                return True
        elif name in ("copy-item", "cpi", "cp", "copy"):
            plain_args = [a for i, a in enumerate(args) if not a.startswith("-") and (i == 0 or args[i - 1].lower() not in ("-path", "-literalpath"))]
            if plain_args and here(plain_args[-1]):
                return True
        elif name in PS_CONTENT:  # 넣을 글이 아니라 쓸 곳만 본다
            named = [args[i + 1] for i, a in enumerate(args[:-1]) if a.lower() in ("-path", "-literalpath", "-filepath")]
            if any(map(here, named or [a for a in args if not a.startswith("-")][:1])):
                return True
        elif name in PS_WRITES and (paths or seen):
            return True
        elif name not in PS_READ | PS_WRITES and paths:
            return True
        seen = seen or bool(paths)
    return False


def runs_approve(command):
    """approve.py를 실행하는지. 이름만 적은 것은 세지 않는다."""
    bare = HEREDOC.sub(" ", command)
    bare = re.sub(r"'[^']*\s[^']*'|\"[^\"]*\s[^\"]*\"", " ", bare)
    return bool(re.search(r"(?:^|[\s;&|(])(?:(?:python3?|py)(?:\.exe)?\s+(?:-\S+\s+)*)?[^\s;&|]*approve\.py['\"]?(?:\s|$)", bare)
                and not re.match(r"^\s*(?:cat|less|head|tail|grep|rg|ls|git|sed -n)\b", bare))


def main():
    try:
        data = json.load(sys.stdin)
        tool, cwd = data["tool_name"], data.get("cwd") or os.getcwd()
    except (ValueError, KeyError, TypeError):
        print("개발 잠금 훅이 입력을 읽지 못해 막았습니다.", file=sys.stderr)
        return 2
    root = find_root(cwd)
    try:
        load_extra(root)
    except (ValueError, AttributeError, TypeError) as e:
        print(f"docs/gate.json을 읽지 못해 막았습니다: {e}", file=sys.stderr)
        return 2

    if tool in ("Bash", "PowerShell"):
        shell_writes = powershell_writes if tool == "PowerShell" else bash_writes
        command = (data.get("tool_input") or {}).get("command") or ""
        signs = re.search(r"승인:[^\n]*\d{4}-\d{2}-\d{2}", command) and shell_writes(
            command, cwd, lambda c, n: is_doc(locate(root, c, n)), DOC_WORD)
        guard_approval(runs_approve(command) or bool(signs))
        guard_lock(re.search(r"init\.py[^;&|\n]*--(?:잠금[ =]+['\"]?끔|연결[ =]+['\"]?가볍게)", HEREDOC.sub(" ", command)) or re.search(LOOSE.pattern[1:], command) and shell_writes(
            command, cwd, lambda c, n: is_doc(locate(root, c, n)), DOC_WORD))
        editor = re.search(r"(?:^|[;&|(]\s*)(?:unity(?:-cli)?\s+(?:command|eval)|(?:\S+/)?gm-cli\S*\s+(?:init|resourcetool))\b", command)
        if editor or shell_writes(command, cwd, lambda c, n: is_game(root, locate(root, c, n)), game_word()):
            reasons = lock_reasons(root)
            if reasons:
                deny_locked("게임 파일을 바꿀 수 있는 명령입니다.", reasons)
        return 0

    if tool.startswith("mcp__"):
        if MCP_ENGINE.search(tool) and not READ_MCP.search(tool.split("__")[-1].lower()):
            reasons = lock_reasons(root)
            if reasons:
                deny_locked("게임 에디터를 바꿀 수 있는 도구입니다.", reasons)
        return 0

    if tool in ("Edit", "Write", "NotebookEdit", "MultiEdit", "apply_patch"):
        names, approving, loosened = by_file(data, tool, cwd, root)
        game = [n for n in names if is_game(root, locate(root, cwd, n))]
        if game:
            reasons = lock_reasons(root)
            if reasons:
                deny_locked(f"{', '.join(game[:3])} 수정을 막았습니다.", reasons)
        guard_approval(approving)
        guard_lock(loosened)
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except Exception as e:  # noqa: BLE001  훅이 고장 나면 통과시키지 않고 까닭을 알린다
        print(f"개발 잠금 훅이 고장 나서 막았습니다: {type(e).__name__}: {e}", file=sys.stderr)
        code = 2
    sys.exit(code)
