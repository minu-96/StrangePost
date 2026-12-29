// 낯선 우체국의 모든 숫자와 편지 차례. 기획서(docs/plan.md)의 표를 옮긴 것이다.
"use strict";
const DATA = {
  version: 1, // 저장의 판 번호. 규칙이나 편지 차례를 바꾸면 올린다

  places: ["mount", "sea", "wood", "town"],
  joined: { isle: ["mount", "sea"], cabin: ["wood", "town"] },
  // 구멍의 줄. 같은 줄의 왼쪽과 오른쪽이 맞은편
  rows: [["mount", "sea"], ["wood", "town"], ["isle", "cabin"]],
  toolFor: { wet: "oil", break: "pad", loose: "string" }, // 다루는 표시 → 도구
  turns: ["back", "across"], // 돌려보냄, 건너보냄
  words: ["mount", "sea", "wood", "town", "wet", "break", "loose", "turn"],
  lit: 2, // 이어서 이만큼 한 번에 맞히면 켜짐
  litAtStart: ["sea"],
  letterOnWall: ["town", "mount", "wood", "sea", "wet", "break", "turn", "loose"], // 벽의 편지에 적힌 차례

  // 날마다 있는 구멍(줄 수)과 도구, 편지의 차례.
  // to: 곳 이름 / any 아무 곳 / first, second 그날 처음 나오는 두 곳(섞음). mark: 다루는 표시. turn: 돌리는 표시
  days: [
    { rows: 1, tools: [], letters: [{ to: "sea" }, { to: "mount" }, { to: "mount" }, { to: "sea" }, { to: "mount" }] },
    {
      rows: 2, tools: [], fresh: ["wood", "town"], from: true,
      letters: [{ to: "mount" }, { to: "first" }, { to: "second" }, { to: "first" }, { to: "sea" }, { to: "second" }, { to: "mount" }, { to: "first" }],
    },
    {
      rows: 2, tools: ["oil", "pad"], from: true,
      letters: [
        { to: "any" }, { to: "any", mark: "wet" }, { to: "any", mark: "wet" }, { to: "any" }, { to: "any", mark: "break" },
        { to: "any", mark: "break" }, { to: "any", mark: "wet" }, { to: "any" }, { to: "any", mark: "break" },
      ],
    },
    {
      rows: 2, tools: ["oil", "pad", "string"], from: true,
      letters: [
        { to: "any", mark: "loose" }, { to: "any" }, { to: "any", mark: "loose" }, { to: "any", mark: "wet" }, { to: "any", mark: "break" },
        { to: "any", mark: "loose" }, { to: "any", mark: "wet" }, { to: "any" }, { to: "any", mark: "break" },
      ],
    },
    {
      rows: 2, tools: ["oil", "pad", "string"], from: true,
      letters: [
        { to: "any" }, { to: "any", turn: true }, { to: "any", mark: "wet" }, { to: "any", turn: true }, { to: "any" },
        { to: "any", mark: "break" }, { to: "any", turn: true }, { to: "any", mark: "loose" }, { to: "any", turn: true, mark: "wet" }, { to: "any" },
      ],
    },
    {
      rows: 3, tools: ["oil", "pad", "string"], fresh: ["isle", "cabin"], from: true,
      letters: [
        { to: "first" }, { to: "any", mark: "loose" }, { to: "second" }, { to: "any", turn: true }, { to: "first", mark: "wet" },
        { to: "any", mark: "break" }, { to: "second" }, { to: "any", turn: true, mark: "loose" }, { to: "first" }, { to: "second", mark: "break" },
      ],
    },
  ],

  // 이레째: 벽의 편지를 읽을 때 고르는 뜻 9장. 같은 글자를 이만큼 틀리면 공책이 펼쳐진다
  meanings: ["mount", "sea", "wood", "town", "wet", "break", "loose", "back", "across"],
  readHelpAt: 2,

  // 약속의 숫자. 4, 5, 6일. returns 되돌아온 편지 n통까지, closed 공책 덮고 n통까지, streak n통 이어서 한 번에
  vowFrom: 4,
  vows: { returns: [1, 2, 0], closed: [2, 3, 1], streak: [6, 5, 8] },

  // 이 마을의 글자 16개. 0~100 칸의 획
  shapes: [
    "M50 10V90 M50 28H80V52 M50 72H22V52",
    "M20 22H80 M50 22Q18 58 50 90 M50 90L78 66",
    "M24 12V60Q24 88 52 88 M24 36H76 M76 36V62",
    "M50 50m-30 0a30 30 0 1 0 60 0 M50 10V50 M20 90H46",
    "M22 18L78 46 M22 18V70 M78 46V88 M22 70H54",
    "M24 18Q82 18 82 50T24 82 M24 50H56",
    "M18 50H82 M34 50V14 M66 50V86 M18 26V50 M82 50V74",
    "M50 12L82 44L50 76L18 44Z M66 76L86 92",
    "M24 14V86 M24 52L66 20V46 M44 86H78V66",
    "M18 24H62V60 M62 42H84V88 M18 24V60 M36 88H62",
    "M20 20Q20 58 50 58T80 20 M50 20V40 M24 86L76 74",
    "M18 20L82 80 M50 50L82 20 M18 80H50",
    "M34 14A20 20 0 1 0 34.1 14 M54 34H84V66 M34 54V88H64",
    "M80 16H36V44 M20 44H66 M66 44V84H24 M84 60V84",
    "M18 50H84 M18 50V18H46 M64 50V88H34 M84 50V26",
    "M18 84Q18 40 50 40Q82 40 82 12 M50 40V62 M66 84H86",
  ],
  stroke: { big: 9, small: 12 },
  joinedAt: { scale: 0.54, top: [22, -4], bottom: [22, 50] },

  lastDay: 7, // 편지를 읽고 답장을 부치는 날. 낮의 편지는 days의 엿새

  // 화면의 시간(밀리초). (AI가 넣은 값)은 기획서에 없던 것
  // 막혔을 때의 도움(기획서 TELL-02). 이만큼 틀리면 1, 2, 3단계. first만 초
  helpAt: { first: [8, 14, 22], mark: [2, 3], turn: [2, 3, 4], joined: [2, 3], place: [2] },
  helpLastDay: 5, // 이날까지 모든 도움. 여섯째 날에는 포갠 글자의 도움만

  time: {
    line: 1200, // 시작 화면의 줄 사이 (AI가 넣은 값)
    card: 1000, // 날이 바뀔 때
    cloth: 500, // 새것의 천이 걷힘
    into: 100, // 구멍에 들어가고 닫힘
    result: 400, // 넣고 결과가 다 보일 때까지
    stay: 400, // 되돌아온 편지가 책상에 머묾
    lit: 800, // 글자가 켜짐
    read: 1200, // 이레째에 한 마디가 떠오름
    fly: 350, // 켜진 글자가 구멍에서 벽까지 (AI가 넣은 값)
    hang: 700, // 편지가 날아가 벽에 걸림 (AI가 넣은 값)
    nudge: 3000, // 도움의 몸짓을 다시 보일 때까지 (AI가 넣은 값)
    litNext: 600, // 저녁에 켜진 글자 사이 (AI가 넣은 값)
  },
  pileSteps: [8, 5, 3], // 이만큼 남으면 더미가 4, 3, 2단계. 그 아래는 1단계 (AI가 넣은 값)
  fewLeft: 3, // 이만큼 남으면 남은 수가 커짐. 마지막 한 통은 더미 없이 책상에만
  albumShown: 16, // 시작 화면에 보이는 우표 (AI가 넣은 값)
  drag: 8, // 이만큼(px) 움직이면 끄는 것으로 봄 (AI가 넣은 값)
  bookRows: 6, // 공책 한 장의 줄
  bookTurns: 3, // 공책에 적는 돌리는 표시의 편지
};
if (typeof module !== "undefined") module.exports = DATA;
