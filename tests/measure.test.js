"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { play, compare } = require("../tools/measure.js");

test("씨앗 1,000개: 지워 나가도, 다 눌러 봐도 막히지 않음", () => {
  for (let seed = 1; seed <= 1000; seed++)
    for (const name of ["지워 나감", "다 눌러 봄"]) assert.equal(play(seed, name).game.day, 6);
});
test("날마다 저장했다 이어도 같은 판", () => {
  for (let seed = 1; seed <= 200; seed++) assert.deepEqual(play(seed, "지워 나감", { resume: true }), play(seed, "지워 나감"));
});
test("기획서 RISK-03의 표와 맞음", () => {
  for (const r of compare(4000)) assert.ok(r.ok.every(Boolean), `${r.name}: ${r.got.map((x) => x.toFixed(2))}`);
});
