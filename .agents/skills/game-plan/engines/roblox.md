# Roblox

공식 문서를 보고 적었고 직접 실행해 보지는 않았다(2026-12-28).

## AGENTS에 넣을 것

- 폴더: `src/server`(ServerScriptService), `src/client`(StarterPlayerScripts), `src/shared`(ReplicatedStorage). Rojo를 쓰면 `default.project.json`이 이 짝을 정한다.
- **결정은 서버가 한다.** 클라이언트가 보낸 값(피해량, 돈, 위치)은 믿지 않고 서버에서 다시 계산한다.
- 조정값은 `src/shared/Config.luau` 한곳에 둔다.
- 공개된 경험을 바로 고치지 않고 시험용 장소에서 먼저 확인한다.
- 확인: 출력 창 오류 0개, 서버 1명과 2명 이상 시험을 모두 함.

## AI가 고치는 법

- 코드는 Rojo로 파일에 두면 Git과 AI가 다루기 쉽다.
- 공간 배치와 확인은 Roblox Studio에 들어 있는 MCP 서버로 한다: Assistant → … → Manage MCP Servers → Enable Studio as MCP server. Claude Code와 Codex CLI를 바로 연결할 수 있다. 열린 장소를 모두 고칠 수 있으니 믿는 도구만 연결한다.
- 화면 찍기: Studio 연결에 화면을 찍는 도구가 있으면 그것으로, 없으면 기준 화면마다 카메라 자리를 스크립트로 옮겨 두고 사용자에게 한 장씩 부탁한다.
- Studio에서 고친 코드와 파일의 코드가 갈라지지 않게 한쪽만 원본으로 정한다.

## 자료와 저장

- 저장: DataStore. 실패할 수 있으니 다시 시도하고, 나갈 때와 일정 시간마다 저장. 같은 사람이 두 서버에 있을 때를 막음
- 자료 표: ModuleScript

## 흔한 함정

- 휴대폰으로 하는 사람이 많음 → 처음부터 터치 단추와 작은 화면
- 부품이 수천 개라 느림 → 반복되는 것은 MeshPart, StreamingEnabled
- 유료 상품의 처리가 두 번 됨 → 영수증 처리에서 이미 준 것을 기록
- 나이 표시, 유료 무작위 상품, 채팅 규칙은 자주 바뀜 → 넣기 전에 공식 문서 확인
