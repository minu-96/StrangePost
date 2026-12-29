# GameMaker

공식 도구의 안내를 다룬 글을 보고 적었고 직접 실행해 보지는 않았다(2026-12-28). 시작할 때 `npx @gamemaker/gm-cli@latest --help`로 확인한다.

## AGENTS에 넣을 것

- 버전: (IDE와 런타임 번호). 차수 사이에만 올린다.
- `.gml`은 직접 고친다. **`.yy`, `.yyp`는 직접 고치지 않는다.** 엄격한 JSON이 아니고 서로 이름과 경로로 이어져 있어 프로젝트가 열리지 않게 된다. gm-cli의 ResourceTool(MCP)이나 IDE로 고친다.
- 이름: spr_ 스프라이트, obj_ 오브젝트, rm_ 방, snd_ 소리, scr_ 스크립트
- 조정값은 `scr_config`의 구조체 하나에 둔다.
- 확인: 컴파일 오류 0개, 실행해 해당 방에서 확인.

## 실행하고 확인하는 명령

| 할 일 | 명령 |
|---|---|
| 새 프로젝트에 AI 설정 | `gm-cli init` |
| 컴파일 오류만 | `gm-cli compile --errors-only` |
| 화면 찍기 | 시험 메뉴에서 `screen_save("S1.png")`. 게임의 저장 폴더에 생긴 것을 `docs/look/`으로 |
| 실행 오류만 | `gm-cli run --errors-only` |
| 리소스 추가 | `gm-cli resourcetool mcp`에 `.yyp` 경로를 주어 연결 |

## 자료와 저장

- 자료 표: Included Files의 JSON이나 CSV
- 저장: `json_stringify` 뒤 파일로. 저장 버전 번호를 함께

## 흔한 함정

- 화면과 방의 배율이 달라 도트가 뭉개짐 → 카메라, 응용 화면, 창을 정수 배로
- 실행 순서에 기대어 가끔만 틀림 → 순서를 관리하는 오브젝트 하나
- IDE를 연 채 파일을 고쳐 덮어써짐 → 닫거나 다시 불러오기
