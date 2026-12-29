# Unreal

공식 문서를 보고 적었고 직접 실행해 보지는 않았다(2026-12-28).

## AGENTS에 넣을 것

- 버전: (`.uproject`의 EngineAssociation). 차수 사이에만 올린다.
- 폴더: `Content/게임이름/` 아래 Maps, Blueprints, Data, Art, Audio / `Source/`에 C++
- 이름: BP_ 블루프린트, DA_ 데이터 에셋, DT_ 데이터 테이블, M_ 머티리얼, SM_ 스태틱 메시
- `.uasset`, `.umap`은 이진 파일이다. 글자로 고치지 않는다. 한 파일은 한 번에 한 사람만 고친다(Git LFS 잠금).
- 조정값은 Data Asset이나 Data Table에 둔다.
- 확인: 빌드 오류 0개, 블루프린트 컴파일 오류 0개, 출력 로그의 Error 0개, 에디터에서 플레이해 확인.

## AI가 고치는 법

- `Source/`의 C++, `Config/*.ini`는 직접 고친다. 새 `UFUNCTION`이나 `UPROPERTY`를 더하면 에디터를 다시 켜서 빌드한다. Live Coding은 새 선언을 잡지 못한다.
- 블루프린트, 맵, 머티리얼은 5.8부터 있는 공식 Unreal MCP로 에디터 안에서 고친다. **실험 기능**이라 바뀔 수 있고 인증이 없으니 이 컴퓨터 밖으로 열지 않는다. 한 번에 하나씩 부른다.
- 연결할 수 없으면 규칙은 C++로 만들고, 블루프린트에서 할 일은 순서대로 적어 사용자에게 맡긴다.

## 실행하고 확인하는 명령

| 할 일 | 방법 |
|---|---|
| 빌드 | 엔진 폴더의 `Build` 스크립트로 `프로젝트Editor` 대상 |
| 자동 시험 | `UnrealEditor-Cmd 프로젝트.uproject -ExecCmds="Automation RunTests 이름; Quit" -unattended -nullrhi` |
| 화면 찍기 | 기준 화면마다 카메라를 놓고 콘솔에서 `HighResShot 1600x900`. `Saved/Screenshots`에 생긴 것을 `docs/look/`으로 |
| 성능 | 게임 안에서 `stat unit`, `stat gpu` |

## 자료와 저장

- 자료 표: Data Table(CSV로 넣고 빼기), Primary Data Asset
- 저장: SaveGame 객체와 슬롯

## 흔한 함정

- 처음 여는 데 셰이더 준비가 오래 걸림 → 작업 시간을 넉넉히 잡고 중간에 끄지 않음
- 블루프린트에만 규칙이 있어 견주거나 합칠 수 없음 → 핵심 규칙은 C++, 연결과 연출은 블루프린트
- Lumen, Nanite를 켠 채 낮은 기기 목표 → 첫 주에 목표 기기에서 재고 끌 것을 정함

## 표현 기능

볼류메트릭 포그, 투과, 화면 공간 반사, 데칼, 자동 노출이 기본으로 있다. 있는 것을 다 켜지 말고 `craft/index.md`의 켜는 순서를 따른다.
