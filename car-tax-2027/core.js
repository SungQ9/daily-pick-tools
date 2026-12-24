/*!
 * car-tax-2027 core.js
 * 2027 자동차세·연납 할인 계산기(비영업용 승용차 · 전기차/수소차)의 순수 로직.
 * 브라우저(window.CarTax2027Core)와 자동 테스트(QuickJS)가 같은 코드를 사용한다.
 * 서버 통신 없음 · DOM 접근 없음.
 *
 * 근거(2026-12-24 확인):
 *  - 지방세법 제127조 제1항 제1호(배기량별 세율), 제2호(차령 3년 이상 경감), 제3호(그 밖의 승용자동차: 전기·수소 연 10만원)
 *  - 지방세법 제128조 제3항(연납 공제 계산식), 제4항(연세액 10만원 이하 6월 일괄 부과), 제5항(일할계산)
 *  - 지방세법 시행령 제125조 제6항(연납 공제 이자율 연 5%), 제126조(일할계산 방법)
 *  - 지방세법 제151조(지방교육세: 자동차세액의 30%)
 *  - 지방세기본법 제24조 제1항(납부기한 말일이 공휴일이면 익일 연장 → 2027-02-01 월요일)
 */
(function (root) {
  "use strict";

  /* ====================== 상수 ====================== */
  var YEAR = 2027;
  var DAYS_IN_YEAR = 365; // 2027년은 평년
  var EV_BASE = 100000; // 그 밖의 승용자동차(전기·수소) 비영업용 연세액
  var EDU_RATE = 0.30; // 지방교육세 = 자동차세액의 30%
  var INTEREST_RATE = 0.05; // 시행령 제125조 제6항: 연 5%
  var CC_MIN = 50;
  var CC_MAX = 10000;
  var REG_YEAR_MIN = 1980;
  var REG_YEAR_MAX = 2027;

  var RATES = [
    { maxCc: 1000, rate: 80, label: "1,000cc 이하" },
    { maxCc: 1600, rate: 140, label: "1,600cc 이하" },
    { maxCc: Infinity, rate: 200, label: "1,600cc 초과" }
  ];

  var PRESETS = [
    { id: "light", label: "경차 998cc", cc: 998, note: "1,000cc 이하 · 80원/cc" },
    { id: "compact", label: "준중형 1,598cc", cc: 1598, note: "1,600cc 이하 · 140원/cc" },
    { id: "midsize", label: "중형 1,998cc", cc: 1998, note: "1,600cc 초과 · 200원/cc" },
    { id: "large", label: "준대형 2,497cc", cc: 2497, note: "1,600cc 초과 · 200원/cc" },
    { id: "full", label: "대형 3,470cc", cc: 3470, note: "1,600cc 초과 · 200원/cc" }
  ];

  /* 연납 시기(2027년 기준). end = 납부기한(공휴일 연장 반영). */
  var STAGES = [
    {
      id: "regular",
      name: "정기분 (6·12월 분할납부)",
      short: "정기분",
      start: "2027-06-16",
      end: "2027-12-31",
      period: "6/16~6/30 · 12/16~12/31",
      deadlineText: "6월 30일 · 12월 31일",
      days: 0,
      factor: 0,
      expr: "할인 없음",
      note: "제1기분(1~6월)·제2기분(7~12월)으로 나눠 내요. 할인은 없어요."
    },
    {
      id: "jan",
      name: "1월 연납",
      short: "1월 연납",
      recommended: true,
      start: "2027-01-16",
      end: "2027-02-01",
      statutoryEnd: "2027-01-31",
      period: "1/16(토) ~ 2/1(월)",
      deadlineText: "2027-02-01(월)",
      deadlineNote: "1월 31일(일)이 일요일이라 2월 1일(월)까지 하루 연장",
      days: 334,
      factor: (334 / 365) * 0.05,
      expr: "연세액 × 334/365 × 5%",
      note: "2~12월분에 대한 이자 성격의 공제라 1년 치 중 가장 커요. 납부기한 다음 날(2/1)부터 12/31까지 334일 기준."
    },
    {
      id: "mar",
      name: "3월 연납",
      short: "3월 연납",
      start: "2027-03-16",
      end: "2027-03-31",
      period: "3/16(화) ~ 3/31(수)",
      deadlineText: "2027-03-31(수)",
      days: 275,
      factor: (275 / 365) * 0.05,
      expr: "연세액 × 275/365 × 5%",
      note: "4~12월분(275일)에 대해 공제해요."
    },
    {
      id: "jun",
      name: "6월 연납",
      short: "6월 연납",
      start: "2027-06-16",
      end: "2027-06-30",
      period: "6/16(수) ~ 6/30(수)",
      deadlineText: "2027-06-30(수)",
      days: 184,
      factor: 0.5 * 0.05,
      expr: "제2기분 세액 × 5%",
      note: "제1기분 납기 중에 제2기분(7~12월분)만 미리 내요. 제2기분 세액의 5% 공제."
    },
    {
      id: "sep",
      name: "9월 연납",
      short: "9월 연납",
      start: "2027-09-16",
      end: "2027-09-30",
      period: "9/16(목) ~ 9/30(목)",
      deadlineText: "2027-09-30(목)",
      days: 92,
      factor: 0.5 * (92 / 184) * 0.05,
      expr: "제2기분 세액 × 92/184 × 5%",
      note: "제2기분 중 10~12월분(92/184)만 미리 내요."
    }
  ];

  var STAGE_MAP = {};
  STAGES.forEach(function (s) { STAGE_MAP[s.id] = s; });

  var VEHICLE_TYPES = [
    { id: "ice", label: "내연기관 승용차" },
    { id: "ev", label: "전기차·수소차" }
  ];

  /* ====================== 숫자·문자 유틸 ====================== */
  function floor10(x) {
    // 세목별 10원 미만 절사(지방세기본법 제59조 → 국고금 관리법 제47조 준용)
    return Math.floor((x + 1e-6) / 10) * 10;
  }

  function roundWon(x) {
    return Math.round(x + 1e-6);
  }

  function formatKRW(n) {
    var v = Math.round(Number(n) || 0);
    var sign = v < 0 ? "-" : "";
    v = Math.abs(v);
    return sign + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "원";
  }

  function formatNumber(n) {
    var v = Math.round(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function formatPct(x, digits) {
    var d = digits === undefined ? 2 : digits;
    return (Math.round(x * 100 * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + "%";
  }

  function parseIntStrict(value) {
    if (value === null || value === undefined) return NaN;
    if (typeof value === "number") return Number.isFinite(value) && Math.floor(value) === value ? value : NaN;
    var s = String(value).replace(/[\s,]/g, "").replace(/cc$/i, "");
    if (!/^\d+$/.test(s)) return NaN;
    return parseInt(s, 10);
  }

  function parseCc(value) {
    var n = parseIntStrict(value);
    if (!Number.isFinite(n) || n < CC_MIN || n > CC_MAX) return NaN;
    return n;
  }

  function parseRegYear(value) {
    var n = parseIntStrict(value);
    if (!Number.isFinite(n) || n < REG_YEAR_MIN || n > REG_YEAR_MAX) return NaN;
    return n;
  }

  /* ====================== 자동차세 본세 계산 ====================== */
  function rateForCc(cc) {
    for (var i = 0; i < RATES.length; i++) {
      if (cc <= RATES[i].maxCc) return RATES[i].rate;
    }
    return 200;
  }

  function rateLabelForCc(cc) {
    var r = rateForCc(cc);
    for (var i = 0; i < RATES.length; i++) {
      if (RATES[i].rate === r) return RATES[i].label + " · " + r + "원/cc";
    }
    return "";
  }

  function carAge(regYear) {
    // 과세연도 2027년 기준 차령: 등록 연도가 2027년이면 1년차.
    // (하반기 등록 차량의 기분별 차령 차이는 계산을 단순화해 과세연도 기준으로 본다.)
    return YEAR - regYear + 1;
  }

  function reductionRate(age) {
    if (age < 3) return 0;
    var n = Math.min(age, 12); // 12년 초과는 12년(50%)으로 본다
    // 부동소수점 오차 정리(예: 0.15000000000000002 → 0.15)
    return Math.min(Math.round(0.05 * (n - 2) * 1000) / 1000, 0.5);
  }

  function validateVehicleInput(input) {
    var errors = {};
    var it = input || {};
    var type = it.type === "ev" ? "ev" : "ice";
    var v = { type: type, cc: null, regYear: null, age: null, rate: null, rateLabel: "", base: 0, reductionRate: 0, effective: 0, isReduced: false };

    if (type === "ev") {
      // 전기차·수소차: 차령과 무관하게 정액(차령 경감 없음)
      v.regYear = parseIntStrict(it.regYear);
      if (!Number.isFinite(v.regYear) || v.regYear < REG_YEAR_MIN || v.regYear > REG_YEAR_MAX) v.regYear = null;
      v.age = v.regYear ? carAge(v.regYear) : null;
      v.rate = 0;
      v.rateLabel = "정액 · 100,000원";
      v.base = EV_BASE;
      v.reductionRate = 0;
      v.effective = EV_BASE;
      v.isReduced = false;
      return { ok: true, errors: errors, vehicle: v };
    }

    var cc = parseCc(it.cc);
    var regYear = parseRegYear(it.regYear);
    if (!cc) errors.cc = "배기량은 " + CC_MIN + "~" + formatNumber(CC_MAX) + "cc 사이 숫자로 넣어 주세요.";
    if (!regYear) errors.regYear = "최초 등록 연도는 " + REG_YEAR_MIN + "년~" + REG_YEAR_MAX + "년 사이에서 골라 주세요.";
    if (Object.keys(errors).length) return { ok: false, errors: errors, vehicle: v };

    v.cc = cc;
    v.regYear = regYear;
    v.age = carAge(regYear);
    v.rate = rateForCc(cc);
    v.rateLabel = rateLabelForCc(cc);
    v.base = cc * v.rate;
    v.reductionRate = reductionRate(v.age);
    v.effective = roundWon(v.base * (1 - v.reductionRate));
    v.isReduced = v.age >= 3;
    return { ok: true, errors: errors, vehicle: v };
  }

  /* ====================== 2027 연납 시기별 계산 ====================== */
  function stageMeta(id) {
    return STAGE_MAP[id] || null;
  }

  function regularBreakdown(effective) {
    var body = floor10(effective);
    var edu = floor10(body * EDU_RATE);
    return { discount: 0, body: body, edu: edu, total: body + edu };
  }

  /** 시기별 "연간 최종 납부액"(정기분과 비교용). */
  function calcStage(vehicle, stageId) {
    var meta = stageMeta(stageId);
    if (!meta) return null;
    var eff = vehicle.effective;
    var reg = regularBreakdown(eff);
    if (stageId === "regular") {
      return {
        id: "regular", name: meta.name, short: meta.short, recommended: false,
        period: meta.period, start: meta.start, end: meta.end, deadlineText: meta.deadlineText,
        deadlineNote: "", expr: meta.expr, note: meta.note, days: 0,
        ratePct: 0, rateText: "없음",
        discount: 0, body: reg.body, edu: reg.edu, total: reg.total, saving: 0
      };
    }
    var discount = floor10(eff * meta.factor);
    var body = floor10(eff - discount);
    var edu = floor10(body * EDU_RATE);
    var total = body + edu;
    return {
      id: meta.id, name: meta.name, short: meta.short, recommended: !!meta.recommended,
      period: meta.period, start: meta.start, end: meta.end, deadlineText: meta.deadlineText,
      deadlineNote: meta.deadlineNote || "", expr: meta.expr, note: meta.note, days: meta.days,
      ratePct: meta.factor * 100, rateText: formatPct(meta.factor),
      discount: discount, body: body, edu: edu, total: total, saving: reg.total - total
    };
  }

  /**
   * 그 시기에 "실제로 연납으로 내는 금액".
   *  1월·3월 연납 = 연세액 전체(공제 후)
   *  6월 연납 = 제2기분(7~12월분)만
   *  9월 연납 = 제2기분 중 10~12월분만
   */
  function stagePayment(vehicle, stageId) {
    var meta = stageMeta(stageId);
    if (!meta || stageId === "regular") return null;
    var eff = vehicle.effective;
    if (stageId === "jan" || stageId === "mar") {
      var s = calcStage(vehicle, stageId);
      return { id: stageId, discount: s.discount, body: s.body, edu: s.edu, total: s.total, partial: false };
    }
    if (stageId === "jun") {
      var base2 = eff / 2;
      var d2 = floor10(base2 * INTEREST_RATE);
      var b2 = floor10(base2 - d2);
      var e2 = floor10(b2 * EDU_RATE);
      return { id: stageId, discount: d2, body: b2, edu: e2, total: b2 + e2, partial: true, base: base2 };
    }
    // sep: 제2기분 세액 × 92/184 × 5%
    var qBase = eff / 2 * 0.5;
    var ds = floor10((eff / 2) * (92 / 184) * INTEREST_RATE);
    var bs = floor10(qBase - ds);
    var es = floor10(bs * EDU_RATE);
    return { id: stageId, discount: ds, body: bs, edu: es, total: bs + es, partial: true, base: qBase };
  }

  function calcAll(input) {
    var res = validateVehicleInput(input);
    if (!res.ok) return { ok: false, errors: res.errors, vehicle: res.vehicle };
    var v = res.vehicle;
    var stages = STAGES.map(function (m) { return calcStage(v, m.id); });
    var map = {};
    stages.forEach(function (s) { map[s.id] = s; });
    var payments = {};
    ["jan", "mar", "jun", "sep"].forEach(function (id) { payments[id] = stagePayment(v, id); });
    return {
      ok: true, errors: {}, vehicle: v, stages: stages, map: map, payments: payments,
      regular: map.regular, best: map.jan, maxSaving: map.jan.saving
    };
  }

  /* ====================== 날짜 유틸 ====================== */
  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }

  function daysInMonth(y, m) {
    var arr = [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return arr[m - 1];
  }

  function parseISODate(s) {
    if (typeof s !== "string") return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12) return null;
    if (d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  function isValidDate(s) {
    return parseISODate(s) !== null;
  }

  function dayOfYear(s) {
    var p = parseISODate(s);
    if (!p) return null;
    var total = 0;
    for (var m = 1; m < p.m; m++) total += daysInMonth(p.y, m);
    return total + p.d;
  }

  function isDateInYear(s, y) {
    var p = parseISODate(s);
    return !!p && p.y === y;
  }

  /* ====================== 중도 매도·폐차 환급 추정 ====================== */
  /**
   * 연납 후 양도(이전등록)·말소 시 환급 추정액.
   *  - 연납 실납부액(공제 후, 지방교육세 포함) − 양도일 전날까지의 보유기간 부담액(일할계산)
   *  - 지방세법 시행령 제126조: 일반은 연세액 × 일수 ÷ 365, 차령 3년 이상 비영업용 승용차는
   *    해당 기분 세액 × 일수 ÷ 기분 일수(1기분 181일, 2기분 184일), 앞 기분은 전액 부담.
   *  - 6월 연납은 제2기분(7~12월분), 9월 연납은 10~12월분(92일)만 대상으로 정산.
   */
  function refundEstimate(vehicle, stageId, transferDate) {
    var meta = stageMeta(stageId);
    if (!meta || stageId === "regular") {
      return { ok: false, error: "연납 시기(1월·3월·6월·9월)를 골라 주세요." };
    }
    if (!isValidDate(transferDate) || !isDateInYear(transferDate, YEAR)) {
      return { ok: false, error: "양도일·말소일은 2027년 날짜(예: 2027-06-30)로 넣어 주세요." };
    }
    if (transferDate < meta.end) {
      return { ok: false, error: meta.short + " 납부기한(" + meta.deadlineText + ") 이후 날짜를 골라 주세요." };
    }

    var pay = stagePayment(vehicle, stageId);
    var eff = vehicle.effective;
    var half = eff / 2;
    var reduced = vehicle.type === "ice" && vehicle.age >= 3;
    var d = dayOfYear(transferDate); // 1..365
    var ownedDays = d - 1; // 1/1 ~ 양도일 전날 (양도인 부담)
    var remainingDays = DAYS_IN_YEAR - ownedDays;
    var owedBody = 0;
    var scope = "year"; // year | h2 | q4
    var cur = 0;

    if (stageId === "jan" || stageId === "mar") {
      scope = "year";
      if (d <= 181) {
        // 양도일이 제1기분(1~6월) 안
        cur = reduced ? half * ownedDays / 181 : eff * ownedDays / DAYS_IN_YEAR;
        owedBody = floor10(cur);
      } else {
        // 제1기분은 전액, 제2기분은 보유일수만큼
        var h2Days = d - 182; // 7/1부터 양도일 전날까지
        cur = reduced ? half * h2Days / 184 : eff * h2Days / DAYS_IN_YEAR;
        owedBody = floor10(half) + (cur > 0 ? floor10(cur) : 0);
      }
    } else if (stageId === "jun") {
      // 6월 연납: 제2기분(7/1~12/31)만 정산
      scope = "h2";
      if (d >= 182) {
        var h2Owned = d - 182;
        cur = reduced ? half * h2Owned / 184 : eff * h2Owned / DAYS_IN_YEAR;
        owedBody = cur > 0 ? floor10(cur) : 0;
      } else {
        owedBody = 0;
      }
    } else {
      // 9월 연납: 10/1~12/31(92일, 2기분의 절반)만 정산
      scope = "q4";
      if (d >= 274) {
        var qOwned = d - 274; // 10/1부터 양도일 전날까지
        var qBase = half * 0.5;
        cur = qBase * qOwned / 92;
        owedBody = cur > 0 ? floor10(cur) : 0;
      } else {
        owedBody = 0;
      }
    }

    var owedEdu = owedBody > 0 ? floor10(owedBody * EDU_RATE) : 0;
    var owedTotal = owedBody + owedEdu;
    var refund = pay.total - owedTotal;
    var cappedZero = refund <= 0;
    if (refund < 0) refund = 0;

    return {
      ok: true, error: "",
      stageId: stageId, stageName: meta.short, transferDate: transferDate,
      scope: scope,
      doy: d, ownedDays: ownedDays, remainingDays: remainingDays,
      paid: { body: pay.body, edu: pay.edu, total: pay.total, discount: pay.discount, partial: pay.partial },
      owed: { body: owedBody, edu: owedEdu, total: owedTotal },
      refund: refund,
      zeroNote: cappedZero
        ? "남은 기간이 짧아 연납 공제 혜택을 넘지 않아 환급 추정액이 0원이에요. 실제 환급액은 관할 지자체가 정산해요."
        : ""
    };
  }

  /* ====================== 결과 요약 문구 ====================== */
  function shareText(result) {
    if (!result || !result.ok) return "";
    var v = result.vehicle;
    var jan = result.map.jan;
    var reg = result.map.regular;
    var lines = [];
    lines.push("🚗 2027 자동차세 연납 계산 결과");
    if (v.type === "ev") {
      lines.push("· 차량: 전기차·수소차 (비영업용 정액 100,000원 · 차령 경감 없음)");
    } else {
      lines.push("· 차량: 비영업용 승용차 " + formatNumber(v.cc) + "cc · 최초 등록 " + v.regYear + "년(" + v.age + "년차) · 차령 경감 " + Math.round(v.reductionRate * 100) + "%");
    }
    lines.push("· 정기분(6·12월): 본세 " + formatKRW(reg.body) + " + 지방교육세 " + formatKRW(reg.edu) + " = " + formatKRW(reg.total));
    lines.push("· 1월 연납(" + STAGE_MAP.jan.period + "): 본세 " + formatKRW(jan.body) + " + 지방교육세 " + formatKRW(jan.edu) + " = " + formatKRW(jan.total));
    lines.push("· 절약 " + formatKRW(jan.saving) + " (실효 공제율 " + jan.rateText + ")");
    lines.push("· 3월 연납 " + formatKRW(result.map.mar.total) + "(절약 " + formatKRW(result.map.mar.saving) + ") · 6월 " + formatKRW(result.map.jun.total) + "(" + formatKRW(result.map.jun.saving) + ") · 9월 " + formatKRW(result.map.sep.total) + "(" + formatKRW(result.map.sep.saving) + ")");
    lines.push("· 1월 연납 마감: " + STAGE_MAP.jan.deadlineText + " (1/31 일요일 → 2/1 월요일 연장)");
    lines.push("· 신청: 위택스 wetax.go.kr (서울특별시 등록 차량은 서울시 이택스 etax.seoul.go.kr)");
    lines.push("· 실제 납부액은 위택스·이택스 신고 금액 기준 (2026-12-24 법령 확인 기준)");
    lines.push("https://alzzatools.com/daily-pick-tools/car-tax-2027/");
    return lines.join("\n");
  }

  /* ====================== 공개 API ====================== */
  var api = {
    YEAR: YEAR,
    DAYS_IN_YEAR: DAYS_IN_YEAR,
    EV_BASE: EV_BASE,
    EDU_RATE: EDU_RATE,
    INTEREST_RATE: INTEREST_RATE,
    CC_MIN: CC_MIN,
    CC_MAX: CC_MAX,
    REG_YEAR_MIN: REG_YEAR_MIN,
    REG_YEAR_MAX: REG_YEAR_MAX,
    RATES: RATES,
    PRESETS: PRESETS,
    STAGES: STAGES,
    VEHICLE_TYPES: VEHICLE_TYPES,
    floor10: floor10,
    formatKRW: formatKRW,
    formatNumber: formatNumber,
    formatPct: formatPct,
    parseCc: parseCc,
    parseRegYear: parseRegYear,
    rateForCc: rateForCc,
    rateLabelForCc: rateLabelForCc,
    carAge: carAge,
    reductionRate: reductionRate,
    validateVehicleInput: validateVehicleInput,
    stageMeta: stageMeta,
    calcStage: calcStage,
    stagePayment: stagePayment,
    calcAll: calcAll,
    isValidDate: isValidDate,
    isDateInYear: isDateInYear,
    dayOfYear: dayOfYear,
    refundEstimate: refundEstimate,
    shareText: shareText
  };

  if (typeof module === "object" && module && module.exports) module.exports = api;
  root.CarTax2027Core = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
