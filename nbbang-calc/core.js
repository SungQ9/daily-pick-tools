/*!
 * 모임·여행 N빵 정산기 — 계산 핵심(core)
 * 외부 의존성 0. 브라우저·Node·QuickJS 어디서나 동작하도록 순수 JS(ES5 문법)로 작성.
 * - 항목별 가중치 분배 + 고정 금액 빼기(다른 참여자에게 재분배)
 * - 1원 단위 최대잔여법 / 100원·1,000원 단위 반올림(차액은 결제자 또는 총무)
 * - 그리디 최소 송금 목록
 * - URL 해시용 base64url(UTF-8) 인코딩/디코딩 + 검증
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.NbbangCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SITE_URL = "https://alzzatools.com/daily-pick-tools/nbbang-calc/";
  var HASH_PREFIX = "nbbang=";
  var MAX_PARTICIPANTS = 12;
  var MIN_PARTICIPANTS = 2;
  var MAX_EXPENSES = 30;
  var MAX_NAME_LEN = 12;
  var MAX_TITLE_LEN = 30;
  var MAX_AMOUNT = 999999999; /* 약 9.99억 원 */
  var MAX_WEIGHT = 10;
  var MAX_HASH_LEN = 1800;
  var DEFAULT_NAMES = ["지민", "도윤", "민수", "하은", "서연", "시우", "지우", "현우", "수아", "준서", "예린", "민지"];
  var UNIT_OPTIONS = [1, 100, 1000];

  /* ---------- 숫자·문자 도우미 ---------- */

  function toInt(value, fallback) {
    if (typeof value === "number") {
      if (!isFinite(value)) return fallback || 0;
      return Math.floor(value);
    }
    var digits = String(value == null ? "" : value).replace(/[^0-9-]/g, "");
    if (digits === "" || digits === "-") return fallback || 0;
    var n = parseInt(digits, 10);
    if (!isFinite(n)) return fallback || 0;
    return n;
  }

  function clampInt(value, min, max, fallback) {
    var n = toInt(value, fallback == null ? min : fallback);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function round2(value) {
    var n = Number(value);
    if (!isFinite(n) || n < 0) n = 0;
    if (n > MAX_WEIGHT) n = MAX_WEIGHT;
    return Math.round(n * 100) / 100;
  }

  function trimText(text, maxLen) {
    var s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (s.length > maxLen) s = s.slice(0, maxLen);
    return s;
  }

  function formatNumber(value) {
    var n = Math.round(Number(value) || 0);
    var sign = n < 0 ? "-" : "";
    var s = String(Math.abs(n));
    return sign + s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function formatWon(value) {
    return formatNumber(value) + "원";
  }

  /* ---------- 상태 기본값·정규화 ---------- */

  function defaultPartsFor(participantIds) {
    var out = [];
    for (var i = 0; i < participantIds.length; i++) {
      out.push({ id: participantIds[i], w: 1, d: 0 });
    }
    return out;
  }

  function createDefaultState() {
    var state = {
      v: 1,
      participants: [
        { id: "p1", name: "지민" },
        { id: "p2", name: "도윤" },
        { id: "p3", name: "민수" },
        { id: "p4", name: "하은" }
      ],
      expenses: [
        {
          id: "e1",
          title: "1차 고기집",
          amount: 120000,
          payerId: "p1",
          parts: [
            { id: "p1", w: 1, d: 0 },
            { id: "p2", w: 1, d: 0 },
            { id: "p3", w: 1, d: 0 },
            { id: "p4", w: 1, d: 0 }
          ]
        },
        {
          id: "e2",
          title: "2차 카페",
          amount: 28000,
          payerId: "p3",
          parts: [
            { id: "p2", w: 1, d: 0 },
            { id: "p3", w: 1, d: 0 },
            { id: "p4", w: 1, d: 0 }
          ]
        },
        {
          id: "e3",
          title: "3차 택시비",
          amount: 32000,
          payerId: "p2",
          parts: [
            { id: "p1", w: 1, d: 0 },
            { id: "p2", w: 1, d: 0 },
            { id: "p3", w: 1, d: 0 },
            { id: "p4", w: 1, d: 0 }
          ]
        }
      ],
      rounding: 1,
      diffBearer: "payer"
    };
    return state;
  }

  function nextId(state, prefix) {
    var max = 0;
    var re = new RegExp("^" + prefix + "(\\d+)$");
    var i, m;
    if (prefix === "p") {
      for (i = 0; i < state.participants.length; i++) {
        m = re.exec(state.participants[i].id);
        if (m && parseInt(m[1], 10) > max) max = parseInt(m[1], 10);
      }
    } else {
      for (i = 0; i < state.expenses.length; i++) {
        m = re.exec(state.expenses[i].id);
        if (m && parseInt(m[1], 10) > max) max = parseInt(m[1], 10);
      }
    }
    return prefix + (max + 1);
  }

  function nextDefaultName(state) {
    var used = {};
    var i;
    for (i = 0; i < state.participants.length; i++) used[state.participants[i].name] = true;
    for (i = 0; i < DEFAULT_NAMES.length; i++) {
      if (!used[DEFAULT_NAMES[i]]) return DEFAULT_NAMES[i];
    }
    var n = state.participants.length + 1;
    while (used["참가자 " + n]) n++;
    return "참가자 " + n;
  }

  function addParticipant(state, name) {
    if (state.participants.length >= MAX_PARTICIPANTS) return null;
    var finalName = trimText(name, MAX_NAME_LEN);
    if (!finalName) finalName = nextDefaultName(state);
    var p = { id: nextId(state, "p"), name: finalName };
    state.participants.push(p);
    for (var i = 0; i < state.expenses.length; i++) {
      var exp = state.expenses[i];
      exp.parts.push({ id: p.id, w: 1, d: 0 });
    }
    return p;
  }

  function removeParticipant(state, id) {
    if (state.participants.length <= MIN_PARTICIPANTS) return false;
    var idx = -1, i, j;
    for (i = 0; i < state.participants.length; i++) {
      if (state.participants[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return false;
    state.participants.splice(idx, 1);
    var fallbackId = state.participants[0].id;
    for (i = 0; i < state.expenses.length; i++) {
      var exp = state.expenses[i];
      var parts = [];
      for (j = 0; j < exp.parts.length; j++) {
        if (exp.parts[j].id !== id) parts.push(exp.parts[j]);
      }
      if (parts.length === 0) parts.push({ id: fallbackId, w: 1, d: 0 });
      exp.parts = parts;
      if (exp.payerId === id) exp.payerId = fallbackId;
    }
    return true;
  }

  function setParticipantCount(state, count) {
    var target = clampInt(count, MIN_PARTICIPANTS, MAX_PARTICIPANTS, state.participants.length);
    while (state.participants.length < target) {
      addParticipant(state, "");
    }
    while (state.participants.length > target) {
      var last = state.participants[state.participants.length - 1];
      if (!removeParticipant(state, last.id)) break;
    }
    return state;
  }

  function addExpense(state, title, amount, payerId) {
    if (state.expenses.length >= MAX_EXPENSES) return null;
    var payer = payerId && hasParticipant(state, payerId) ? payerId : state.participants[0].id;
    var exp = {
      id: nextId(state, "e"),
      title: trimText(title, MAX_TITLE_LEN),
      amount: clampInt(amount, 0, MAX_AMOUNT, 0),
      payerId: payer,
      parts: defaultPartsFor(state.participants.map(function (p) { return p.id; }))
    };
    state.expenses.push(exp);
    return exp;
  }

  function removeExpense(state, id) {
    for (var i = 0; i < state.expenses.length; i++) {
      if (state.expenses[i].id === id) {
        state.expenses.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  function hasParticipant(state, id) {
    for (var i = 0; i < state.participants.length; i++) {
      if (state.participants[i].id === id) return true;
    }
    return false;
  }

  function findExpense(state, id) {
    for (var i = 0; i < state.expenses.length; i++) {
      if (state.expenses[i].id === id) return state.expenses[i];
    }
    return null;
  }

  function setExpenseParticipant(state, expenseId, participantId, on) {
    var exp = findExpense(state, expenseId);
    if (!exp || !hasParticipant(state, participantId)) return false;
    var i, found = -1;
    for (i = 0; i < exp.parts.length; i++) {
      if (exp.parts[i].id === participantId) { found = i; break; }
    }
    if (on) {
      if (found < 0) exp.parts.push({ id: participantId, w: 1, d: 0 });
      return true;
    }
    if (found < 0) return true;
    if (exp.parts.length <= 1) return false; /* 참여자 최소 1명 */
    exp.parts.splice(found, 1);
    return true;
  }

  function setExpensePartValue(state, expenseId, participantId, key, value) {
    var exp = findExpense(state, expenseId);
    if (!exp) return;
    for (var i = 0; i < exp.parts.length; i++) {
      if (exp.parts[i].id !== participantId) continue;
      if (key === "w") exp.parts[i].w = round2(value);
      else if (key === "d") exp.parts[i].d = clampInt(value, 0, MAX_AMOUNT, 0);
      return;
    }
  }

  /* ---------- 항목별 부담액 계산 ---------- */

  function expenseLabel(exp, index) {
    var t = trimText(exp && exp.title, MAX_TITLE_LEN);
    return t || ("지출 " + (index + 1));
  }

  /**
   * 한 지출 항목의 참여자별 부담액(정수 원)을 계산한다. 합계는 항상 amount와 정확히 같다.
   * 가중치 w(기본 1)로 나눈 뒤, 고정 금액 빼기 d는 그 사람의 기본 부담액 한도 안에서 빼고
   * 나머지 참여자들에게 가중치 비율로 다시 나눠 준다.
   */
  function computeExpenseShares(exp, state) {
    var amount = clampInt(exp.amount, 0, MAX_AMOUNT, 0);
    var pIds = state.participants.map(function (p) { return p.id; });
    var order = {};
    var shares = {};
    var i;
    for (i = 0; i < pIds.length; i++) {
      order[pIds[i]] = i;
      shares[pIds[i]] = 0;
    }
    if (amount <= 0) return { amount: 0, shares: shares };

    var active = [];
    var seen = {};
    for (i = 0; i < exp.parts.length; i++) {
      var part = exp.parts[i];
      if (!(part.id in order) || seen[part.id]) continue;
      seen[part.id] = true;
      active.push({ id: part.id, w: round2(part.w), d: clampInt(part.d, 0, MAX_AMOUNT, 0) });
    }
    if (active.length === 0) {
      for (i = 0; i < pIds.length; i++) active.push({ id: pIds[i], w: 1, d: 0 });
    }

    var W = 0;
    for (i = 0; i < active.length; i++) W += active[i].w;
    if (W <= 0) {
      /* 모두 0이면 균등 분할로 안전하게 폴백 */
      for (i = 0; i < active.length; i++) active[i].w = 1;
      W = active.length;
    }

    var positive = 0;
    for (i = 0; i < active.length; i++) if (active[i].w > 0) positive++;

    var base = {}, effD = {};
    for (i = 0; i < active.length; i++) {
      var a = active[i];
      base[a.id] = a.w > 0 ? (amount * a.w) / W : 0;
      effD[a.id] = 0;
    }
    if (positive >= 2) {
      for (i = 0; i < active.length; i++) {
        var p = active[i];
        if (p.w <= 0) continue;
        var d = Math.max(0, Math.min(p.d, base[p.id]));
        effD[p.id] = d;
      }
    }

    var exact = {};
    for (i = 0; i < active.length; i++) {
      var x = active[i];
      if (x.w <= 0) { exact[x.id] = 0; continue; }
      var val = base[x.id] - effD[x.id];
      for (var j = 0; j < active.length; j++) {
        if (i === j) continue;
        var y = active[j];
        if (y.w <= 0 || effD[y.id] <= 0) continue;
        var denom = W - y.w;
        if (denom > 0) val += effD[y.id] * (x.w / denom);
      }
      exact[x.id] = val < 0 ? 0 : val;
    }

    /* 최대잔여법: 내림 후 남는 원을 소수부가 큰 사람 순서(동률이면 참가자 순서)로 1원씩 */
    var rows = [];
    var floorSum = 0;
    for (i = 0; i < active.length; i++) {
      var id = active[i].id;
      var v = exact[id] || 0;
      var fl = Math.floor(v + 1e-9);
      if (fl < 0) fl = 0;
      var frac = v - fl;
      if (frac < 0) frac = 0;
      rows.push({ id: id, floor: fl, frac: frac, ord: order[id] });
      floorSum += fl;
    }
    rows.sort(function (a, b) {
      if (b.frac !== a.frac) return b.frac - a.frac;
      return a.ord - b.ord;
    });
    var left = amount - floorSum;
    var idx = 0, guard = 0;
    while (left > 0 && rows.length > 0 && guard < 1000) {
      rows[idx % rows.length].floor += 1;
      left -= 1;
      idx += 1;
      guard += 1;
    }
    /* 이론상 left<0은 없지만 부동소수 오차 대비 안전장치 */
    idx = rows.length - 1;
    guard = 0;
    while (left < 0 && rows.length > 0 && guard < 1000) {
      if (rows[idx % rows.length].floor > 0) {
        rows[idx % rows.length].floor -= 1;
        left += 1;
      }
      idx -= 1;
      guard += 1;
    }
    for (i = 0; i < rows.length; i++) shares[rows[i].id] = rows[i].floor;
    return { amount: amount, shares: shares };
  }

  /* ---------- 정산·그리디 송금 ---------- */

  function roundHalfAwayFromZero(value, unit) {
    if (!isFinite(value) || value === 0) return 0;
    var sign = value < 0 ? -1 : 1;
    var abs = Math.abs(value);
    return sign * Math.floor(abs / unit + 0.5) * unit;
  }

  function greedySettle(netList, order) {
    var debtors = [], creditors = [];
    for (var i = 0; i < netList.length; i++) {
      var item = netList[i];
      if (item.net < 0) debtors.push({ id: item.id, amt: -item.net, ord: order[item.id] });
      else if (item.net > 0) creditors.push({ id: item.id, amt: item.net, ord: order[item.id] });
    }
    debtors.sort(function (a, b) { return b.amt - a.amt || a.ord - b.ord; });
    creditors.sort(function (a, b) { return b.amt - a.amt || a.ord - b.ord; });

    var di = 0, ci = 0, out = [];
    while (di < debtors.length && ci < creditors.length) {
      var d = debtors[di], c = creditors[ci];
      var amt = Math.min(d.amt, c.amt);
      if (amt > 0) out.push({ fromId: d.id, toId: c.id, amount: amt });
      d.amt -= amt;
      c.amt -= amt;
      if (d.amt === 0) di++;
      if (c.amt === 0) ci++;
    }
    return out;
  }

  function calculate(state) {
    var pIds = state.participants.map(function (p) { return p.id; });
    var names = {};
    var order = {};
    var i, id;
    for (i = 0; i < state.participants.length; i++) {
      names[state.participants[i].id] = state.participants[i].name || ("참가자 " + (i + 1));
      order[state.participants[i].id] = i;
    }
    var paid = {}, burdenExact = {}, attendee = {};
    for (i = 0; i < pIds.length; i++) {
      paid[pIds[i]] = 0;
      burdenExact[pIds[i]] = 0;
    }

    var items = [], total = 0, activeExpenseCount = 0;
    for (var e = 0; e < state.expenses.length; e++) {
      var exp = state.expenses[e];
      var amount = clampInt(exp.amount, 0, MAX_AMOUNT, 0);
      var cs = computeExpenseShares(exp, state);
      var payerId = names[exp.payerId] !== undefined ? exp.payerId : pIds[0];
      paid[payerId] += amount;
      total += amount;
      if (amount > 0) activeExpenseCount++;
      for (id in cs.shares) {
        if (!Object.prototype.hasOwnProperty.call(cs.shares, id)) continue;
        burdenExact[id] += cs.shares[id];
        if (amount > 0 && cs.shares[id] > 0) attendee[id] = true;
      }
      items.push({
        id: exp.id,
        index: e,
        label: expenseLabel(exp, e),
        amount: amount,
        payerId: payerId,
        shares: cs.shares
      });
    }

    var exactNet = {};
    for (i = 0; i < pIds.length; i++) exactNet[pIds[i]] = paid[pIds[i]] - burdenExact[pIds[i]];

    var unit = UNIT_OPTIONS.indexOf(state.rounding) >= 0 ? state.rounding : 1;
    var net = {}, burden = {}, bearerId = null, roundedSum = 0, diff = 0, adjustments = [];
    if (unit === 1) {
      for (i = 0; i < pIds.length; i++) {
        id = pIds[i];
        burden[id] = burdenExact[id];
        net[id] = exactNet[id];
      }
    } else {
      /* 부담할 돈을 단위로 반올림 → 합계와 총 지출의 차액을 결제자/총무 부담액에 반영 */
      var roundedBurden = {};
      for (i = 0; i < pIds.length; i++) {
        id = pIds[i];
        roundedBurden[id] = roundHalfAwayFromZero(burdenExact[id], unit);
        roundedSum += roundedBurden[id];
      }
      diff = total - roundedSum; /* 양수: 차액을 더 부담, 음수: 차액만큼 덜 부담 */
      if (state.diffBearer === "treasurer") {
        bearerId = pIds[0];
      } else {
        /* 결제자 = 가장 많이 결제한 사람(동률이면 참가자 순서) */
        var maxPaid = -1;
        bearerId = pIds[0];
        for (i = 0; i < pIds.length; i++) {
          id = pIds[i];
          if (paid[id] > maxPaid) { maxPaid = paid[id]; bearerId = id; }
        }
      }
      /* 반올림된 부담액을 복사 */
      for (i = 0; i < pIds.length; i++) {
        id = pIds[i];
        burden[id] = roundedBurden[id];
      }
      /* 1차: 지정된 차액 부담자에게 더하거나 뺀다. */
      var primaryAdjust = diff;
      var afterPrimary = burden[bearerId] + primaryAdjust;
      if (afterPrimary < 0) {
        primaryAdjust = -burden[bearerId]; /* 0원까지만 차감 */
      }
      if (primaryAdjust !== 0) {
        burden[bearerId] += primaryAdjust;
        adjustments.push({ id: bearerId, amount: primaryAdjust });
      }
      /* 2차(예외): 차액이 지정된 부담자의 부담액보다 커서 0원 아래로 내려가야 하면
         남은 차액을 부담액이 큰 다른 참여자부터 차감해 조정한다. */
      var remaining = diff - primaryAdjust;
      if (remaining !== 0) {
        var orderCandidates = pIds.slice().sort(function (a, b) {
          return burden[b] - burden[a] || order[a] - order[b];
        });
        for (i = 0; i < orderCandidates.length && remaining !== 0; i++) {
          id = orderCandidates[i];
          if (id === bearerId) continue;
          if (remaining < 0) {
            var take = Math.min(-remaining, burden[id]);
            if (take > 0) {
              burden[id] -= take;
              remaining += take;
              adjustments.push({ id: id, amount: -take });
            }
          } else {
            burden[id] += remaining;
            adjustments.push({ id: id, amount: remaining });
            remaining = 0;
          }
        }
      }
      for (i = 0; i < pIds.length; i++) {
        id = pIds[i];
        net[id] = paid[id] - burden[id];
      }
    }

    var rows = [];
    var netList = [];
    for (i = 0; i < pIds.length; i++) {
      id = pIds[i];
      rows.push({
        id: id,
        name: names[id],
        paid: paid[id],
        burden: burden[id],
        burdenExact: burdenExact[id],
        net: net[id]
      });
      netList.push({ id: id, net: net[id] });
    }
    var transfers = greedySettle(netList, order);

    var attendeeIds = [];
    for (i = 0; i < pIds.length; i++) if (attendee[pIds[i]]) attendeeIds.push(pIds[i]);
    var avg = attendeeIds.length > 0 ? Math.round(total / attendeeIds.length) : 0;

    var rounding = {
      unit: unit,
      roundedSum: unit === 1 ? total : roundedSum,
      diff: unit === 1 ? 0 : diff,
      bearerAdjustment: unit === 1 ? 0 : (adjustments.length > 0 ? adjustments[0].amount : 0),
      adjustments: adjustments,
      bearerId: unit === 1 ? null : bearerId,
      bearerName: unit === 1 ? null : names[bearerId],
      changed: unit === 1 ? false : diff !== 0
    };

    return {
      total: total,
      avg: avg,
      avgDivisor: attendeeIds.length,
      attendeeIds: attendeeIds,
      attendeeCount: attendeeIds.length,
      participantCount: pIds.length,
      expenseCount: activeExpenseCount,
      items: items,
      paid: paid,
      burdenExact: burdenExact,
      burden: burden,
      net: net,
      exactNet: exactNet,
      rows: rows,
      transfers: transfers,
      transferCount: transfers.length,
      rounding: rounding,
      names: names
    };
  }

  /* ---------- 공유 텍스트 ---------- */

  function describeParticipants(exp, state) {
    var names = [];
    var included = {};
    var i;
    for (i = 0; i < exp.parts.length; i++) included[exp.parts[i].id] = true;
    for (i = 0; i < state.participants.length; i++) {
      var p = state.participants[i];
      if (included[p.id]) names.push(p.name || ("참가자 " + (i + 1)));
    }
    if (names.length === state.participants.length && state.participants.length > 0) return "전원";
    if (names.length === 0) return "참여자 없음";
    return names.join(", ");
  }

  function roundingNoteText(result) {
    var r = result.rounding;
    if (!r || r.unit === 1) return "";
    var unitText = formatWon(r.unit);
    if (r.diff === 0) return unitText + " 단위로 반올림했어요(차액 없음).";
    var adjs = r.adjustments || [];
    if (adjs.length === 1) {
      var a = adjs[0];
      var who = result.names[a.id] || r.bearerName;
      if (a.amount > 0) return unitText + " 단위 반올림 차액 " + formatWon(a.amount) + "은 " + who + "님이 더 부담했어요.";
      return unitText + " 단위 반올림 차액 " + formatWon(-a.amount) + "은 " + who + "님이 덜 부담했어요.";
    }
    /* 지정된 차액 부담자의 부담액이 부족해 다른 참여자 부담에서 나눠 조정한 예외 */
    var parts = [];
    for (var i = 0; i < adjs.length; i++) {
      var x = adjs[i];
      var nm = result.names[x.id] || "";
      parts.push(nm + " " + (x.amount > 0 ? "+" : "−") + formatWon(Math.abs(x.amount)));
    }
    return unitText + " 단위 반올림 차액 " + formatWon(Math.abs(r.diff)) + "은 " + r.bearerName + "님 부담액이 부족해 " + parts.join(", ") + "로 조정했어요.";
  }

  function buildShareText(state, precomputed) {
    var result = precomputed || calculate(state);
    var lines = [];
    var i, j;
    lines.push("모임·여행 N빵 정산");
    if (result.attendeeCount > 0) {
      lines.push("총 지출 " + formatWon(result.total) + " · 참여 " + result.attendeeCount + "명 · 1인 평균 " + formatWon(result.avg));
    } else {
      lines.push("총 지출 " + formatWon(result.total));
    }
    lines.push("");

    if (result.transfers.length === 0) {
      lines.push("■ 송금 없음 — 보낼 돈이 없어요.");
    } else {
      lines.push("■ 송금 " + result.transfers.length + "번이면 끝나요");
      for (i = 0; i < result.transfers.length; i++) {
        var t = result.transfers[i];
        lines.push((i + 1) + ". " + result.names[t.fromId] + " → " + result.names[t.toId] + " " + formatWon(t.amount));
      }
    }
    lines.push("");

    lines.push("■ 참가자별 정산");
    for (i = 0; i < result.rows.length; i++) {
      var row = result.rows[i];
      var diff;
      if (row.net > 0) diff = formatWon(row.net) + " 받기";
      else if (row.net < 0) diff = formatWon(-row.net) + " 보내기";
      else diff = "0원 (정산 완료)";
      lines.push("· " + row.name + ": 낸 돈 " + formatWon(row.paid) + " / 부담 " + formatWon(row.burden) + " / " + diff);
    }
    lines.push("");

    lines.push("■ 지출 내역");
    if (state.expenses.length === 0) lines.push("· 지출 없음");
    for (i = 0; i < state.expenses.length; i++) {
      var exp = state.expenses[i];
      var payerName = result.names[exp.payerId] || state.participants[0].name;
      lines.push("· " + expenseLabel(exp, i) + " " + formatWon(exp.amount) + " · 결제 " + payerName + " · 참여 " + describeParticipants(exp, state));
      var weights = [], deducts = [];
      for (j = 0; j < exp.parts.length; j++) {
        var part = exp.parts[j];
        var pname = result.names[part.id];
        if (pname === undefined) continue;
        if (round2(part.w) !== 1) weights.push(pname + " " + round2(part.w));
        if (toInt(part.d, 0) > 0) deducts.push(pname + " " + formatWon(part.d));
      }
      if (weights.length > 0) lines.push("  - 가중치: " + weights.join(", "));
      if (deducts.length > 0) lines.push("  - 고정 빼기: " + deducts.join(", "));
    }

    var rnote = roundingNoteText(result);
    if (rnote) {
      lines.push("");
      lines.push("※ " + rnote);
    }
    lines.push("");
    lines.push("정산기: " + SITE_URL);
    return lines.join("\n");
  }

  /* ---------- URL 해시(base64url UTF-8) ---------- */

  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

  function utf8Encode(str) {
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        var next = str.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          code = 0x10000 + ((code - 0xD800) << 10) + (next - 0xDC00);
          i++;
        }
      }
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) {
        bytes.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else if (code < 0x10000) {
        bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      } else {
        bytes.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return bytes;
  }

  function utf8Decode(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length;) {
      var b = bytes[i++];
      var cp;
      if (b < 0x80) cp = b;
      else if ((b & 0xE0) === 0xC0) {
        if (i >= bytes.length) throw new Error("bad utf8");
        cp = ((b & 0x1F) << 6) | (bytes[i++] & 0x3F);
      } else if ((b & 0xF0) === 0xE0) {
        if (i + 1 >= bytes.length) throw new Error("bad utf8");
        cp = ((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      } else if ((b & 0xF8) === 0xF0) {
        if (i + 2 >= bytes.length) throw new Error("bad utf8");
        cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      } else {
        throw new Error("bad utf8");
      }
      if (cp > 0xFFFF) {
        cp -= 0x10000;
        out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      } else {
        out += String.fromCharCode(cp);
      }
    }
    return out;
  }

  function bytesToBase64Url(bytes) {
    var out = "", i;
    for (i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i];
      var b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
      var b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64[b0 >> 2];
      out += B64[((b0 & 3) << 4) | (b1 >> 4)];
      if (i + 1 < bytes.length) out += B64[((b1 & 15) << 2) | (b2 >> 6)];
      if (i + 2 < bytes.length) out += B64[b2 & 63];
    }
    return out;
  }

  function base64UrlToBytes(str) {
    if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error("bad base64url");
    if (str.length % 4 === 1) throw new Error("bad base64url length");
    var bytes = [];
    var i = 0;
    while (i < str.length) {
      var c0 = B64.indexOf(str.charAt(i++));
      var c1 = i < str.length ? B64.indexOf(str.charAt(i++)) : -1;
      var c2 = i < str.length ? B64.indexOf(str.charAt(i++)) : -1;
      var c3 = i < str.length ? B64.indexOf(str.charAt(i++)) : -1;
      if (c0 < 0 || c1 < 0) throw new Error("bad base64url");
      bytes.push((c0 << 2) | (c1 >> 4));
      if (c2 >= 0) {
        bytes.push(((c1 & 15) << 4) | (c2 >> 2));
        if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
      }
    }
    return bytes;
  }

  function encodeState(state) {
    var pIndex = {};
    var i;
    for (i = 0; i < state.participants.length; i++) pIndex[state.participants[i].id] = i;
    var names = [];
    for (i = 0; i < state.participants.length; i++) names.push(state.participants[i].name);
    var expenses = [];
    for (i = 0; i < state.expenses.length; i++) {
      var exp = state.expenses[i];
      var payerIdx = pIndex[exp.payerId];
      if (payerIdx === undefined) payerIdx = 0;
      var parts = [];
      for (var j = 0; j < exp.parts.length; j++) {
        var part = exp.parts[j];
        var pi = pIndex[part.id];
        if (pi === undefined) continue;
        var w = round2(part.w);
        var d = clampInt(part.d, 0, MAX_AMOUNT, 0);
        if (w === 1 && d === 0) parts.push(pi);
        else parts.push([pi, w, d]);
      }
      expenses.push([trimText(exp.title, MAX_TITLE_LEN), clampInt(exp.amount, 0, MAX_AMOUNT, 0), payerIdx, parts]);
    }
    var compact = [
      1,
      names,
      expenses,
      UNIT_OPTIONS.indexOf(state.rounding) >= 0 ? state.rounding : 1,
      state.diffBearer === "treasurer" ? 1 : 0
    ];
    var json = JSON.stringify(compact);
    return bytesToBase64Url(utf8Encode(json));
  }

  function fail(reason) {
    return { ok: false, reason: reason || "invalid" };
  }

  function decodeState(payload) {
    if (typeof payload !== "string" || payload.length === 0) return fail("empty");
    if (payload.length > MAX_HASH_LEN) return fail("too_long");
    var parsed;
    try {
      var json = utf8Decode(base64UrlToBytes(payload));
      parsed = JSON.parse(json);
    } catch (err) {
      return fail("invalid_encoding");
    }
    if (!Array.isArray(parsed) || parsed.length < 5 || parsed[0] !== 1) return fail("invalid_version");
    var names = parsed[1];
    if (!Array.isArray(names) || names.length < MIN_PARTICIPANTS || names.length > MAX_PARTICIPANTS) return fail("invalid_participants");
    var i, j;
    var cleanNames = [];
    for (i = 0; i < names.length; i++) {
      if (typeof names[i] !== "string") return fail("invalid_name");
      if (names[i].length > 60) return fail("invalid_name");
      var nm = trimText(names[i], MAX_NAME_LEN);
      cleanNames.push(nm || ("참가자 " + (i + 1)));
    }
    var expensesIn = parsed[2];
    if (!Array.isArray(expensesIn) || expensesIn.length > MAX_EXPENSES) return fail("invalid_expenses");
    var cleanExpenses = [];
    for (i = 0; i < expensesIn.length; i++) {
      var item = expensesIn[i];
      if (!Array.isArray(item) || item.length < 4) return fail("invalid_expense");
      if (typeof item[0] !== "string" || item[0].length > 120) return fail("invalid_title");
      var amount = item[1];
      if (typeof amount !== "number" || !isFinite(amount) || amount < 0 || amount > MAX_AMOUNT || Math.floor(amount) !== amount) return fail("invalid_amount");
      var payerIdx = item[2];
      if (typeof payerIdx !== "number" || Math.floor(payerIdx) !== payerIdx || payerIdx < 0 || payerIdx >= names.length) return fail("invalid_payer");
      var partsIn = item[3];
      if (!Array.isArray(partsIn) || partsIn.length === 0 || partsIn.length > names.length) return fail("invalid_parts");
      var seen = {};
      var parts = [];
      for (j = 0; j < partsIn.length; j++) {
        var raw = partsIn[j];
        var pi, w = 1, d = 0;
        if (typeof raw === "number") {
          pi = raw;
        } else if (Array.isArray(raw) && raw.length >= 1) {
          pi = raw[0];
          if (raw.length > 1) w = raw[1];
          if (raw.length > 2) d = raw[2];
        } else {
          return fail("invalid_part");
        }
        if (typeof pi !== "number" || Math.floor(pi) !== pi || pi < 0 || pi >= names.length) return fail("invalid_part_index");
        if (seen[pi]) return fail("duplicate_part");
        seen[pi] = true;
        if (typeof w !== "number" || !isFinite(w) || w < 0 || w > MAX_WEIGHT) return fail("invalid_weight");
        if (typeof d !== "number" || !isFinite(d) || d < 0 || d > MAX_AMOUNT || Math.floor(d) !== d) return fail("invalid_deduction");
        parts.push({ id: "p" + (pi + 1), w: round2(w), d: d });
      }
      cleanExpenses.push({
        id: "e" + (i + 1),
        title: trimText(item[0], MAX_TITLE_LEN),
        amount: amount,
        payerId: "p" + (payerIdx + 1),
        parts: parts
      });
    }
    var unit = parsed[3];
    if (UNIT_OPTIONS.indexOf(unit) < 0) unit = 1;
    var state = {
      v: 1,
      participants: cleanNames.map(function (n, idx) { return { id: "p" + (idx + 1), name: n }; }),
      expenses: cleanExpenses,
      rounding: unit,
      diffBearer: parsed[4] === 1 ? "treasurer" : "payer"
    };
    return { ok: true, state: state };
  }

  function buildShareUrl(state, baseUrl) {
    var base = baseUrl || SITE_URL;
    var payload = encodeState(state);
    if (payload.length > MAX_HASH_LEN) {
      return { ok: false, reason: "too_long", url: base, payload: payload, length: payload.length, max: MAX_HASH_LEN };
    }
    return { ok: true, url: base + "#" + HASH_PREFIX + payload, payload: payload, length: payload.length, max: MAX_HASH_LEN };
  }

  function decodeHash(hash) {
    var raw = String(hash || "");
    if (raw.charAt(0) === "#") raw = raw.slice(1);
    if (raw.indexOf(HASH_PREFIX) !== 0) return fail("not_state_hash");
    return decodeState(raw.slice(HASH_PREFIX.length));
  }

  return {
    SITE_URL: SITE_URL,
    HASH_PREFIX: HASH_PREFIX,
    MAX_PARTICIPANTS: MAX_PARTICIPANTS,
    MIN_PARTICIPANTS: MIN_PARTICIPANTS,
    MAX_EXPENSES: MAX_EXPENSES,
    MAX_NAME_LEN: MAX_NAME_LEN,
    MAX_TITLE_LEN: MAX_TITLE_LEN,
    MAX_AMOUNT: MAX_AMOUNT,
    MAX_WEIGHT: MAX_WEIGHT,
    MAX_HASH_LEN: MAX_HASH_LEN,
    UNIT_OPTIONS: UNIT_OPTIONS,
    DEFAULT_NAMES: DEFAULT_NAMES,
    createDefaultState: createDefaultState,
    addParticipant: addParticipant,
    removeParticipant: removeParticipant,
    setParticipantCount: setParticipantCount,
    addExpense: addExpense,
    removeExpense: removeExpense,
    findExpense: findExpense,
    setExpenseParticipant: setExpenseParticipant,
    setExpensePartValue: setExpensePartValue,
    computeExpenseShares: computeExpenseShares,
    calculate: calculate,
    greedySettle: greedySettle,
    roundHalfAwayFromZero: roundHalfAwayFromZero,
    buildShareText: buildShareText,
    roundingNoteText: roundingNoteText,
    encodeState: encodeState,
    decodeState: decodeState,
    buildShareUrl: buildShareUrl,
    decodeHash: decodeHash,
    formatNumber: formatNumber,
    formatWon: formatWon,
    round2: round2,
    toInt: toInt,
    expenseLabel: expenseLabel,
    describeParticipants: describeParticipants
  };
});
