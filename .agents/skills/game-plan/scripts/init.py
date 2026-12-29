#!/usr/bin/env python3
"""저장소에 이 도구를 설치하거나 새 버전으로 갱신한다. 여러 번 실행해도 된다.

  init.py <저장소 폴더> [--엔진 godot]   새 게임에 설치하거나, 이미 연결한 저장소를 새 버전으로 갱신
  init.py <저장소 폴더> --연결 가볍게     원래 문서를 그대로 쓰고 STATUS와 작업 규칙만 더함
  init.py <저장소 폴더> --연결 전부       양식, 스킬 사본, 잠금까지. 만들던 게임이면 기획을 승인받을 때까지 잠금은 끔
  init.py <저장소 폴더> --잠금 켬|끔      연결한 뒤 잠금만 바꿈
  init.py <저장소 폴더> --보기      바꾸지 않고 무엇이 바뀔지만
  init.py <저장소 폴더> --규칙      옛 AGENTS.md의 '일하는 순서'와 'Git'을 새 공통 규칙으로 바꿈
넣는 것: 스킬 사본(.claude, .agents), 훅 설정, AGENTS.md, CLAUDE.md, docs/의 빈 양식.
가벼운 연결이 넣는 것: AGENTS.md, CLAUDE.md, docs/STATUS.md
만들던 게임인데 연결 방식을 고르지 않았으면 아무것도 바꾸지 않고 멈춘다(종료 코드 3).
이미 있는 AGENTS.md는 '게임 기획 도구의 규칙' 표시 안쪽만 고치고, docs/ 문서는 STATUS의 '연결'과 '잠금' 두 줄 말고는 고치지 않는다. 훅 설정은 이 도구의 것만 바꾸고 나머지는 남긴다.
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import docs  # noqa: E402,F401  (글자 인코딩 설정)
from check import link  # noqa: E402

SKILL = Path(__file__).resolve().parent.parent
COPIES = (".claude/skills/game-plan", ".agents/skills/game-plan")
HOOKS = ((".claude/settings.json", "claude-settings.json"), (".codex/hooks.json", "codex-hooks.json"))
SKIP = {"__pycache__", "tests", ".DS_Store"}
BLANKS = (("agents.md", "AGENTS.md"), ("status.md", "docs/STATUS.md"), ("credits.md", "docs/credits.md"),
          ("style-guide.md", "docs/style-guide.md"))
# 이름: (알아보는 표시, 저장소에 올리지 않을 것)
ENGINES = {
    "unity": (("ProjectSettings/ProjectVersion.txt",), ("[Ll]ibrary/", "[Tt]emp/", "[Oo]bj/", "[Ll]ogs/", "[Uu]ser[Ss]ettings/", "[Bb]uild*/")),
    "godot": (("project.godot",), (".godot/", "*.translation", "export/")),
    "unreal": (("*.uproject",), ("Binaries/", "DerivedDataCache/", "Intermediate/", "Saved/")),
    "roblox": (("default.project.json", "*.rbxl", "*.rbxlx"), ("*.rbxl.lock", "sourcemap.json")),
    "gamemaker": (("*.yyp",), ("*.resource_order", "options/*/temp/")),
    "web": (("package.json", "index.html"), ("node_modules/", "dist/", ".env")),
    "paper": (("rules",), ()),
    "other": ((), ()),
}
LIGHT = (("agents-light.md", "AGENTS.md"), ("status-light.md", "docs/STATUS.md"))
FOLDERS = ("docs/dev", "docs/look")
CHOICE = """이미 만들던 게임이라 연결 방식을 먼저 고른다. 아무것도 바꾸지 않았다. 사용자에게 물을 것 (guide/adopt.md):

1. 어떻게 연결할까요?
   - 가볍게: 쓰던 문서를 그대로 쓰고 docs/STATUS.md와 짧은 작업 규칙만 더함. 바로 이어서 만들 수 있음
   - 전부: 기획서를 이 도구의 양식으로 옮김. 기법 대입, 명세서, 누락 검사, 잠금을 모두 씀. 옮기는 시간이 듦
2. 전부라면 기획은 무엇으로 쓸까요?
   - 기획서를 줄게: 파일, 링크, 붙여 넣기, 저장소 안의 문서
   - 게임을 읽어서 써 줘: 코드와 화면을 읽고 쓴 뒤, 코드로 알 수 없는 것만 물음

고른 뒤: init.py <폴더> --연결 가볍게  또는  --연결 전부"""
RULES = re.compile(r"<!-- game-plan 규칙:.*?<!-- game-plan 규칙 끝 -->", flags=re.S)
OURS = ("일하는 순서", "Git")  # 어느 게임이나 같은 두 절. 나머지는 그 게임의 규칙이라 건드리지 않는다


def files_in(folder):
    return {p.relative_to(folder).as_posix(): p for p in sorted(folder.rglob("*"))
            if p.is_file() and not SKIP & set(p.relative_to(folder).parts)}


def version(folder):
    p = folder / "VERSION"
    return p.read_text(encoding="utf-8").strip() if p.exists() else ("4보다 전" if folder.exists() else "없음")


def detect(root):
    """저장소나 바로 아래 폴더에서 엔진을 알아본다."""
    for name, (signs, _) in ENGINES.items():
        if any(any(root.glob(s)) or any(root.glob(f"*/{s}")) for s in signs):
            return name
    return None


def engine_rules(name):
    text = (SKILL / "engines" / f"{name}.md").read_text(encoding="utf-8")
    m = re.search(r"^## AGENTS에 넣을 것\n+(.*?)(?=^## )", text, flags=re.M | re.S)
    return text.splitlines()[0].lstrip("# "), m.group(1).strip()


class Work:
    def __init__(self, root, dry):
        self.root, self.dry, self.log = root, dry, []

    def write(self, rel, text):
        path = self.root / rel
        old = path.read_text(encoding="utf-8") if path.exists() else None
        if old == text:
            return
        self.log.append(f"{'고침' if old is not None else '만듦'}  {rel}")
        if not self.dry:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")

    def copy_skill(self, rel):
        dest = self.root / rel
        if dest.resolve() == SKILL:
            return
        new, old, was = files_in(SKILL), files_in(dest) if dest.exists() else {}, version(dest)
        changed = [f for f, p in new.items() if f not in old or old[f].read_bytes() != p.read_bytes()]
        gone = [f for f in old if f not in new]
        if not changed and not gone:
            return
        self.log.append(f"스킬  {rel}: {was} → {version(SKILL)} (넣거나 바꾼 파일 {len(changed)}개, 뺀 파일 {len(gone)}개)")
        if self.dry:
            return
        for f in changed:
            (dest / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(new[f], dest / f)
        for f in gone:
            (dest / f).unlink()

    def merge_hooks(self, rel, template):
        want = json.loads((SKILL / "templates" / "hooks" / template).read_text(encoding="utf-8"))
        path = self.root / rel
        have = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        for event, groups in want["hooks"].items():
            kept = [g for g in have.get("hooks", {}).get(event, []) if "game-plan/scripts/gate.py" not in json.dumps(g)]
            have.setdefault("hooks", {})[event] = kept + groups
        if path.exists() and json.loads(path.read_text(encoding="utf-8")) == have:
            return
        self.write(rel, json.dumps(have, ensure_ascii=False, indent=2) + "\n")

    def drop_hooks(self, rel):
        path = self.root / rel
        if not path.exists() or "game-plan/scripts/gate.py" not in path.read_text(encoding="utf-8"):
            return
        have = json.loads(path.read_text(encoding="utf-8"))
        for event, groups in list(have.get("hooks", {}).items()):
            have["hooks"][event] = [g for g in groups if "game-plan/scripts/gate.py" not in json.dumps(g)]
            if not have["hooks"][event]:
                del have["hooks"][event]
        if not have.get("hooks"):
            have.pop("hooks", None)
        self.write(rel, json.dumps(have, ensure_ascii=False, indent=2) + "\n")


def linked(root):
    """전에 이 도구를 연결한 저장소인지. 번호가 낮은 판은 STATUS에 연결 방식을 적지 않았다"""
    mode = link(root)[0]
    if mode in ("가볍게", "전부"):
        return mode
    old = [root / "docs/STATUS.md", root / "docs/plan.md", root / "docs/design", *(root / c for c in COPIES)]
    return "전부" if any(p.exists() for p in old) else None


def has_game(root):
    """빈 프로젝트가 아니라 만들던 게임인지. 엔진이 새 프로젝트에 넣어 주는 코드는 두 개를 넘지 않는다"""
    from scan import TESTS, code_files
    return len([n for n in code_files(root) if not TESTS.search(n)]) > 2


def set_link(text, mode, locked):
    """STATUS의 '연결'과 '잠금' 두 줄만 고친다"""
    want = f"- 연결: {mode}\n- 잠금: {'켬' if locked else '끔'}\n"
    bare = re.sub(r"(?m)^- (?:연결|잠금):.*\n", "", text)
    return re.sub(r"(?m)^## 지금[ \t]*\n\n?", lambda m: m.group(0).rstrip("\n") + "\n\n" + want, bare, count=1)


def new_rules(text, force, mode="전부", chosen=False):
    """AGENTS.md의 공통 규칙을 새 것으로. (새 글, 알릴 것). 이 게임만의 규칙은 그대로 둔다."""
    source = "agents-light.md" if mode == "가볍게" else "agents.md"
    block = RULES.search((SKILL / "templates" / source).read_text(encoding="utf-8")).group(0)
    if RULES.search(text):
        return RULES.sub(lambda _: block, text, count=1), ""
    if not force and chosen:
        return text.rstrip() + "\n\n" + block + "\n", ("AGENTS.md의 원래 규칙은 그대로 두고 끝에 이 도구의 규칙을 더함. "
                                                       "서로 다른 말이 있으면 원래 규칙이 먼저")
    parts = re.split(r"(?m)^(?=## )", text)
    old = [i for i, x in enumerate(parts) if x[3:].split("\n")[0].strip() in OURS]
    if not force:
        return text, ("AGENTS.md의 '일하는 순서'와 'Git'은 옛 규칙일 수 있음. `init.py . --규칙`으로 두 절만 새 규칙으로 바꿈" if old else
                      "AGENTS.md에 이 도구의 규칙이 없음. `init.py . --규칙`으로 넣음")
    at = old[0] if old else len(parts)
    keep = [x for i, x in enumerate(parts) if i not in old]
    new = "".join(keep[:at]).rstrip() + "\n\n" + block + "\n\n" + "".join(keep[at:])
    return new.rstrip() + "\n", "AGENTS.md의 규칙을 바꿈. git diff로 보고, 빠진 줄 가운데 이 게임만의 규칙이 있으면 '지킬 것'으로 옮기기"


def lock_for(root, a, mode, was, playing):
    """잠금을 켤지. 만들던 게임을 옮기는 동안에는 켜지 않는다. 켜면 기획을 다 쓸 때까지 아무것도 고칠 수 없다"""
    if a.lock:
        return a.lock == "켬"
    now = link(root)[1]
    if mode == was and now in ("켬", "끔"):
        return now == "켬"
    if mode == "가볍게":
        return False
    if was == "전부":
        return True  # 연결 방식을 적지 않던 판에서 올라옴
    from gate import lock_reasons
    return not playing or not lock_reasons(root)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("root")
    p.add_argument("--엔진", dest="engine", choices=ENGINES)
    p.add_argument("--보기", dest="dry", action="store_true")
    p.add_argument("--규칙", dest="rules", action="store_true")
    p.add_argument("--연결", dest="link", choices=("가볍게", "전부"))
    p.add_argument("--잠금", dest="lock", choices=("켬", "끔"))
    a = p.parse_args()
    root = Path(a.root).resolve()
    if not root.is_dir():
        print(f"폴더가 없음: {root}", file=sys.stderr)
        return 2
    w = Work(root, a.dry)
    for rel, _ in HOOKS:
        try:
            json.loads((root / rel).read_text(encoding="utf-8")) if (root / rel).exists() else None
        except json.JSONDecodeError as e:
            print(f"{rel}을(를) 읽을 수 없어 아무것도 바꾸지 않고 멈춤: {e}", file=sys.stderr)
            return 2
    was, playing = linked(root), has_game(root)
    if not a.link and not was and playing:
        print(CHOICE)
        return 3
    mode = a.link or was or "전부"
    light, locked, why = mode == "가볍게", lock_for(root, a, mode, was, playing), ""
    if not locked and not light and not a.lock:
        why = "잠금은 아직 끔. 기획을 옮기고 승인받은 뒤 `init.py . --잠금 켬`"
    for rel, template in HOOKS:
        w.merge_hooks(rel, template) if locked else w.drop_hooks(rel)
    engine = a.engine or detect(root)
    for rel in COPIES:
        if not light or locked or (root / rel).exists():
            w.copy_skill(rel)
    had_agents, had_status = (root / "AGENTS.md").exists(), (root / "docs/STATUS.md").exists()
    for template, rel in LIGHT if light else BLANKS:
        if (root / rel).exists():
            continue
        text = (SKILL / "templates" / template).read_text(encoding="utf-8")
        if rel == "AGENTS.md" and engine:
            title, rules = engine_rules(engine)
            text = re.sub(r"## 엔진\n+\(init\.py[^\n]*\)", lambda _: f"## 엔진: {title}\n\n{rules}", text)
        w.write(rel, set_link(text, mode, locked) if rel == "docs/STATUS.md" else text)
    if had_status and (a.link or a.lock or link(root)[0]):
        w.write("docs/STATUS.md", set_link((root / "docs/STATUS.md").read_text(encoding="utf-8"), mode, locked))
    note = ""
    if had_agents:
        text, note = new_rules((root / "AGENTS.md").read_text(encoding="utf-8"), a.rules, mode, bool(a.link))
        w.write("AGENTS.md", text)
    if engine == "paper" and not (root / "docs/gate.json").exists():
        w.write("docs/gate.json", json.dumps({"폴더": ["rules", "cards", "print", "sim"], "확장자": [], "빼기": []}, ensure_ascii=False) + "\n")
    claude = root / "CLAUDE.md"
    text = claude.read_text(encoding="utf-8") if claude.exists() else ""
    if "@AGENTS.md" not in text:
        w.write("CLAUDE.md", "@AGENTS.md\n" + ("\n" + text if text else ""))
    ignore = root / ".gitignore"
    text = ignore.read_text(encoding="utf-8") if ignore.exists() else ""
    if "docs/board.html" not in text.split() and not light:
        lines = ["docs/board.html", *(ENGINES[engine][1] if engine and not text else ())]
        w.write(".gitignore", text + ("" if not text or text.endswith("\n") else "\n") + "\n".join(lines) + "\n")
    if not a.dry and not light:
        for f in FOLDERS:
            (root / f).mkdir(parents=True, exist_ok=True)
    print(f"연결: {mode}, 잠금: {'켬' if locked else '끔'}\n엔진: {engine or '알 수 없음. --엔진으로 적으면 규칙이 함께 들어감'}")
    print("\n".join(w.log) or "이미 최신")
    if had_agents and engine and w.log:
        print(f"AGENTS.md의 다른 절은 고치지 않음. 이 엔진의 규칙은 engines/{engine}.md의 'AGENTS에 넣을 것'에서 빠진 것만 옮기기")
    if note:
        print(note)
    if why:
        print(why)
    status = root / "docs" / "STATUS.md"
    if not light and status.exists() and "<!-- 자동: " not in status.read_text(encoding="utf-8"):
        print("STATUS가 옛 양식임. `status.py --옮기기`로 자동 칸을 넣음")
    if w.log and not a.dry and light and not locked:
        print("\n다음에 할 것\n- docs/STATUS.md의 '지금 설계', '이 게임의 문서', '이번에 할 것'을 채우고 사용자에게 보여 주기"
              "\n- AGENTS.md의 '지킬 것'에 원래 쓰던 브랜치, 커밋, 배포 방식을 적기")
    elif w.log and not a.dry:
        print("\n사용자가 할 것\n- Claude Code를 새로 열기 (2.1.295 이상)" + (". Codex는 /hooks에서 이 훅을 신뢰하기" if locked else "") +
              "\n- 개인 스킬에도 game-plan이 있으면 그쪽이 먼저 쓰이므로 같은 버전으로 맞추기")
    return 0


if __name__ == "__main__":
    sys.exit(main())
