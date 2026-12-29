# Godot

4.8에서 아래 명령을 직접 실행해 확인했다(2026-12-28).

## AGENTS에 넣을 것

- 버전: (예: 4.8). `project.godot`의 `config/features`와 맞춘다. 차수 사이에만 올린다.
- 폴더: `scenes/`, `scripts/`, `data/`(.tres), `art/`, `audio/`, `tests/`
- `.uid` 파일을 스크립트와 함께 커밋한다. `.godot/`은 커밋하지 않는다.
- 조정값은 `@export` 변수나 `data/`의 Resource(.tres)에 둔다.
- 값이 없을 수 있는 곳은 형을 적는다: `var x: Node = null`. `:=`로는 형을 알 수 없을 때 오류가 난다.
- 확인: 아래 명령의 **출력에 `SCRIPT ERROR`나 `ERROR:`가 없어야** 통과다. 게임 실행은 스크립트가 깨져도 종료 코드가 0이다.

## AI가 고치는 법

- `.gd`, `.tscn`, `.tres`, `.gdshader`, `project.godot`이 모두 글자 파일이라 직접 고칠 수 있다.
- `.tscn`을 직접 고칠 때는 `ext_resource`의 id와 쓰는 곳의 id가 맞는지 보고, 고친 뒤 반드시 가져오기와 실행으로 확인한다. 에디터에서 같은 씬을 열어 둔 채 고치면 덮어써진다.
- 에디터 연결(MCP)은 공식 것이 아니라 여러 사람이 만든 플러그인이다. 명령줄로 되면 쓰지 않아도 된다. 쓸 때는 사용자에게 먼저 묻는다.

## 실행하고 확인하는 명령

`godot`은 설치 방법에 따라 이름이 다르다. 맥은 `/Applications/Godot.app/Contents/MacOS/Godot`.

| 할 일 | 명령 | 통과 |
|---|---|---|
| 가져오기 (새로 받았거나 `class_name`을 더한 뒤 먼저) | `godot --headless --import` | 오류 없음 |
| 글자 검사 | `godot --headless --check-only --script res://scripts/이름.gd` | 종료 코드 0 |
| 시험 실행 | `godot --headless --script res://tests/run.gd` | 종료 코드 0. 시험이 `quit(1)`로 실패를 알림 |
| 잠깐 켜 보기 | `godot --headless --quit-after 300` | **출력에 ERROR 없음** |
| 화면 찍기 | `godot --write-movie 폴더/s.png --quit-after 30 res://찍을씬.tscn` | 장면마다 PNG가 번호로 나옴. 마지막 것을 `docs/look/S1_DEV-029_after.png`로. `--headless`로는 안 찍힘 |
| 화면을 영상으로 | `godot --write-movie 결과.avi --quit-after 300` | 화면이 있는 컴퓨터에서 |
| 내보내기 | `godot --headless --export-release "프리셋 이름" 경로` | 파일이 생김. 내보내기 틀이 설치되어 있어야 함 |

시험 파일은 `extends SceneTree`로 시작하고 `_init()`에서 돌린 뒤 `quit(0 또는 1)`을 부른다.

## 자료와 저장

- 자료 표: `class_name FishData extends Resource`와 `.tres`. 물고기, 카드, 적처럼 많은 것은 한 종류에 스크립트 하나
- 저장: `user://`에 JSON이나 ConfigFile. 받은 `.tres`를 그대로 불러오면 코드가 실행될 수 있으므로 저장 파일로 쓰지 않는다

## 흔한 함정

- `class_name`을 새로 만들었는데 못 찾음 → 가져오기를 한 번 실행
- 전역 스크립트(오토로드)를 여럿이 고쳐 부딪힘 → 신호(signal)로 알리고, 전역에는 자료만
- 물리와 그리기의 떨림 → 움직임은 `_physics_process`, 물리 보간을 켬
- C#을 쓰면 웹으로 내보낼 수 있는지 그 버전의 문서에서 먼저 확인

## 표현 기능

2D 조명, 타일맵(TileMapLayer), 파티클이 기본으로 있다. 도트 게임은 텍스처 필터를 Nearest로, 화면 늘이기는 정수 배로.
3D 화면 효과는 렌더러(Forward+, Mobile, Compatibility)에 따라 되는 것이 다르다. 웹과 낮은 기기는 Compatibility라 먼저 그것으로 본다.
