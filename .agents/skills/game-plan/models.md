# 도구·모델·노력도

확인 날짜: 2026-12-28
기준 요금제: Claude Pro + ChatGPT Plus

30일이 지났으면 아래 공식 문서를 다시 확인한 뒤 추천한다. 배정은 시작값이며, 명세서의 '고른 것'에 남은 실제 결과가 나쁘면 고친다. 요금제가 다른 사람이 쓰면 먼저 묻는다.

## 바꾸는 방법

**대화 중에 AI가 스스로 모델을 바꿀 수 없다.** "품질안으로 해줘"라고 적어도 지금 모델 그대로 진행된다. 그래서 추천할 때 사용자가 입력할 명령을 함께 적는다.

| 도구 | 모델 | 노력도 | 지금 값 보기 |
|---|---|---|---|
| Claude Code | `/model opus`, `/model sonnet`, `/model opusplan` | `/effort medium`, `/effort high`, `/effort xhigh` | `/status`, `/effort status` |
| Codex CLI | `/model` 하나에서 둘 다 고름 | 같음 | `/model` |
| Codex 앱, IDE | 입력 칸 아래에서 고름 | 같음 | 같음 |

`opusplan`은 계획 모드에서 Opus, 만들 때 Sonnet을 쓴다. Claude Code의 Pro 기본은 Opus 5.6, 노력도 medium이다. 그러니 아무것도 바꾸지 않으면 절약안이 아니다.

## 추천하는 양식

**차수를 시작할 때 한 번** 추천하고, 고른 안을 차수 끝까지 쓴다. 명세서마다 다시 추천하면 읽지 않게 된다. 어려운 명세서 하나만 다르게 하고 싶을 때 그 명세서에만 따로 적는다.

> **2차 전체 (DEV-006~014)** (Claude Code)
> - 절약안: Sonnet 5.6 high → `/model sonnet` 다음 `/effort high`
> - 품질안: Opus 5.6 high → `/model opus` 다음 `/effort high`
> - 이유: 규칙이 많고 뒤의 명세서가 모두 이 위에 올라감
>
> 바꾼 뒤 "시작"이라고 해 주세요. 그대로 "시작"이라고 하면 지금 모델로 합니다.

- 이름은 **절약안**과 **품질안** 둘만 쓴다.
- 두 안 모두 지금 쓰는 도구로 할 수 있는 것으로 적는다. 다른 도구가 더 나으면 한 줄 덧붙인다: "Codex에서 하려면 새로 열고 `/model`에서 GPT-6.2 Sol, '이어서 해줘'".
- 끝나면 명세서의 '고른 것'에 안, 실제로 쓴 모델과 노력도, 날짜를 적는다.

## 작업별 추천

| 작업 | Claude Code 절약안 | Claude Code 품질안 | Codex 절약안 | Codex 품질안 |
|---|---|---|---|---|
| 기획 대화, 양식 채우기 | Sonnet 5.6 medium | Opus 5.6 high | Sol Light | Sol High |
| 기획·명세 점검 (쓴 쪽과 다른 회사) | Sonnet 5.6 medium | Opus 5.6 high | Sol Medium | Astra Medium |
| 명세서 쓰기 | Sonnet 5.6 high | Opus 5.6 high | Sol Medium | Sol High |
| 일반 구현 | Sonnet 5.6 medium | Opus 5.6 medium~high | Sol Medium | Sol High |
| 큰 구조 변경, 긴 작업 | opusplan | Opus 5.6 high | Sol High | Astra Light부터 |
| 에디터에서 배치하고 잇기 (Unity, Unreal, Roblox) | Sonnet 5.6 medium + 명령줄 | Opus 5.6 medium + 에디터 연결(MCP) | Sol Medium | Sol High |
| 정해진 틀로 많이 채우기 (카드, 사건, 문제, 번역) | Haiku 5.5 low | Sonnet 5.6 medium, 20개마다 Opus로 점검 | Luna High | Sol Medium |
| 규칙 코드와 시험, 자동 1천 판 | Sonnet 5.6 medium | Opus 5.6 high | Sol Medium | Sol High |
| 셰이더, 이펙트처럼 눈으로 맞추는 것 | Sonnet 5.6 high | Opus 5.6 high | Sol Medium | Sol High |
| 화면을 열어 보고 어색한 곳 찾기 (새 대화에서) | Sonnet 5.6 high | Opus 5.6 high | Sol Medium | Sol High |
| 원인을 아는 버그 | Sonnet 5.6 medium | Opus 5.6 high | Luna High | Sol High |
| 원인을 모르는 버그 | Opus 5.6 medium | Opus 5.6 xhigh | Sol High | Astra Medium |
| 이름 변경, 문서 갱신 | Haiku 5.5 low | Sonnet 5.6 low | Luna High | Sol Light |
| 아트·사운드 요청서 | Sonnet 5.6 low | Opus 5.6 medium | Sol Light | Sol Medium |

Codex의 이름: Astra = GPT-6.3 Astra, Sol = GPT-6.2 Sol, Luna = GPT-6 Luna. Light는 CLI에서 Low라고 나온다. Plus의 Astra는 Light와 Medium만 된다.

## 요금제에서 주의할 것

- Claude 앱과 Claude Code는 한도를 같이 쓴다. ChatGPT와 Codex도 같이 쓸 수 있다(Instant 텍스트 답변 제외).
- Pro에서 Fable은 한도에 들어 있지 않고 사용 크레딧으로 결제된다. 추천하지 않는다.
- 추가 결제가 필요한 안은 비용이 든다고 먼저 알린다.
- 에디터 연결의 비용과 설치는 `engines/`의 해당 파일을 본다. Unity 공식 MCP(Unity CLI의 `unity mcp`)는 무료이고 구독이 필요 없다. Unity 6.0 이상과 Pipeline 패키지가 필요하다. 구독이 필요한 것은 에디터 안의 Unity AI 기능이다.

## 아끼는 규칙

- 명세서 1개에 새 대화 1개. 끝나면 `/clear`.
- 명세서에 대상 파일을 적어 전체 탐색을 막는다.
- CLI로 되는 일은 MCP보다 CLI를 먼저 쓴다.
- 글자 파일만으로 된 엔진(웹, Godot)은 에디터를 거치지 않아 한도가 덜 든다.
- 결과가 부족하면 노력도를 먼저 한 단계 올리고, 그래도 안 되면 모델을 올린다.
- 한쪽 한도가 차면 다른 도구에서 저장소를 열고 "이어서 해줘".

## 품질을 높이는 규칙

- 되돌리기 어려운 일(기획 확정, 핵심 규칙, 구조 변경)에 비싼 모델을 쓴다.
- 계획과 구현을 나누고, 계획을 확인받은 뒤 구현한다.
- 만든 AI와 점검하는 AI를 다르게 한다.

## 공식 문서

- https://code.claude.com/docs/en/model-config
- https://learn.chatgpt.com/docs/models
- https://learn.chatgpt.com/docs/pricing
- https://unity.com/blog/unity-ai-mcp-how-to-get-started
