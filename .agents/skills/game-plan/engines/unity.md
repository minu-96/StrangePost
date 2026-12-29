# Unity

## AGENTS에 넣을 것

- 버전: (ProjectVersion.txt의 번호). 차수 사이에만 올린다.
- 패키지: 목록에 없는 것은 먼저 묻는다.
- 폴더: `Assets/_게임이름/` 아래 Scenes, Scripts, Prefabs, Art, Audio, Settings
- 씬, 프리팹, `.asset`은 글자로 직접 고치지 않는다. Unity CLI나 MCP로 에디터에서 고친다.
- `.meta` 파일을 함께 옮기고 커밋한다. 빠지면 연결이 끊긴다.
- 조정값은 ScriptableObject(`Settings/`)에 두고 코드에 숫자를 쓰지 않는다.
- 확인: 컴파일 오류 0개, 콘솔 오류 0개, 플레이 모드에서 해당 동작 확인. 파일을 썼다는 것만으로 끝났다고 하지 않는다.

## AI가 고치는 법

- `.cs`, `.shader`, `.uxml`, `.uss`는 직접 고친다. 고친 뒤 에디터가 다시 컴파일할 때까지 기다리고 오류를 읽는다.
- 씬 배치, 컴포넌트 연결은 Unity CLI(실행 중인 에디터 제어)나 `unity mcp`로 한다. 둘 다 무료다. Unity 6.0 이상과 Pipeline 패키지가 필요하다.
- 연결할 수 없으면 에디터 메뉴로 실행하는 배치 스크립트(`Assets/.../Editor/`)를 만들고 사용자에게 한 번 눌러 달라고 한다.

## 실행하고 확인하는 명령

| 할 일 | 방법 |
|---|---|
| 컴파일과 시험 | 에디터가 열려 있으면 Unity CLI. 닫혀 있으면 `Unity -batchmode -projectPath . -runTests -testPlatform EditMode -testResults 결과.xml` |
| 빌드 | `Unity -batchmode -quit -projectPath . -executeMethod 빌드함수` |
| 화면 찍기 | `unity command capture game_view --output-path docs/look/S1_DEV-029_after.png` (Pipeline 패키지). 카메라 하나만이면 `--source camera --camera 이름`. 기준 화면마다 카메라를 하나씩 두고 이름을 `Look_S1`처럼. 빌드에서는 `ScreenCapture.CaptureScreenshot` |
| 오류 보기 | Console, 배치 모드는 `-logFile -` |

같은 프로젝트가 에디터에 열려 있으면 배치 모드는 실행되지 않는다. `-runTests`에는 `-quit`를 붙이지 않는다.

## 자료와 저장

- 자료 표: ScriptableObject 묶음, 양이 많으면 CSV를 읽어 만드는 에디터 스크립트
- 저장: `Application.persistentDataPath`에 JSON. PlayerPrefs는 설정에만

## 흔한 함정

- 플레이할 때 도메인을 다시 불러오지 않는 설정이면 정적 변수가 남는다 → `RuntimeInitializeOnLoadMethod(SubsystemRegistration)`에서 초기화
- 옛 Input Manager와 Input System이 섞임 → 하나로 정하고 Player Settings를 맞춤
- 그림·소리·모델이 커지면 저장소가 무거움 → 처음 넣기 전에 Git LFS
- UI Toolkit과 uGUI가 섞임 → 화면마다 하나로

## 표현 기능

`craft/index.md`의 엔진별 지원 표를 본다. 2D는 URP 2D Renderer(2D 조명, 그림자)를 쓴다.
VR은 XR Interaction Toolkit과 OpenXR. 초당 72~90장을 지키는 것이 어떤 표현보다 먼저다.
