#!/usr/bin/env python3
"""게임의 숫자를 계산해 바라는 대로 되는지 본다. 파일의 '종류:' 줄이 계산 방법을 정한다.

  자원   줄고 채우는 것을 플레이 방법별로. 쉬운 길이 이기는지 (templates/balance.md)
  성장   단계마다 걸리는 시간. 경영, 방치, RPG, 레벨 (templates/balance-growth.md)
  확률   평균과 운 나쁜 사람이 몇 번 만에 얻는지. 뽑기, 떨어지는 물건 (templates/balance-odds.md)
  전투   몇 대에, 몇 초나 몇 턴에 끝나고 얼마나 이기는지 (templates/balance-battle.md)
  상성   한 가지가 늘 이기지 않는지. 덱, 부대, 인물 (templates/balance-matchup.md)
  선택   자동으로 돌린 값에서 정답이 굳었는지. 경영, 카드, 전략, 인생 (templates/balance-choice.md)
  기록   사람이 둔 판에서 굳은 버릇, 화면이 알려 준 답, 막다른 차례를 찾음 (templates/balance-record.md)
  배움   가르칠 것의 순서표에서 몰린 곳, 연습이 빠진 곳, 뒤집힌 곳을 찾음 (templates/balance-learn.md)
  첫판   처음 하는 사람들의 기록에서 함께 막힌 곳, 안 남은 곳을 찾음 (templates/balance-first.md)

  balance.py docs/balance.md [다른 파일...]       계산해서 보여 준다
  balance.py docs/balance.md --적기              결과를 그 파일의 '결과' 절에 적는다
  balance.py --양식 확률 docs/balance/뽑기.md      빈 양식을 만든다
종료 코드: 0 바라는 대로, 1 살필 것이 있음, 2 계산할 수 없음
"""
import argparse
import math
import random
import re
import statistics
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from docs import field, find_root, plan_modules, section, table_rows  # noqa: E402

TIME = ("초", "분", "턴", "횟수", "일")
STEPS = 200  # 한 구간을 나누어 계산하는 수
MARK = "<!-- balance.py가 적음 -->"
TEMPLATES = {"자원": "balance.md", "성장": "balance-growth.md", "확률": "balance-odds.md",
             "전투": "balance-battle.md", "상성": "balance-matchup.md", "선택": "balance-choice.md", "기록": "balance-record.md",
             "배움": "balance-learn.md", "첫판": "balance-first.md"}
FIGHTS = 2000  # 전투 하나를 돌려 보는 수


def num(s, default=0.0):
    m = re.search(r"[-+]?\d+(?:\.\d+)?", s.replace("−", "-").replace(",", ""))
    return float(m.group(0)) if m else default


def share(cell, place):
    """'30%' 또는 '30% (벼랑길 50%, 숲 끝 100%)'에서 그 구간의 비율"""
    m = re.search(rf"{re.escape(place)}\s*(\d+(?:\.\d+)?)", cell)
    return float(m.group(1)) / 100 if m else num(re.sub(r"\(.*\)", "", cell)) / 100


def read(text):
    places = table_rows(section(text, "구간"))
    if not places:
        raise ValueError("'구간' 표가 없음")
    unit = next((k for k in places[0] if k in TIME), None)
    if not unit:
        raise ValueError(f"'구간' 표에 시간 칸({', '.join(TIME)})이 없음")
    acts = [k for k in places[0] if k not in ("구간", unit, "메모")]
    ways = table_rows(section(text, "방법"))
    if not acts or not ways:
        raise ValueError("행동 칸이나 '방법' 표가 없음")
    for w in ways:
        for p in places:
            total = sum(share(w.get(a, "0"), p["구간"]) for a in acts)
            if abs(total - 1) > 0.01:
                raise ValueError(f"방법 '{w['방법']}'의 {p['구간']}에서 행동을 모두 더하면 {total:.0%} (100%여야 함)")
    known = {p["구간"] for p in places}
    gains = table_rows(section(text, "얻고 잃는 것"))
    for g in gains:
        if g.get("구간") not in known:
            raise ValueError(f"얻고 잃는 것 '{g.get('이름')}'의 구간 '{g.get('구간')}'이 '구간' 표에 없음")
    return places, unit, acts, gains, ways


def takes(way, gain):
    want = way.get("얻는 것", "")
    return want == "전부" or gain["이름"] in re.split(r"\s*,\s*", want)


def play(text, way):
    """구간마다 남은 양과, 바닥난 구간(없으면 빈 글)"""
    places, _, acts, gains, _ = read(text)
    left, top, floor = num(field(text, "시작")), num(field(text, "최대"), 1e9), num(field(text, "끝나는 값"))
    limit = num(field(text, "회복 한도"), top)
    out, dead = [], ""
    for p in places:
        here = [g for g in gains if g["구간"] == p["구간"] and takes(way, g)]
        when = {round(STEPS * (i + 1) / (len(here) + 1)): [] for i in range(len(here))}
        for step, g in zip(when, here):
            when[step].append(g)
        dt = num(next(p[k] for k in p if k in TIME)) / STEPS
        for step in range(1, STEPS + 1):
            if dead:
                break
            for a in acts:
                rate = num(p[a]) * share(way.get(a, "0"), p["구간"])
                if rate > 0:
                    left = max(left, min(limit, left + rate * dt))
                else:
                    left += rate * dt
            for g in when.get(step, []):
                left, limit = left + num(g.get("양", "")), limit + num(g.get("한도", ""))
            left = min(left, top)
            if left <= floor:
                left, dead = floor, p["구간"]
        out.append(left)
    return out, dead


def stale(text, root):
    """계산에 쓴 조정값 가운데 기획과 달라진 것"""
    now = {next(iter(r.values())): r.get("내용", "") for t in plan_modules(root).values() for r in table_rows(t)
           if r.get("상태") == "조정값"}
    out = []
    for r in table_rows(section(text, "쓴 조정값")):
        name, old = r.get("이름", ""), r.get("그때 값", "")
        if name and name not in now:
            out.append(f"기획에 조정값 '{name}'이(가) 없음")
        elif name and now[name] != old:
            out.append(f"조정값 '{name}'이(가) 바뀜: {old} → {now[name]}")
    return out


def resource(text):
    places, _, _, _, ways = read(text)
    head = ["방법", *[p["구간"] for p in places], "결말", "바라는 결말"]
    lines, notes, ends = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)], [], {}
    for w in ways:
        left, dead = play(text, w)
        want, got = w.get("바라는 결말", "-") or "-", f"{dead}에서 바닥남" if dead else "끝까지 감"
        ends[w["방법"]] = (not dead, left[-1])
        lines.append("| " + " | ".join([w["방법"], *[f"{x:.0f}" for x in left], got, want]) + " |")
        if want != "-" and want.startswith("끝까지") == bool(dead):
            notes.append(f"'{w['방법']}'은(는) {got}. 바라는 결말은 '{want}'")
    easy = [w["방법"] for w in ways if w.get("쉬운 길", "").upper() == "O"]
    aim = [w["방법"] for w in ways if w.get("쉬운 길", "").upper() == "의도"]
    for e in easy:
        for a in aim:
            if ends[e] >= ends[a]:
                notes.append(f"쉬운 길이 이김: '{e}'이(가) '{a}'보다 못하지 않음. 아낀 만큼 잃는 것이 있어야 고민이 생김")
    if not easy or not aim:
        notes.append("'쉬운 길' 칸에 가장 편한 방법은 O, 의도한 방법은 '의도'라고 적어야 쉬운 길이 이기는지 볼 수 있음")
    if len(ways) < 4:
        notes.append(f"방법이 {len(ways)}가지. 4가지 이상 견주기")
    return "\n".join(lines), notes


def md(rows):
    return "\n".join("| " + " | ".join(map(str, r)) + " |" for r in [rows[0], ["---"] * len(rows[0]), *rows[1:]])


def span(minutes):
    """분을 읽기 쉬운 길이로"""
    if minutes < 1:
        return f"{minutes * 60:.0f}초"
    if minutes < 120:
        return f"{minutes:.0f}분" if minutes >= 10 else f"{minutes:.1f}분"
    return f"{minutes / 60:.1f}시간" if minutes < 2880 else f"{minutes / 1440:.1f}일"


def growth(text):
    """단계마다 걸리는 시간. 표가 있으면 표를, 없으면 첫 값과 증가율로 만든다."""
    unit = {"초": 1 / 60, "분": 1, "시간": 60, "일": 1440}.get(field(text, "버는 시간 단위"), 1)
    stages = [(r["단계"], num(r["드는 양"]), num(r["버는 양"])) for r in table_rows(section(text, "단계")) if r.get("단계")]
    if not stages:
        cost, earn = num(field(text, "첫 비용")), num(field(text, "첫 수입"))
        up, more = num(field(text, "비용 증가"), 1), num(field(text, "수입 증가"), 1)
        stages = [(str(i + 1), cost * up ** i, earn * more ** (i + 1)) for i in range(int(num(field(text, "단계 수"), 0)))]
    start = num(field(text, "첫 수입"))
    if not stages or start <= 0:
        raise ValueError("'단계' 표나 첫 비용·첫 수입·단계 수가 없음")
    people = [("느긋", 0.6), ("보통", 1.0), ("열심", 1.6)]
    rows, total, before, times = [["단계", "드는 양", "버는 양", "걸리는 시간", *(f"{n}까지 모두" for n, _ in people)]], 0, start, []
    for name, cost, earn in stages:
        if before <= 0:
            raise ValueError(f"'{name}' 앞에서 버는 양이 0이라 끝나지 않음")
        t = cost / before * unit
        times.append((name, t))
        total += t
        rows.append([name, f"{cost:,.0f}", f"{earn:,.4g}", span(t), *(span(total / k) for _, k in people)])
        before = earn
    if len(rows) > 32:
        keep = {1, 2, 3, len(rows) - 1} | set(range(5, len(rows), max(1, len(rows) // 20)))
        rows = [rows[0], *(r for i, r in enumerate(rows) if i in keep)]
    notes = []
    for (n0, a0), (n1, a1) in zip(times, times[1:]):
        if a0 > 0 and a1 / a0 > 2.5:
            notes.append(f"'{n1}'에서 갑자기 길어짐: {span(a0)} → {span(a1)}. 사이에 작은 목표를 끼우기")
        elif a1 > 0 and a0 / a1 > 4:
            notes.append(f"'{n1}'이(가) 앞보다 너무 빨리 끝남: {span(a0)} → {span(a1)}")
    limit, goal = num(field(text, "한 단계 한도(분)")), num(field(text, "바라는 전체 시간(분)"))
    over = [n for n, t in times if limit and t > limit]
    if over:
        notes.append(f"한 단계가 {span(limit)}을 넘음: {', '.join(over[:5])}" + (f" 외 {len(over) - 5}개" if len(over) > 5 else ""))
    if goal and not 0.8 <= total / goal <= 1.25:
        notes.append(f"모두 {span(total)}. 바라는 {span(goal)}과 다름")
    if times[0][1] > 3:
        notes.append(f"첫 단계가 {span(times[0][1])}. 1~2분 안에 첫 성장을 느끼게 하는 것이 좋음")
    return md(rows), notes


def odds(text):
    """p의 확률로 될 때까지의 횟수. 천장이 있으면 그 번에 반드시 됨"""
    rows, notes = [["이름", "평균", "절반이 얻음", "운 나쁜 10%", "운 나쁜 1%", "평균 비용", "운 나쁜 10% 비용", "모두 모으기 평균"]], []
    for r in table_rows(section(text, "확률표")):
        name, p = r.get("이름", ""), num(r.get("확률", ""))
        if not name:
            continue
        p = p / 100 if "%" in r["확률"] else p
        if not 0 < p <= 1:
            raise ValueError(f"'{name}'의 확률이 0보다 크고 100% 이하여야 함")
        cap, price, kinds = int(num(r.get("천장", ""))), num(r.get("한 번의 값", "")), int(num(r.get("종류 수", ""), 1)) or 1

        def within(q):
            n = 1 if p == 1 else math.ceil(round(math.log(1 - q) / math.log(1 - p), 9))
            return min(n, cap) if cap else n
        mean = (1 - (1 - p) ** cap) / p if cap else 1 / p
        bad = within(0.9)
        rows.append([name, f"{mean:.1f}번", f"{within(0.5)}번", f"{bad}번", f"{within(0.99)}번",
                     f"{mean * price:,.0f}" if price else "-", f"{bad * price:,.0f}" if price else "-",
                     f"{mean * kinds * sum(1 / i for i in range(1, kinds + 1)):.0f}번" if kinds > 1 else "-"])
        want = num(r.get("바라는 한도", ""))
        if want and bad > want:
            notes.append(f"'{name}': 열 명 중 한 명은 {bad}번 넘게 걸림. 바라는 한도는 {want:.0f}번")
        if not cap and p < 0.2:
            notes.append(f"'{name}': 천장이 없음. 100명 중 한 명은 {within(0.99)}번이 걸림")
        elif cap > 2.5 / p:
            notes.append(f"'{name}': 천장 {cap}번이 평균 {1 / p:.0f}번의 2.5배를 넘어 거의 도움이 안 됨")
    if len(rows) == 1:
        raise ValueError("'확률표'가 비었음")
    return md(rows), notes


def fight(rng, me, foe, count):
    """(이겼나, 걸린 시간, 남은 체력 비율, 한 명을 쓰러뜨리는 데 때린 수)"""
    hp, foes = me["체력"], [foe["체력"]] * count
    next_me, next_foe, hits = me["간격"], [foe["간격"]] * count, 0

    def hit(a, d):
        if rng.random() >= a["맞힐 확률"]:
            return 0
        raw = a["피해"] * (a["치명 배율"] if rng.random() < a["치명 확률"] else 1)
        return max(raw - d["막기"], raw * 0.1)
    while hp > 0 and foes and next_me < 1e5:
        if next_me <= min(next_foe):
            now, next_me, hits = next_me, next_me + me["간격"], hits + 1
            foes[0] -= hit(me, foe)
            if foes[0] <= 0:
                foes.pop(0)
                next_foe.pop(0)
        else:
            i = next_foe.index(min(next_foe))
            now = next_foe[i]
            next_foe[i] += foe["간격"]
            hp -= hit(foe, me)
    return not foes, now, max(hp, 0) / me["체력"], hits / max(count - len(foes), 1)


def battle(text):
    who = {}
    for r in table_rows(section(text, "싸우는 이")):
        if r.get("이름"):
            u = {k: num(r.get(k, ""), d) for k, d in (("체력", 0), ("피해", 0), ("간격", 1), ("맞힐 확률", 100), ("막기", 0),
                                                      ("치명 확률", 0), ("치명 배율", 1.5))}
            u["맞힐 확률"], u["치명 확률"] = u["맞힐 확률"] / 100, u["치명 확률"] / 100
            if min(u["체력"], u["피해"], u["간격"], u["맞힐 확률"]) <= 0:
                raise ValueError(f"'{r['이름']}'의 체력, 피해, 간격, 맞힐 확률은 0보다 커야 함")
            who[r["이름"]] = u
    unit = field(text, "시간 단위") or "초"
    rows, notes, rng = [["싸움", "이길 확률", f"걸리는 {unit}", "한 명에 몇 번", "이겼을 때 남은 체력", "바람"]], [], random.Random(1)
    for r in table_rows(section(text, "싸움")):
        a, b, n = r.get("누가", ""), r.get("누구와", ""), int(num(r.get("상대 수", ""), 1)) or 1
        if not a:
            continue
        for x in (a, b):
            if x not in who:
                raise ValueError(f"싸움의 '{x}'이(가) '싸우는 이' 표에 없음")
        runs = [fight(rng, who[a], who[b], n) for _ in range(FIGHTS)]
        win, length = sum(x[0] for x in runs) / FIGHTS, sum(x[1] for x in runs) / FIGHTS
        left = [x[2] for x in runs if x[0]]
        want, how = num(r.get("바라는 승률", ""), -1), num(r.get("바라는 길이", ""))
        name = f"{a} : {b}" + (f" {n}명" if n > 1 else "")
        rows.append([name, f"{win:.0%}", f"{length:.1f}", f"{sum(x[3] for x in runs) / FIGHTS:.1f}",
                     f"{sum(left) / len(left):.0%}" if left else "-", f"{r.get('바라는 승률') or '-'}, {r.get('바라는 길이') or '-'}{unit if how else ''}"])
        if want >= 0 and abs(win * 100 - want) > 10:
            notes.append(f"{name}: 이길 확률 {win:.0%}. 바라는 것은 {want:.0f}%")
        if how and not 0.7 <= length / how <= 1.4:
            notes.append(f"{name}: {length:.1f}{unit}. 바라는 것은 {how:g}{unit}")
    if len(rows) == 1:
        raise ValueError("'싸움' 표가 비었음")
    return md(rows) + "\n\n제자리에서 때리기만 하는 셈이다. 피하기, 거리, 기술은 들어 있지 않다.", notes


def matchup(text):
    table = [r for r in table_rows(section(text, "이기는 비율")) if r.get("방법")]
    names = [r["방법"] for r in table]
    if len(names) < 2 or any(n not in table[0] for n in names):
        raise ValueError("'이기는 비율' 표의 가로와 세로 이름이 같아야 함")
    win = {a: {b: 50.0 if a == b else num(r[b], 50) for b in names} for a, r in zip(names, table)}
    notes = [f"{a} 대 {b}: 두 칸을 더하면 {win[a][b] + win[b][a]:.0f}%. 100%여야 함"
             for i, a in enumerate(names) for b in names[i + 1:] if abs(win[a][b] + win[b][a] - 100) > 1]
    use = {n: 1 / len(names) for n in names}  # 잘 이기는 것을 조금씩 더 고르게 하며 굳는 곳을 본다
    mean = dict.fromkeys(names, 0.0)
    for step in range(20000):
        score = {a: sum(use[b] * win[a][b] for b in names) for a in names}
        use = {a: use[a] * math.exp((score[a] - 50) / 500) for a in names}
        total = sum(use.values())
        use = {a: max(v / total, 1e-6) for a, v in use.items()}
        for a in names:
            mean[a] += use[a] / 20000
    rows = [["방법", "고르게 만났을 때", "가장 약한 상대", "사람들이 익숙해지면 쓰는 비율"]]
    for a in names:
        others = [b for b in names if b != a]
        worst = min(others, key=lambda b: win[a][b])
        rows.append([a, f"{sum(win[a][b] for b in others) / len(others):.0f}%", f"{worst} ({win[a][worst]:.0f}%)", f"{mean[a]:.0%}"])
        if all(win[a][b] > 50 for b in others):
            notes.append(f"'{a}'이(가) 모두에게 이김. 약한 상대가 하나는 있어야 함")
        elif mean[a] > 0.5 and len(names) > 2:
            notes.append(f"익숙해지면 {mean[a]:.0%}가 '{a}'만 씀")
        if mean[a] < 0.03:
            notes.append(f"'{a}'은(는) 쓸 까닭이 거의 없음. 이기는 상대를 만들어 주기")
        notes += [f"{a} 대 {b}: {win[a][b]:.0f}%. 만나는 순간 끝나므로 80% 아래로" for b in others if win[a][b] > 80]
    return md(rows), notes


def goals(text, cell, show, gap):
    """가장 높은 목표가 아니라 보통 사람이 노리는 목표에서도 고민이 이득이 되는지. '목표마다' 표가 없으면 재지 않았다고 알린다"""
    table = [r for r in table_rows(section(text, "목표마다")) if r.get("목표")]
    if not table:
        return ["'목표마다' 표가 비었음. 보통 사람이 노리는 목표에서도 정답이 굳었는지 재기"]
    out = []
    plain = {r["목표"]: cell(r, "서툰 사람") for r in table if cell(r, "서툰 사람") is not None}
    if plain:
        near = min(plain, key=lambda k: abs(plain[k] - 50))
        if len(plain) > 1 and not 20 <= plain[near] <= 80:
            out.append(f"서툰 사람이 반쯤 이루는 목표가 없음 (가장 가까운 '{near}'이(가) {plain[near]:.0f}%). 너무 쉬운 목표와 너무 먼 목표만 있음")
        r = next(r for r in table if r["목표"] == near)
        adapt = cell(r, "보고 바꿈")
        for who, why in (("늘 같은 방법", "정답이 굳음"), ("큰 숫자만", "화면이 답을 알려 줌")):
            v = cell(r, who)
            if v is not None and adapt is not None and adapt - v < gap:
                out.append(f"보통 사람이 노리는 '{near}'에서 {who} {show(v)}, 보고 바꿈 {show(adapt)}. {why} (바라는 차이 {gap:g}%p)")
    top = table[-1]
    v, adapt = cell(top, "큰 숫자만"), cell(top, "보고 바꿈")
    if v is not None and v > 50 and (adapt is None or adapt - v < 2 * gap):
        out.append(f"보이는 가장 큰 숫자만 눌러도 '{top['목표']}'을(를) {show(v)} 이룸. 고르는 일이 큰 숫자 찾기가 됨")
    if table and not any(cell(r, "큰 숫자만") is not None for r in table):
        out.append("'큰 숫자만'을 재지 않음. 고르기 전에 숫자가 보이는 게임이면 재기")
    return out


def choice(text):
    """자동으로 돌린 값: 늘 같은 방법이 보고 바꾸는 방법을 따라잡는지, 갈래마다 제 목표가 가장 쉬운지"""
    table = [r for r in table_rows(section(text, "이루는 비율")) if r.get("갈래")]
    if not table:
        raise ValueError("'이루는 비율' 표가 비었음")
    games, gap = num(field(text, "판 수")), num(field(text, "바라는 차이"), 10)
    if games < 1:
        raise ValueError("'판 수'가 없음")
    low, high = (float(x) for x in (re.findall(r"\d+(?:\.\d+)?", field(text, "서툰 사람의 목표")) + ["5", "15"])[:2])
    spread = num(field(text, "갈래의 차이"), 2.5)
    cell = lambda r, k: num(r[k]) if re.search(r"\d", r.get(k, "")) else None  # noqa: E731
    slip = lambda *ps: 196 * math.sqrt(sum(p / 100 * (1 - p / 100) for p in ps) / games)  # noqa: E731  95% 오차, %p
    show = lambda x: "-" if x is None else f"{x:.0f}%"  # noqa: E731
    rows, notes, best = [["갈래", "늘 같은 방법", "보고 바꿈", "차이", "오차", "서툰 사람"]], [], {}
    for r in table:
        name, same, adapt, plain = r["갈래"], cell(r, "늘 같은 방법"), cell(r, "보고 바꿈"), cell(r, "서툰 사람")
        both = same is not None and adapt is not None
        err = slip(same, adapt) if both else 0
        rows.append([name, show(same), show(adapt), f"{adapt - same:+.0f}%p" if both else "-", f"±{err:.0f}%p" if both else "-", show(plain)])
        if adapt is not None:
            best[name] = adapt
        if both and adapt - same < gap:
            notes.append(f"'{name}': 늘 같은 방법으로 {same:.0f}%, 보고 바꾸면 {adapt:.0f}%. 바꿀 까닭이 모자람 (바라는 차이 {gap:g}%p)")
        elif both and adapt - same < err:
            notes.append(f"'{name}': 차이가 오차 안. 판 수를 늘려 다시 재기")
        if plain is not None and not low <= plain <= high:
            notes.append(f"'{name}': 서툰 사람이 {plain:.0f}%. 바라는 것은 {low:g}~{high:g}%")
    if len(best) > 1:
        top, end = max(best, key=best.get), min(best, key=best.get)
        if best[top] > spread * max(best[end], 0.1):
            notes.append(f"갈래의 차이가 큼: '{top}' {best[top]:.0f}%, '{end}' {best[end]:.0f}% (바라는 것은 {spread:g}배 안)")
    notes += goals(text, cell, show, gap)
    side = [r for r in table_rows(section(text, "옆길")) if r.get("좇은 갈래")]
    for goal in [r["좇은 갈래"] for r in side]:
        if goal not in side[0]:
            raise ValueError(f"'옆길' 표의 가로와 세로 이름이 같아야 함: {goal}")
        got = {r["좇은 갈래"]: num(r[goal]) for r in side}
        for way, v in got.items():
            if way != goal and v > 0 and v >= got[goal]:
                notes.append(f"'{goal}'의 목표를 '{way}'이(가) 더 잘 이룸 ({v:.0f}% 대 {got[goal]:.0f}%)")
    for r in table_rows(section(text, "그 밖에 잰 것")):
        want, v = r.get("바라는 값", ""), num(r.get("값", ""))
        if ("이상" in want and v < num(want)) or ("이하" in want and v > num(want)):
            notes.append(f"{r.get('이름')}: {r.get('값')}. 바라는 것은 {want}")
    return md(rows) + "\n\n자동으로 돌린 값을 견준 것이다. 재미있는지는 알려 주지 않는다.", notes


def shown(cell):
    """'역 앞 36 / 시장 -3 / 공원 31' → {'역 앞': 36.0, …}"""
    out = {}
    for part in re.split(r"\s*/\s*", cell.replace("−", "-").replace(",", "")):
        m = re.match(r"^(.*?)\s*([-+]?\d+(?:\.\d+)?)\D*$", part.strip())
        if m and m.group(1):
            out[m.group(1).strip()] = float(m.group(2))
    return out


def record(text):
    """사람이 둔 판을 차례마다 옮겨 적은 표에서 버릇을 센다. 까닭은 짐작이므로 후보를 함께 알린다"""
    turns = [r for r in table_rows(section(text, "차례")) if r.get("고른 것")]
    if not turns:
        raise ValueError("'차례' 표가 비었음")
    games = {}
    for r in turns:
        games.setdefault(r.get("판") or "1", []).append(r)
    rows, notes = [["판", "차례", "보이는 가장 큰 숫자를 고름", "되풀이", "할 수 있는 것이 없던 차례", "경고가 뜬 차례"]], []
    big_hit = big_all = 0
    used, best, warn_all, follow = {}, {}, 0, []
    for name, game in games.items():
        picks, hit, seen, dead = [], 0, 0, []
        for i, r in enumerate(game, 1):
            pick, view = r["고른 것"], shown(r.get("보이던 숫자", ""))
            if num(r.get("할 수 있던 것", "1"), 1) == 0:
                dead.append(i)
                continue  # 막힌 뒤의 고르기는 버릇으로 세지 않는다
            picks.append(pick)
            used[pick] = used.get(pick, 0) + 1
            for k in view:
                used.setdefault(k, 0)
            if r.get("가장 나았던 것") and r["가장 나았던 것"] != "-":
                best[r["가장 나았던 것"]] = best.get(r["가장 나았던 것"], 0) + 1
            if len(view) > 1 and pick in view:
                seen, hit = seen + 1, hit + (view[pick] >= max(view.values()))
        warned = sum(r.get("경고", "") not in ("", "-", "없음") for r in game)
        warn_all += warned
        big_hit, big_all = big_hit + hit, big_all + seen
        loops = {k: sum(a == b for a, b in zip(picks, picks[k:])) / (len(picks) - k) for k in range(1, 7) if len(picks) - k >= 6}
        k = max(loops, key=loops.get) if loops else 0
        rows.append([name, str(len(game)), f"{hit}/{seen}" if seen else "-", f"{k}차례 전과 같음 {loops[k]:.0%}" if k else "-",
                     f"{len(dead)} ({dead[0]}째부터)" if dead else "0", str(warned)])
        luck = sum((picks.count(p) / len(picks)) ** 2 for p in set(picks)) if picks else 0  # 아무 때나 골라도 이만큼은 같다
        if seen >= 8 and hit / seen >= 0.8:
            follow.append(f"{name} {hit}/{seen}")
        if k and loops[k] >= max(0.6, luck + 0.2):
            notes.append(f"{name}: {k}차례마다 같은 것을 고름 ({loops[k]:.0%}). 차례로 돌거나, 규칙이 그렇게 만듦")
        if dead:
            tail = len(game) - dead[0] + 1 == len(dead)
            notes.append(f"{name}: {dead[0]}째 차례부터 할 수 있는 것이 없음 ({len(dead)}차례{', 끝까지' if tail else ''}). 막다른 곳(RISK-04). 바로 앞에서 고른 것을 보기")
    if follow:
        notes.append(f"보이는 가장 큰 숫자를 고른 차례: {', '.join(follow)} (모두 합쳐 {big_hit}/{big_all}). 화면이 답을 알려 줌 (PLAY-12 어디까지 보여 줄까)")
        if any("차례마다 같은 것" in n for n in notes):
            notes.append("되풀이와 큰 숫자가 함께 나옴. 되풀이는 큰 숫자를 따라간 결과일 수 있으니 한쪽으로 단정하지 않기")
    never = [k for k, v in used.items() if not v]
    if never:
        notes.append(f"보였는데 한 번도 안 고른 것: {', '.join(never)}")
    for k, v in best.items():
        if v >= 3 and used.get(k, 0) * 3 < v:
            notes.append(f"'{k}'이(가) 가장 나았던 차례는 {v}번인데 고른 것은 {used.get(k, 0)}번. 언제 좋은지 안 보임")
    if len(turns) >= 10 and warn_all / len(turns) >= 0.3:
        notes.append(f"경고가 {warn_all}/{len(turns)}차례에 뜸. 잦아서 흐려짐. 되돌릴 수 없는 일의 경고는 모습을 다르게")
    if len(games) < 2:
        notes.append("한 판뿐임. 버릇인지 그 판의 사정인지 가리려면 두 판이 더 필요함")
    return md(rows) + "\n\n사람이 둔 판을 센 것이다. 왜 그렇게 골랐는지는 그 사람에게 묻는다.", notes


def learn(text):
    """가르칠 것의 순서표: 한꺼번에 몰리는지, 배운 뒤 다시 쓰이는지, 도움 없이 해 볼 자리가 있는지"""
    table = [r for r in table_rows(section(text, "배울 것")) if r.get("배울 것")]
    if not table:
        raise ValueError("'배울 것' 표가 비었음")
    total, limit = int(num(field(text, "전체"))), int(num(field(text, "한 단계에 새것"), 1))
    if total < 1:
        raise ValueError("'전체'(단계 수)가 없음")
    steps = lambda r, k: [int(x) for x in re.findall(r"\d+", r.get(k, ""))]  # noqa: E731
    rows, notes, first = [["배울 것", *(str(i) for i in range(1, total + 1)), "쓰임"]], [], {}
    for r in table:
        name, start = r["배울 것"], steps(r, "처음")
        if not start:
            raise ValueError(f"'{name}'의 '처음'이 비었음")
        first[name] = start[0]
        marks = {"○": steps(r, "다시"), "◎": steps(r, "섞어서"), "◆": steps(r, "도움 없이")}
        far = [i for v in ([start], *marks.values()) for s in v for i in ([s] if isinstance(s, int) else s) if not 1 <= i <= total]
        if far:
            raise ValueError(f"'{name}'의 단계 {far[0]}이(가) 1~{total} 밖")
        cells = ["●" if i == start[0] else "" for i in range(1, total + 1)]
        for m, at in marks.items():
            for i in at:
                cells[i - 1] += m
        later = sorted(i for at in marks.values() for i in at)
        rows.append([name, *(c or "·" for c in cells), str(1 + len(later))])
        if any(i < start[0] for i in later):
            notes.append(f"'{name}': 처음 만나기({start[0]}) 전에 쓰는 단계가 적혀 있음")
        if len(later) < 2:
            notes.append(f"'{name}': 처음 뒤로 {len(later)}번만 쓰임. 두 번은 더 나와야 남음 (간격을 두고 다시)")
        elif min(later) - start[0] > max(1, total / 5):
            notes.append(f"'{name}': 배우고 {min(later) - start[0]}단계 뒤에야 다시 씀. 바로 뒤에 한 번")
        if not marks["◆"]:
            notes.append(f"'{name}': 도움 없이 하는 자리가 없음. 배웠는지 알 수 없음 (도움 걷어 내기)")
    for r in table:
        need = [x.strip() for x in re.split(r"\s*,\s*", r.get("먼저 알아야 할 것", "")) if x.strip(" -")]
        for n in need:
            if n not in first:
                notes.append(f"'{r['배울 것']}'보다 먼저 알아야 할 '{n}'이(가) 표에 없음")
            elif first[n] > first[r["배울 것"]]:
                notes.append(f"순서가 뒤집힘: '{r['배울 것']}'({first[r['배울 것']]})에 필요한 '{n}'을(를) {first[n]}에 배움")
    for i in range(1, total + 1):
        new = [n for n, s in first.items() if s == i]
        if len(new) > limit:
            notes.append(f"{i}단계에 새것이 {len(new)}개: {', '.join(new)}. 바라는 것은 {limit}개까지")
    if total >= 3 and len(first) >= 4:
        early = sum(s <= total / 3 for s in first.values())
        if early * 2 > len(first):
            notes.append(f"새것 {len(first)}개 가운데 {early}개가 처음 1/3에 몰림")
        if max(first.values()) <= total / 2:
            notes.append("뒤의 절반에 새로 배우는 것이 없음. 아는 것을 뒤집거나 합치기")
    word = [r["배울 것"] for r in table if "글" in r.get("무엇이 가르치나", "")]
    if len(word) * 3 > len(table):
        notes.append(f"글로 가르치는 것이 {len(word)}/{len(table)}개: {', '.join(word)}. 해 보면 아는 것부터 글을 빼기")
    return md(rows) + "\n\n● 처음 / ○ 다시 / ◎ 섞어서 / ◆ 도움 없이. 순서만 본 것이다. 알아듣는지는 처음 하는 사람이 알려 준다.", notes


def firsts(text):
    """처음 하는 사람들의 기록: 여럿이 같은 데서 막히는지, 도움 없이 알아냈는지, 나중에 혼자 해내는지"""
    table = [r for r in table_rows(section(text, "기록")) if r.get("배울 것") and r.get("사람")]
    if not table:
        raise ValueError("'기록' 표가 비었음")
    slow, many = num(field(text, "막힘"), 60), num(field(text, "틀림"), 4)
    has = lambda r, k: re.search(r"\d", r.get(k, "")) is not None  # noqa: E731
    fresh = [r for r in table if "만든 사람" not in r["사람"]]
    rows, notes = [["배울 것", "사람", "해내기까지(가운데)", "틀린 수(가운데)", "도움 본 사람", "막힌 사람", "다시 혼자"]], []
    for name in dict.fromkeys(r["배울 것"] for r in table):
        mine = [r for r in (fresh or table) if r["배울 것"] == name]
        if not mine:
            continue
        took = [num(r["처음 해냄"]) - num(r["처음 만남"]) for r in mine if has(r, "처음 해냄") and has(r, "처음 만남")]
        wrong = [num(r.get("틀린 수", "0")) for r in mine]
        helped = [r["사람"] for r in mine if num(r.get("도움", "0")) > 0]
        stuck = [r["사람"] for r in mine if not has(r, "처음 해냄") or num(r["처음 해냄"]) - num(r.get("처음 만남", "0")) > slow or num(r.get("틀린 수", "0")) >= many]
        pairs = [re.findall(r"\d+", r.get("다시 혼자", "")) for r in mine]
        done, met = sum(int(p[0]) for p in pairs if len(p) > 1), sum(int(p[1]) for p in pairs if len(p) > 1)
        mid = lambda a, unit="": f"{statistics.median(a):g}{unit}" if a else "-"  # noqa: E731
        rows.append([name, str(len(mine)), mid(took, "초"), mid(wrong), str(len(helped)), str(len(stuck)), f"{done}/{met}" if met else "-"])
        if len(stuck) > 1:
            notes.append(f"'{name}': {', '.join(stuck)}이(가) 모두 막힘. 그 사람들 탓이 아님. 무엇이 가르치는지를 바꾸기")
        elif stuck:
            notes.append(f"'{name}': {stuck[0]}이(가) 막힘. 다음 사람도 여기서 막히는지 보기")
        if len(helped) > 1 and len(helped) * 2 >= len(mine):
            notes.append(f"'{name}': {len(mine)}명 가운데 {len(helped)}명이 도움이 나와야 해냄. 도움이 보여 준 것을 처음부터 상황에 넣기")
        if met >= 2 and done * 2 < met:
            notes.append(f"'{name}': 다시 나왔을 때 혼자 해낸 것이 {done}/{met}. 따라 한 것이지 배운 것이 아님 (간격을 두고 다시)")
        if len(mine) > 1 and not any(wrong) and took and max(took) <= 5:
            notes.append(f"'{name}': 모두 틀리지 않고 5초 안에 앎. 따로 가르치는 것이 있으면 빼도 됨")
    people = list(dict.fromkeys(r["사람"] for r in fresh))
    if not people:
        notes.append("만든 사람의 기록뿐임. 처음 보는 사람이 알아듣는지는 아직 모름")
    elif len(people) == 1:
        notes.append(f"{people[0]} 한 사람의 기록임. 이 사람의 사정인지 가리려면 다른 사람의 첫판도 보기")
    tail = "처음 하는 사람의 기록을 센 것이다. 만든 사람의 기록은 셈에서 뺐다." if fresh else "만든 사람의 기록이다."
    return md(rows) + "\n\n" + tail, notes


KINDS = {"배움": learn, "첫판": firsts, "기록": record, "자원": resource, "성장": growth, "확률": odds, "전투": battle, "상성": matchup, "선택": choice}


def report(text):
    kind = field(text, "종류") or "자원"
    if kind not in KINDS:
        raise ValueError(f"종류 '{kind}'을(를) 모름. {', '.join(KINDS)} 중 하나")
    table, notes = KINDS[kind](text)
    return table, notes + (["양식의 보기 줄이 남아 있음"] if "(보기)" in text else [])


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("files", nargs="+")
    p.add_argument("--적기", dest="write", action="store_true")
    p.add_argument("--양식", dest="blank", choices=TEMPLATES, metavar="종류")
    a = p.parse_args()
    if a.blank:
        path = Path(a.files[0])
        if path.exists():
            print(f"이미 있어서 만들지 않음: {path}", file=sys.stderr)
            return 2
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text((Path(__file__).resolve().parent.parent / "templates" / TEMPLATES[a.blank]).read_text(encoding="utf-8"), encoding="utf-8")
        print(f"만듦: {path}")
        return 0
    return max(run(Path(f), a.write, len(a.files) > 1) for f in a.files)


def run(path, write, titled):
    text = path.read_text(encoding="utf-8")
    if titled:
        print(f"\n# {path}")
    try:
        table, notes = report(text)
    except (ValueError, KeyError) as e:
        print(f"계산할 수 없음: {e}", file=sys.stderr)
        return 2
    notes += stale(text, find_root(path.parent))
    result = "\n".join([table, "", *[f"- [살피기] {n}" for n in notes], *([""] if notes else []),
                        "계산값이다. 실제로 해 보고 확인한다."])
    print(result)
    if write:
        body = f"## 결과\n\n{MARK}\n\n{result}\n"
        cut = re.search(rf"^## 결과\n+{re.escape(MARK)}.*?(?=^## |\Z)", text, flags=re.M | re.S)
        text = text[:cut.start()] + body + text[cut.end():] if cut else text.rstrip() + "\n\n" + body
        path.write_text(text, encoding="utf-8")
    return 1 if notes else 0


if __name__ == "__main__":
    sys.exit(main())
