// 화면에 나오는 말 전부. 기획서 TELL-01의 '화면에 나오는 말' 표에 있는 것만 쓴다
"use strict";
const TEXT = {
  start: ["할머니 서랍에서 편지 한 통이 나왔다.", "이 마을 글자로 적혀 있어 읽을 수 없다.", "읽게 될 때까지 우체국에서 일하기로 했다."],
  begin: "일하러 가기",
  resume: "이어서 하기",
  days: ["첫째 날", "둘째 날", "셋째 날", "넷째 날", "다섯째 날", "여섯째 날", "일곱째 날"],
  left: "남은 편지",
  tools: { oil: "기름종이", pad: "솜", string: "끈" },
  book: "공책",
  // 도움의 마지막 단계
  help: { first: "편지를 구멍에 넣어 보세요", back: "돌려보내라는 표시 같다", across: "맞은편으로 보내라는 표시 같다" },
  vow: "오늘의 약속",
  vows: { returns: "되돌아온 편지 {n}통까지", closed: "공책 덮고, {n}통까지", streak: "{n}통 이어서 한 번에" },
  noVow: "그냥 시작",
  tied: "풀면 약속이 깨져요",
  kept: "약속을 지켰다",
  sent: "부친 편지 {n}",
  returned: "되돌아온 편지 {n}",
  next: "다음 날",
  last: ["오늘은 부칠 편지가 없다.", "이제 이 편지를 읽어 보자."],
  sender: "보낸 곳이 적혀 있다.",
  replied: "답장이 떠났다.",
  alphabet: "이 마을의 글자",
  copy: "기록 복사",
  copied: "복사했어요",
  again: "처음부터",
  againNote: "글자의 뜻이 모두 바뀌어요",
  // 벽의 편지에 적힌 말. 켜진 글자의 것만 시작 화면과 저녁에 나온다
  letter: {
    town: "마을을 떠난 지 오래구나.",
    mount: "산 넘고,",
    wood: "숲 지나,",
    sea: "바다 따라,",
    wet: "비 맞지 말고,",
    break: "조심히",
    back: "돌아와.",
    across: "건너와.",
    loose: "함께 있자.",
  },
};
// 화면이 아니라 복사한 기록에 적히는 이름 (기획서 MAKE-06의 표)
const RECORD_NAMES = {
  drop: "편지 넣기",
  mount: "곳 글자: 산",
  wood: "곳 글자: 숲",
  town: "곳 글자: 마을",
  book: "공책",
  wet: "다루는 표시: 젖음",
  break: "다루는 표시: 깨짐",
  loose: "다루는 표시: 흩어짐",
  vow: "약속",
  turn: "돌리는 표시",
  joined: "포갠 글자",
  read: "편지 읽기",
};
if (typeof module !== "undefined") module.exports = { TEXT, RECORD_NAMES };
