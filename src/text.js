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
  sent: "부친 편지 {n}",
  returned: "되돌아온 편지 {n}",
  next: "다음 날",
  copy: "기록 복사",
  copied: "복사했어요",
  again: "처음부터",
  againNote: "글자의 뜻이 모두 바뀌어요",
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
  turn: "돌리는 표시",
  joined: "포갠 글자",
};
if (typeof module !== "undefined") module.exports = { TEXT, RECORD_NAMES };
