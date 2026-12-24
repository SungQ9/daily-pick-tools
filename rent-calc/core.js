/*!
 * 전월세 비교·갱신·전환 계산기 — 계산 핵심(core)
 * 외부 의존성 0. 브라우저·Node·QuickJS 어디서나 동작하도록 순수 JS(ES5 문법)로 작성.
 *
 * 기준 (2026-12-24 확인):
 *  - 한국은행 기준금리 3.25% (2026-11-26 시행) + 시행령 가산 2.0%p → 법정 월차임 전환율 상한 연 5.25%
 *    (주택임대차보호법 제7조의2 · 시행령 제9조: 연 10%와 기준금리+2%p 중 낮은 비율)
 *  - 계약갱신 증액 상한 5% (주택임대차보호법 제7조 제2항, 20분의 1)
 *  - HUG/HF 전세보증 심사용 전월세전환율 6.5% (2026-07-01 신청분부터, 법정 상한과 다른 기준)
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.RentCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SITE_URL = "https://alzzatools.com/daily-pick-tools/rent-calc/";
  var AS_OF = "2026-12-24";
  var BASE_RATE = 3.25;
  var BASE_RATE_SINCE = "2026-11-26";
  var ADD_RATE = 2.0;
  var CAP_FIXED = 10.0;
  var RENEWAL_CAP = 5.0;
  var INTEREST_TAX = 15.4;
  var HUG_RATE = 6.5;
  var HUG_RATE_SINCE = "2026-07-01";
  var MAX_AMOUNT = 99999999999;
  var MAX_BASE_RATE = 10;
  var MAX_LOAN_RATE = 30;
  var MAX_DEPOSIT_RATE = 20;
  var PERIODS = [1, 2, 4];
  var CONVERT_MODES = ["toMonthly", "toDeposit", "check"];

  /* ---------- 숫자·문자 도우미 ---------- */

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(String(value == null ? "" : value).replace(/[^0-9.\-]/g, ""));
    if (!isFinite(n)) return fallback == null ? 0 : fallback;
    return n;
  }

  function clampNum(value, min, max, fallback) {
    var n = toNumber(value, fallback == null ? min : fallback);
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function clampAmount(value) {
    return clampNum(value, 0, MAX_AMOUNT, 0);
  }

  function roundWon(value) {
    var n = Number(value);
    if (!isFinite(n)) return 0;
    return Math.round(n + (n >= 0 ? 1e-9 : -1e-9));
  }

  function round2(value) {
    var n = Number(value);
    if (!isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  }

  function round4(value) {
    var n = Number(value);
    if (!isFinite(n)) return 0;
    return Math.round(n * 10000) / 10000;
  }

  function formatNumber(value) {
    var n = roundWon(value);
    var sign = n < 0 ? "-" : "";
    var s = String(Math.abs(n));
    return sign + s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function formatWon(value) {
    return formatNumber(value) + "원";
  }

  function formatPct(value, digits) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    var d = digits == null ? 2 : digits;
    var factor = Math.pow(10, d);
    var r = Math.round(n * factor) / factor;
    if (r === 0) r = 0;
    return r.toFixed(d) + "%";
  }

  /* ---------- 기준금리·법정 전환율 상한 ---------- */

  function normalizeBaseRate(value) {
    return round4(clampNum(value, 0, MAX_BASE_RATE, BASE_RATE));
  }

  /** 법정 월차임 전환율 상한(%) = min(연 10%, 한국은행 기준금리 + 연 2%p) */
  function getCapRate(baseRate) {
    var b = normalizeBaseRate(baseRate);
    var cap = Math.min(CAP_FIXED, b + ADD_RATE);
    return round4(Math.max(0, cap));
  }

  /** 상한이 연 10% 고정 상한에 걸렸는지 (기준금리 + 2%p > 10%) */
  function isCapFixed(baseRate) {
    return normalizeBaseRate(baseRate) + ADD_RATE > CAP_FIXED + 1e-9;
  }

  /* ---------- 기본 입력값 ---------- */

  function createDefaultCompare() {
    return {
      jeonseDeposit: 300000000,
      loanRatio: 80,
      loanRate: 4.5,
      depositRate: 3.3,
      taxAfter: true,
      monthlyDeposit: 50000000,
      monthlyRent: 800000,
      maintDiff: 0,
      years: 2
    };
  }

  function createDefaultConvert(baseRate) {
    return {
      mode: "toMonthly",
      baseRate: baseRate == null ? BASE_RATE : normalizeBaseRate(baseRate),
      totalDeposit: 300000000,
      keepDeposit: 100000000,
      currentDeposit: 0,
      currentRent: 200000,
      targetRent: 0,
      convertedDeposit: 30000000,
      contractRent: 150000
    };
  }

  function createDefaultRenewal(baseRate) {
    return {
      baseRate: baseRate == null ? BASE_RATE : normalizeBaseRate(baseRate),
      oldDeposit: 300000000,
      oldRent: 0,
      newDeposit: 315000000,
      newRent: 0
    };
  }

  /* ---------- 1. 전세 vs 월세 실질 비용 비교 ---------- */

  function normalizeCompare(params) {
    var p = params || {};
    var d = createDefaultCompare();
    var years = toNumber(p.years, d.years);
    if (PERIODS.indexOf(years) < 0) years = d.years;
    return {
      jeonseDeposit: clampAmount(p.jeonseDeposit == null ? d.jeonseDeposit : p.jeonseDeposit),
      loanRatio: round4(clampNum(p.loanRatio == null ? d.loanRatio : p.loanRatio, 0, 100, d.loanRatio)),
      loanRate: round4(clampNum(p.loanRate == null ? d.loanRate : p.loanRate, 0, MAX_LOAN_RATE, d.loanRate)),
      depositRate: round4(clampNum(p.depositRate == null ? d.depositRate : p.depositRate, 0, MAX_DEPOSIT_RATE, d.depositRate)),
      taxAfter: p.taxAfter == null ? d.taxAfter : !!p.taxAfter,
      monthlyDeposit: clampAmount(p.monthlyDeposit == null ? d.monthlyDeposit : p.monthlyDeposit),
      monthlyRent: clampAmount(p.monthlyRent == null ? d.monthlyRent : p.monthlyRent),
      maintDiff: clampAmount(p.maintDiff == null ? d.maintDiff : p.maintDiff),
      years: years
    };
  }

  /**
   * 전세 월 실질 주거비 = 전세대출 이자 + 자기자본 기회비용
   * 월세 월 실질 주거비 = 월세 + 월세 보증금 기회비용 + 관리비 차이(월세 − 전세)
   * diffMonthly = 전세 − 월세  (음수: 전세 유리, 양수: 월세 유리)
   * 손익분기 월세 = 전세 월 실질 주거비 − 월세 보증금 기회비용 − 관리비 차이
   */
  function compareJeonseMonthly(params) {
    var p = normalizeCompare(params);
    var loan = p.jeonseDeposit * p.loanRatio / 100;
    var own = p.jeonseDeposit - loan;
    var effRate = p.taxAfter ? p.depositRate * (1 - INTEREST_TAX / 100) : p.depositRate;

    var loanInterest = loan * (p.loanRate / 100) / 12;
    var ownCost = own * (effRate / 100) / 12;
    var jeonseMonthly = loanInterest + ownCost;

    var wolseDepositCost = p.monthlyDeposit * (effRate / 100) / 12;
    var wolseMonthly = p.monthlyRent + wolseDepositCost + p.maintDiff;

    var diffMonthly = jeonseMonthly - wolseMonthly;
    var winner = Math.abs(diffMonthly) < 0.5 ? "tie" : (diffMonthly < 0 ? "jeonse" : "wolse");
    var breakevenRent = jeonseMonthly - wolseDepositCost - p.maintDiff;

    var months = p.years * 12;
    var jeonseCash = loanInterest * months;               /* 실제 현금 유출: 전세대출 이자만 */
    var wolseCash = (p.monthlyRent + p.maintDiff) * months; /* 실제 현금 유출: 월세 + 관리비 차이 */
    var jeonseReal = jeonseMonthly * months;              /* 기회비용 포함 실질 비용 */
    var wolseReal = wolseMonthly * months;

    return {
      inputs: p,
      loan: roundWon(loan),
      ownCapital: roundWon(own),
      effectiveDepositRate: round4(effRate),
      loanInterest: roundWon(loanInterest),
      ownCost: roundWon(ownCost),
      jeonseMonthly: roundWon(jeonseMonthly),
      wolseDepositCost: roundWon(wolseDepositCost),
      wolseRent: roundWon(p.monthlyRent),
      wolseMaint: roundWon(p.maintDiff),
      wolseMonthly: roundWon(wolseMonthly),
      diffMonthly: roundWon(diffMonthly),
      diffMonthlyExact: diffMonthly,
      winner: winner,
      breakevenRent: roundWon(breakevenRent),
      breakevenRentExact: breakevenRent,
      months: months,
      years: p.years,
      jeonseCash: roundWon(jeonseCash),
      wolseCash: roundWon(wolseCash),
      cashDiff: roundWon(jeonseCash - wolseCash),
      jeonseReal: roundWon(jeonseReal),
      wolseReal: roundWon(wolseReal),
      realDiff: roundWon(jeonseReal - wolseReal)
    };
  }

  function winnerLabel(winner) {
    if (winner === "jeonse") return "전세 유리";
    if (winner === "wolse") return "월세 유리";
    return "비슷함";
  }

  function buildCompareText(r) {
    var p = r.inputs;
    var lines = [];
    lines.push("전세 vs 월세 실질 비용 비교 (" + p.years + "년 거주)");
    lines.push("");
    if (r.winner === "tie") {
      lines.push("■ 결과: 전세·월세 월 비용이 비슷해요 (월 차이 " + formatWon(Math.abs(r.diffMonthly)) + ")");
    } else if (r.winner === "jeonse") {
      lines.push("■ 결과: 전세가 유리 — 월 " + formatWon(Math.abs(r.diffMonthly)) + " 차이");
    } else {
      lines.push("■ 결과: 월세가 유리 — 월 " + formatWon(Math.abs(r.diffMonthly)) + " 차이");
    }
    lines.push("· 전세 월 실질 주거비 " + formatWon(r.jeonseMonthly));
    lines.push("· 월세 월 실질 주거비 " + formatWon(r.wolseMonthly));
    lines.push("");
    lines.push("■ 손익분기 월세");
    if (r.breakevenRent < 0) {
      lines.push("· 월세가 0원이어도 전세가 유리해요 (손익분기 월세 " + formatWon(r.breakevenRent) + ")");
    } else {
      lines.push("· " + formatWon(r.breakevenRent) + " — 이하면 월세 유리, 넘으면 전세 유리 (현재 월세 " + formatWon(r.wolseRent) + ")");
    }
    lines.push("");
    lines.push("■ " + p.years + "년 총 현금 유출 (보증금 제외)");
    lines.push("· 전세 " + formatWon(r.jeonseCash) + " (전세대출 이자)");
    lines.push("· 월세 " + formatWon(r.wolseCash) + " (월세 + 관리비 차이)");
    if (r.cashDiff > 0) lines.push("· 차이 " + formatWon(r.cashDiff) + " — 월세가 적어요");
    else if (r.cashDiff < 0) lines.push("· 차이 " + formatWon(-r.cashDiff) + " — 전세가 적어요");
    else lines.push("· 차이 0원 — 같아요");
    lines.push("· " + p.years + "년 총 실질 비용(기회비용 포함): 전세 " + formatWon(r.jeonseReal) + " / 월세 " + formatWon(r.wolseReal));
    lines.push("");
    lines.push("■ 조건");
    lines.push("· 전세 보증금 " + formatWon(p.jeonseDeposit) + " · 전세대출 " + p.loanRatio + "% (" + formatWon(r.loan) + ", 연 " + p.loanRate + "%) · 자기자본 " + formatWon(r.ownCapital));
    lines.push("· 자기자본 기회비용 연 " + formatPct(r.effectiveDepositRate) + " (예·적금 연 " + p.depositRate + "%" + (p.taxAfter ? " 세후 15.4% 공제" : " 세전 그대로") + ")");
    lines.push("· 월세 보증금 " + formatWon(p.monthlyDeposit) + " · 월세 " + formatWon(p.monthlyRent) + " · 관리비 차이 " + formatWon(p.maintDiff));
    lines.push("· 거주 기간 " + p.years + "년");
    lines.push("");
    lines.push("※ 보증금은 돌려받는 돈이라 총 현금 유출에서 뺐어요. 모든 금액은 원 단위 반올림.");
    lines.push(AS_OF + " 확인 기준 · " + SITE_URL);
    return lines.join("\n");
  }

  /* ---------- 2. 법정 전월세 전환율 계산 (보증금 ↔ 월세) ---------- */

  /** 전세 보증금 중 일부(남길 보증금)를 남기고 나머지를 월세로 전환할 때 법정 상한 월세 */
  function convertDepositToMonthly(params) {
    var p = params || {};
    var baseRate = normalizeBaseRate(p.baseRate);
    var capRate = getCapRate(baseRate);
    var totalDeposit = clampAmount(p.totalDeposit);
    var keepDeposit = clampAmount(p.keepDeposit);
    var convertedDeposit = Math.max(0, totalDeposit - keepDeposit);
    var monthlyCapRaw = convertedDeposit * (capRate / 100) / 12;
    var annualCap = convertedDeposit * (capRate / 100);
    return {
      mode: "toMonthly",
      baseRate: baseRate,
      capRate: capRate,
      totalDeposit: totalDeposit,
      keepDeposit: keepDeposit,
      convertedDeposit: roundWon(convertedDeposit),
      monthlyCap: roundWon(monthlyCapRaw),
      monthlyCapRaw: monthlyCapRaw,
      annualCap: roundWon(annualCap),
      monthlyAt90: roundWon(monthlyCapRaw * 0.9),
      monthlyAt80: roundWon(monthlyCapRaw * 0.8),
      valid: convertedDeposit > 0
    };
  }

  /** 월세를 줄이는 대신 보증금을 얼마나 올려야 하는지 (같은 법정 상한 전환율 적용 환산) */
  function convertMonthlyToDeposit(params) {
    var p = params || {};
    var baseRate = normalizeBaseRate(p.baseRate);
    var capRate = getCapRate(baseRate);
    var currentDeposit = clampAmount(p.currentDeposit);
    var currentRent = clampAmount(p.currentRent);
    var targetRent = clampAmount(p.targetRent);
    var reducedRent = Math.max(0, currentRent - targetRent);
    var valid = reducedRent > 0 && capRate > 0;
    var increaseRaw = valid ? reducedRent * 12 / (capRate / 100) : 0;
    return {
      mode: "toDeposit",
      baseRate: baseRate,
      capRate: capRate,
      currentDeposit: currentDeposit,
      currentRent: currentRent,
      targetRent: targetRent,
      reducedRent: roundWon(reducedRent),
      valid: valid,
      increaseDeposit: roundWon(increaseRaw),
      newDeposit: roundWon(currentDeposit + increaseRaw),
      annualRentReduced: roundWon(reducedRent * 12)
    };
  }

  /** 현재 계약의 전환율(%)이 법정 상한을 넘는지 판정 */
  function checkConversionRate(params) {
    var p = params || {};
    var baseRate = normalizeBaseRate(p.baseRate);
    var capRate = getCapRate(baseRate);
    var convertedDeposit = clampAmount(p.convertedDeposit);
    var monthlyRent = clampAmount(p.monthlyRent);
    var monthlyCapRaw = convertedDeposit > 0 ? convertedDeposit * (capRate / 100) / 12 : 0;
    var rateRaw = convertedDeposit > 0 ? monthlyRent * 12 / convertedDeposit * 100 : 0;
    var diffRaw = monthlyRent - monthlyCapRaw;
    var status;
    if (convertedDeposit <= 0) status = "invalid";
    else if (diffRaw > 0.5) status = "over";
    else status = "within";
    var overMonthly = status === "over" ? roundWon(diffRaw) : 0;
    var headroomMonthly = status === "within" ? roundWon(Math.max(0, -diffRaw)) : 0;
    return {
      mode: "check",
      baseRate: baseRate,
      capRate: capRate,
      convertedDeposit: convertedDeposit,
      monthlyRent: monthlyRent,
      rate: round4(rateRaw),
      rateRaw: rateRaw,
      monthlyCap: roundWon(monthlyCapRaw),
      status: status,
      valid: status !== "invalid",
      overMonthly: overMonthly,
      overYearly: overMonthly * 12,
      headroomMonthly: headroomMonthly,
      headroomYearly: headroomMonthly * 12,
      rateGapPct: round2(rateRaw - capRate),
      capRatioPct: capRate > 0 ? round2(monthlyCapRaw > 0 ? (monthlyRent / monthlyCapRaw) * 100 : 0) : 0
    };
  }

  function buildConversionText(r) {
    var L = [];
    if (r.mode === "toMonthly") {
      L.push("법정 전세→월세 전환 상한 (" + AS_OF + " 기준)");
      L.push("");
      if (!r.valid) {
        L.push("· 전세 보증금 " + formatWon(r.totalDeposit) + " · 남길 보증금 " + formatWon(r.keepDeposit));
        L.push("· 월세로 전환되는 보증금이 없어요. 남길 보증금을 전세 보증금보다 작게 입력하세요.");
      } else {
        L.push("· 전세 보증금 " + formatWon(r.totalDeposit) + " → 남길 보증금 " + formatWon(r.keepDeposit));
        L.push("· 월세로 전환되는 보증금 " + formatWon(r.convertedDeposit));
        L.push("· 법정 전환율 상한 연 " + formatPct(r.capRate) + " (기준금리 " + r.baseRate + "% + 2.0%p)");
        L.push("· 법정 상한 월세 " + formatWon(r.monthlyCap) + " (연 " + formatWon(r.annualCap) + ")");
        L.push("· 참고: 상한의 90% " + formatWon(r.monthlyAt90) + " · 80% " + formatWon(r.monthlyAt80));
      }
      L.push("");
      L.push("※ 월세는 이 상한을 넘을 수 없어요. 합의로 더 낮게 정할 수 있고, 상한 초과 약정은 임차인에게 불리한 부분이 효력이 없어요(제10조).");
    } else if (r.mode === "toDeposit") {
      L.push("법정 전환율로 월세→보증금 환산 (" + AS_OF + " 기준)");
      L.push("");
      if (!r.valid) {
        L.push("· 현재 보증금 " + formatWon(r.currentDeposit) + " · 현재 월세 " + formatWon(r.currentRent) + " → 목표 월세 " + formatWon(r.targetRent));
        L.push("· 줄어드는 월세가 없어요. 목표 월세를 현재 월세보다 낮게 입력하세요.");
      } else {
        L.push("· 현재 보증금 " + formatWon(r.currentDeposit) + " · 현재 월세 " + formatWon(r.currentRent) + " → 목표 월세 " + formatWon(r.targetRent));
        L.push("· 줄어드는 월세 " + formatWon(r.reducedRent) + " (연 " + formatWon(r.annualRentReduced) + ")");
        L.push("· 적용 전환율 상한 연 " + formatPct(r.capRate) + " (기준금리 " + r.baseRate + "% + 2.0%p)");
        L.push("· 필요한 보증금 증액 " + formatWon(r.increaseDeposit) + " → 변경 후 보증금 " + formatWon(r.newDeposit));
      }
      L.push("");
      L.push("※ 월세→보증금 환산은 제7조의2의 법정 상한 비율을 적용한 참고값이며, 실제 조건은 임대인과 합의로 정해요.");
    } else {
      L.push("현재 계약 전월세 전환율 판정 (" + AS_OF + " 기준)");
      L.push("");
      if (!r.valid) {
        L.push("· 월세로 전환된 보증금을 입력하세요.");
      } else {
        L.push("· 월세로 전환된 보증금 " + formatWon(r.convertedDeposit) + " · 월세 " + formatWon(r.monthlyRent));
        L.push("· 적용 전환율 " + formatPct(r.rate) + " / 법정 상한 연 " + formatPct(r.capRate) + " (기준금리 " + r.baseRate + "% + 2.0%p)");
        if (r.status === "over") {
          L.push("· 판정: 법정 상한 초과 (" + formatPct(r.rateGapPct) + "p 초과)");
          L.push("· 월 상한 월세 " + formatWon(r.monthlyCap) + " → 월 " + formatWon(r.overMonthly) + " 초과, 1년 " + formatWon(r.overYearly) + " 초과");
        } else {
          L.push("· 판정: 법정 상한 이내");
          L.push("· 월 상한 월세 " + formatWon(r.monthlyCap) + " → 월 " + formatWon(r.headroomMonthly) + " 여유");
        }
      }
      L.push("");
      L.push("※ 제10조의2에 따라 초과 지급한 차임의 반환을 청구할 수 있고, 제10조에 따라 임차인에게 불리한 약정은 효력이 없어요. 분쟁은 주택임대차분쟁조정위원회(1644-5599) 조정을 신청할 수 있어요.");
    }
    L.push(AS_OF + " 확인 기준 · " + SITE_URL);
    return L.join("\n");
  }

  /* ---------- 3. 계약갱신 5% 상한 ---------- */

  function normalizeRenewal(params) {
    var p = params || {};
    var d = createDefaultRenewal(p.baseRate);
    return {
      baseRate: normalizeBaseRate(p.baseRate == null ? d.baseRate : p.baseRate),
      oldDeposit: clampAmount(p.oldDeposit == null ? d.oldDeposit : p.oldDeposit),
      oldRent: clampAmount(p.oldRent == null ? d.oldRent : p.oldRent),
      newDeposit: clampAmount(p.newDeposit == null ? d.newDeposit : p.newDeposit),
      newRent: clampAmount(p.newRent == null ? d.newRent : p.newRent)
    };
  }

  /**
   * 환산보증금 = 보증금 + 월세 × 12 ÷ 전환율
   * 인상률(%) = (변경 후 환산보증금 − 변경 전 환산보증금) ÷ 변경 전 환산보증금 × 100
   * 5% 상한 = 변경 전 환산보증금 × 1.05
   */
  function calcRenewal(params) {
    var p = normalizeRenewal(params);
    var capRate = getCapRate(p.baseRate);
    var r = capRate / 100;
    var oldStandRaw = p.oldDeposit + (r > 0 ? p.oldRent * 12 / r : 0);
    var newStandRaw = p.newDeposit + (r > 0 ? p.newRent * 12 / r : 0);
    var valid = oldStandRaw > 0;
    var maxStandRaw = oldStandRaw * (1 + RENEWAL_CAP / 100);
    var increaseRaw = newStandRaw - oldStandRaw;
    var increaseRateRaw = valid ? increaseRaw / oldStandRaw * 100 : 0;
    var status;
    if (!valid) status = "invalid";
    else if (newStandRaw > maxStandRaw + 0.5) status = "over";
    else status = "within";

    var maxDepositOnlyRaw = maxStandRaw - (r > 0 ? p.oldRent * 12 / r : 0);
    var maxRentOnlyRaw = (maxStandRaw - p.oldDeposit) * r / 12;

    return {
      inputs: p,
      baseRate: p.baseRate,
      capRate: capRate,
      valid: valid,
      oldStand: roundWon(oldStandRaw),
      newStand: roundWon(newStandRaw),
      increaseAmount: roundWon(increaseRaw),
      increaseRate: round2(increaseRateRaw),
      increaseRateExact: round4(increaseRateRaw),
      maxStand: roundWon(maxStandRaw),
      maxIncrease: roundWon(maxStandRaw - oldStandRaw),
      status: status,
      overAmount: status === "over" ? roundWon(newStandRaw - maxStandRaw) : 0,
      headroomAmount: status === "within" ? roundWon(Math.max(0, maxStandRaw - newStandRaw)) : 0,
      maxDepositOnly: roundWon(Math.max(0, maxDepositOnlyRaw)),
      maxDepositIncrease: roundWon(Math.max(0, maxDepositOnlyRaw - p.oldDeposit)),
      maxRentOnly: roundWon(Math.max(0, maxRentOnlyRaw)),
      maxRentIncrease: roundWon(Math.max(0, maxRentOnlyRaw - p.oldRent))
    };
  }

  function buildRenewalText(r) {
    var p = r.inputs;
    var L = [];
    L.push("계약갱신 5% 상한 판정 (" + AS_OF + " 기준 · 환산 전환율 연 " + formatPct(r.capRate) + ")");
    L.push("");
    if (!r.valid) {
      L.push("· 변경 전 보증금과 월세를 입력하세요.");
    } else {
      L.push("· 변경 전: 보증금 " + formatWon(p.oldDeposit) + " · 월세 " + formatWon(p.oldRent) + " → 환산보증금 " + formatWon(r.oldStand));
      L.push("· 변경 후: 보증금 " + formatWon(p.newDeposit) + " · 월세 " + formatWon(p.newRent) + " → 환산보증금 " + formatWon(r.newStand));
      if (r.increaseAmount < 0) {
        L.push("· 인하 " + formatPct(-r.increaseRate) + " (" + formatWon(-r.increaseAmount) + " 감소)");
      } else {
        L.push("· 인상률 " + formatPct(r.increaseRate) + " (" + formatWon(r.increaseAmount) + " 증가)");
      }
      if (r.status === "over") {
        L.push("· 판정: 5% 상한 초과 — " + formatWon(r.overAmount) + " 초과");
        L.push("· 최대 인상 가능 금액 " + formatWon(r.maxIncrease) + " (최대 환산보증금 " + formatWon(r.maxStand) + ")");
      } else {
        L.push("· 판정: 5% 상한 이내 (최대 환산보증금 " + formatWon(r.maxStand) + ", 남은 한도 " + formatWon(r.headroomAmount) + ")");
      }
      L.push("· 보증금만 올릴 때 최대 보증금 " + formatWon(r.maxDepositOnly) + " (인상 " + formatWon(r.maxDepositIncrease) + ")");
      L.push("· 월세만 올릴 때 최대 월세 " + formatWon(r.maxRentOnly) + " (인상 " + formatWon(r.maxRentIncrease) + ")");
    }
    L.push("");
    L.push("※ 5% 상한은 계약갱신요구권 행사·제7조 증액청구 시 적용되며 신규 계약에는 적용되지 않아요. 상가·업무용 오피스텔은 별도 법령이 적용돼요.");
    L.push("※ 5%를 넘는 초과 약정은 효력이 없고(제10조), 초과 지급분은 반환을 청구할 수 있어요(제10조의2). 분쟁은 주택임대차분쟁조정위원회(1644-5599).");
    L.push(AS_OF + " 확인 기준 · " + SITE_URL);
    return L.join("\n");
  }

  return {
    SITE_URL: SITE_URL,
    AS_OF: AS_OF,
    BASE_RATE: BASE_RATE,
    BASE_RATE_SINCE: BASE_RATE_SINCE,
    ADD_RATE: ADD_RATE,
    CAP_FIXED: CAP_FIXED,
    RENEWAL_CAP: RENEWAL_CAP,
    INTEREST_TAX: INTEREST_TAX,
    HUG_RATE: HUG_RATE,
    HUG_RATE_SINCE: HUG_RATE_SINCE,
    MAX_AMOUNT: MAX_AMOUNT,
    MAX_BASE_RATE: MAX_BASE_RATE,
    MAX_LOAN_RATE: MAX_LOAN_RATE,
    MAX_DEPOSIT_RATE: MAX_DEPOSIT_RATE,
    PERIODS: PERIODS,
    CONVERT_MODES: CONVERT_MODES,
    normalizeBaseRate: normalizeBaseRate,
    getCapRate: getCapRate,
    isCapFixed: isCapFixed,
    createDefaultCompare: createDefaultCompare,
    createDefaultConvert: createDefaultConvert,
    createDefaultRenewal: createDefaultRenewal,
    compareJeonseMonthly: compareJeonseMonthly,
    buildCompareText: buildCompareText,
    convertDepositToMonthly: convertDepositToMonthly,
    convertMonthlyToDeposit: convertMonthlyToDeposit,
    checkConversionRate: checkConversionRate,
    buildConversionText: buildConversionText,
    calcRenewal: calcRenewal,
    buildRenewalText: buildRenewalText,
    winnerLabel: winnerLabel,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatPct: formatPct,
    roundWon: roundWon,
    round2: round2,
    round4: round4,
    toNumber: toNumber,
    clampNum: clampNum,
    clampAmount: clampAmount
  };
});
