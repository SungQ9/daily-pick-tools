/* 2027 월세 세액공제 계산기 — 순수 계산 코어 (DOM 의존 없음)
 * 근거: 조세특례제한법 제95조의2(근로소득자)·제122조의3 제3항(성실사업자등)
 *       부칙(법률 제22152호) 제15조·제55조, 시행령 제95조, 시행령 제121조의2 제6항 제11호
 *       지방세특례제한법 제167조의2(10%, 2026.12.31까지 적용)·제137조의2(12%)
 * 기준 확인일: 2027-01-01
 */
(function (global) {
  "use strict";

  var RULES = {
    "2026": {
      key: "2026",
      label: "2026년 귀속",
      when: "2027년 1~2월 연말정산",
      cap: 10000000,
      youth: false,
      salaryMax: 80000000,
      salaryHigh: 55000000,
      totalMax: 70000000,
      totalHigh: 45000000
    },
    "2027": {
      key: "2027",
      label: "2027년 지급분",
      when: "2028년 1~2월 연말정산",
      cap: 14000000,
      youth: true,
      salaryMax: 80000000,
      salaryHigh: 55000000,
      totalMax: 70000000,
      totalHigh: 45000000
    }
  };

  var BASE_RATE = 0.15;
  var HIGH_RATE = 0.17;
  var LOCAL_RATE = 0.10;      // 지방소득세 가산(국세 공제액의 10%) — 2026년 귀속 근거(지특법 제167조의2)
  var CASH_RATE = 0.30;       // 현금영수증·직불카드 사용분 소득공제율 (조특법 제126조의2 제2항 제4호)
  var CASH_MIN_RATIO = 0.25;  // 최저사용금액 = 총급여의 25%
  var BASIC_DEDUCTION = 1500000; // 과세표준 추정용 본인 기본공제

  var DEFAULTS = {
    rentUnit: "man",          // "man" | "won"
    rentMonthly: 1000000,     // 월세(원, 관리비 제외)
    months: 12,               // 지출 개월 수
    incomeType: "salary",     // "salary" | "total"
    income: 60000000,         // 총급여 또는 종합소득금액(원)
    youth: false,             // 청년 특례 체크
    checks: { house: true, owner: true, address: true, contract: true, income: true }
  };

  var LIMITS = {
    rentMonthly: { min: 0, max: 10000000 },   // 월 1,000만원
    months: { min: 1, max: 12 },
    income: { min: 0, max: 200000000 }        // 2억원
  };

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function toFiniteNumber(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }
  function roundWon(n) { return Math.round(n); }

  function normalizeInput(raw) {
    var o = raw && typeof raw === "object" ? raw : {};
    var out = {};
    out.rentUnit = o.rentUnit === "won" ? "won" : "man";
    out.rentMonthly = clamp(Math.round(toFiniteNumber(o.rentMonthly)), LIMITS.rentMonthly.min, LIMITS.rentMonthly.max);
    var rawMonths = (o.months === undefined || o.months === null || o.months === "") ? 12 : toFiniteNumber(o.months);
    out.months = clamp(Math.round(rawMonths), LIMITS.months.min, LIMITS.months.max);
    out.incomeType = o.incomeType === "total" ? "total" : "salary";
    out.income = clamp(Math.round(toFiniteNumber(o.income)), LIMITS.income.min, LIMITS.income.max);
    out.youth = !!o.youth;
    var c = o.checks && typeof o.checks === "object" ? o.checks : {};
    out.checks = {
      house: c.house !== false,
      owner: c.owner !== false,
      address: c.address !== false,
      contract: c.contract !== false,
      income: c.income !== false
    };
    return out;
  }

  /* 근로소득공제 (소득세법 제47조) */
  function wageDeduction(grossSalary) {
    var s = Math.max(0, grossSalary), d;
    if (s <= 5000000) d = s * 0.70;
    else if (s <= 15000000) d = 3500000 + (s - 5000000) * 0.40;
    else if (s <= 45000000) d = 7500000 + (s - 15000000) * 0.15;
    else if (s <= 100000000) d = 12000000 + (s - 45000000) * 0.05;
    else d = 14750000 + (s - 100000000) * 0.02;
    return Math.min(s, Math.round(d));
  }

  /* 소득 기준: 근로소득(총급여) 또는 종합소득금액(성실사업자등) */
  function incomeBase(input) {
    if (input.incomeType === "total") {
      return { mode: "total", income: input.income, grossSalary: null, wageDed: null, totalIncome: input.income };
    }
    var wd = wageDeduction(input.income);
    return { mode: "salary", income: input.income, grossSalary: input.income, wageDed: wd, totalIncome: input.income - wd };
  }

  /* 연도별 월세 세액공제 1인 계산 */
  function calcYear(yearKey, input) {
    var rule = RULES[yearKey];
    if (!rule) throw new Error("unknown year " + yearKey);
    var inp = normalizeInput(input);
    var base = incomeBase(inp);
    var annualRent = inp.rentMonthly * inp.months;

    var eligible = true, reason = "";
    if (base.mode === "salary") {
      if (base.grossSalary > rule.salaryMax) { eligible = false; reason = "총급여 8,000만원 초과"; }
      else if (base.totalIncome > rule.totalMax) { eligible = false; reason = "종합소득금액 7,000만원 초과"; }
    } else {
      if (base.totalIncome > rule.totalMax) { eligible = false; reason = "종합소득금액 7,000만원 초과"; }
    }

    var lowBand;
    if (base.mode === "salary") lowBand = base.grossSalary <= rule.salaryHigh && base.totalIncome <= rule.totalHigh;
    else lowBand = base.totalIncome <= rule.totalHigh;

    var rate = 0, rateLabel = "대상 아님", rateKind = "none";
    if (eligible) {
      if (lowBand) {
        rate = HIGH_RATE; rateKind = "low";
        rateLabel = base.mode === "salary" ? "총급여 5,500만원 이하" : "종합소득금액 4,500만원 이하";
      } else if (rule.youth && inp.youth) {
        rate = HIGH_RATE; rateKind = "youth";
        rateLabel = "청년 우대(2027~2029년 지급분)";
      } else {
        rate = BASE_RATE; rateKind = "base";
        rateLabel = base.mode === "salary" ? "총급여 5,500만원 초과" : "종합소득금액 4,500만원 초과";
      }
    }

    var appliedRent = eligible ? Math.min(annualRent, rule.cap) : 0;
    var overCap = eligible ? Math.max(0, annualRent - rule.cap) : 0;
    var credit = roundWon(appliedRent * rate);       // 소득세 세액공제(본세)
    var localTax = roundWon(credit * LOCAL_RATE);    // 지방소득세 가산(10%)
    var total = credit + localTax;                   // 지방소득세 포함 체감 환급액

    return {
      year: rule.key,
      label: rule.label,
      when: rule.when,
      cap: rule.cap,
      annualRent: annualRent,
      appliedRent: appliedRent,
      overCap: overCap,
      eligible: eligible,
      reason: reason,
      rate: rate,
      ratePct: Math.round(rate * 100),
      rateKind: rateKind,
      rateLabel: rateLabel,
      credit: credit,
      localTax: localTax,
      total: total,
      effectivePct: Math.round(rate * (1 + LOCAL_RATE) * 1000) / 10,
      base: base
    };
  }

  /* 한계세율표 (소득세법 제55조) */
  function marginalRate(taxable) {
    var t = Math.max(0, taxable);
    if (t <= 14000000) return 0.06;
    if (t <= 50000000) return 0.15;
    if (t <= 88000000) return 0.24;
    if (t <= 150000000) return 0.35;
    if (t <= 300000000) return 0.38;
    if (t <= 500000000) return 0.40;
    if (t <= 1000000000) return 0.42;
    return 0.45;
  }

  /* 현금영수증(신용카드등 사용금액) 소득공제 추정 — 세액공제와 중복 불가
   * 가정: ① 월세 외 다른 신용카드 사용액이 이미 총급여의 25%(최저사용금액)를 넘어
   *       ② 남은 소득공제 한도는 한도 전액(총급여 7,000만원 이하 300만원·초과 250만원, 부양가족 없음)
   *       ③ 한계세율은 과세표준 추정액(종합소득금액 − 본인 기본공제 150만원) 기준
   */
  function calcCashReceipt(input) {
    var inp = normalizeInput(input);
    var base = incomeBase(inp);
    var annualRent = inp.rentMonthly * inp.months;
    var incomeForCap = base.mode === "salary" ? base.grossSalary : base.totalIncome;
    var cap = incomeForCap <= 70000000 ? 3000000 : 2500000;
    var taxable = Math.max(0, base.totalIncome - BASIC_DEDUCTION);
    var mr = marginalRate(taxable);
    var effectiveMr = mr * (1 + LOCAL_RATE);
    var raw = annualRent * CASH_RATE;
    var deduction = Math.round(Math.min(raw, cap));
    var capped = raw > cap;
    var saving = Math.round(deduction * effectiveMr);
    return {
      annualRent: annualRent,
      rate: CASH_RATE,
      rawDeduction: Math.round(raw),
      cap: cap,
      deduction: deduction,
      capped: capped,
      taxable: taxable,
      marginalRate: mr,
      effectiveMarginal: effectiveMr,
      saving: saving,
      minUse: Math.round(base.mode === "salary" ? base.grossSalary * CASH_MIN_RATIO : base.totalIncome * CASH_MIN_RATIO)
    };
  }

  /* 전체 계산 */
  function compute(input) {
    var inp = normalizeInput(input);
    var y2026 = calcYear("2026", inp);
    var y2027 = calcYear("2027", inp);
    var diff = y2027.total - y2026.total;
    var diffCredit = y2027.credit - y2026.credit;

    // 차액 구성: 한도 확대 효과 + 공제율 변화 효과 (둘 다 지방소득세 포함)
    var capEffect = 0, rateEffect = 0;
    if (y2027.eligible && y2026.eligible) {
      var mult = 1 + LOCAL_RATE;
      capEffect = Math.round((y2027.appliedRent - y2026.appliedRent) * y2027.rate * mult);
      rateEffect = Math.round(y2026.appliedRent * (y2027.rate - y2026.rate) * mult);
      // 반올림 오차 보정
      if (capEffect + rateEffect !== diff) rateEffect += diff - (capEffect + rateEffect);
    } else if (y2027.eligible && !y2026.eligible) {
      capEffect = diff;
    } else if (!y2027.eligible && y2026.eligible) {
      capEffect = diff;
    }

    var cash = calcCashReceipt(inp);
    var cashBetter = y2027.eligible && y2027.total >= cash.saving; // 세액공제가 유리한지(2027 기준)
    var base = incomeBase(inp);

    // 자격 체크리스트
    var c = inp.checks;
    var checksPassed = c.house && c.owner && c.address && c.contract && c.income;
    var unchecked = [];
    if (!c.house) unchecked.push("무주택 세대주(또는 세대원)");
    if (!c.owner) unchecked.push("주택 요건(전용 85㎡ 이하 또는 기준시가 4억원 이하)");
    if (!c.address) unchecked.push("임대차계약서 주소 = 주민등록 주소(전입신고)");
    if (!c.contract) unchecked.push("본인(또는 기본공제대상자) 명의 계약·실제 거주");
    if (!c.income) unchecked.push("소득 요건(총급여 8,000만원·종합소득금액 7,000만원 이하)");

    return {
      input: inp,
      base: base,
      y2026: y2026,
      y2027: y2027,
      diff: diff,
      diffCredit: diffCredit,
      capEffect: capEffect,
      rateEffect: rateEffect,
      cash: cash,
      cashBetter: cashBetter,
      checksPassed: checksPassed,
      unchecked: unchecked
    };
  }

  /* ---------- 포맷 도우미 ---------- */
  function commas(n) {
    var s = String(Math.round(Math.abs(n)));
    var out = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (n < 0 ? "-" : "") + out;
  }
  function formatWon(n) { return commas(n) + "원"; }
  function formatSignedWon(n) { return (n > 0 ? "+" : n < 0 ? "-" : "") + commas(Math.abs(Math.round(n))) + "원"; }
  function formatManwonShort(n) { // 막대 차트 라벨용: 1,650,000 → "165만원", 2,244,000 → "224.4만원"
    if (!n || n <= 0) return "0원";
    var abs = Math.abs(n);
    var sign = n < 0 ? "-" : "";
    if (abs >= 100000000) {
      var eok = Math.floor(abs / 100000000);
      var restMan = Math.round((abs - eok * 100000000) / 10000);
      return sign + eok + "억" + (restMan > 0 ? " " + commas(restMan) + "만" : "") + "원";
    }
    var man = Math.round(abs / 10000 * 10) / 10;
    var txt = (man % 1 === 0) ? commas(man) : man.toFixed(1);
    return sign + txt + "만원";
  }
  function formatSignedManwonShort(n) {
    if (n === 0) return "0원";
    return (n > 0 ? "+" : "-") + formatManwonShort(Math.abs(n));
  }

  global.RentTaxCredit2027Core = {
    RULES: RULES,
    DEFAULTS: DEFAULTS,
    LIMITS: LIMITS,
    BASE_RATE: BASE_RATE,
    HIGH_RATE: HIGH_RATE,
    LOCAL_RATE: LOCAL_RATE,
    CASH_RATE: CASH_RATE,
    CASH_MIN_RATIO: CASH_MIN_RATIO,
    normalizeInput: normalizeInput,
    wageDeduction: wageDeduction,
    incomeBase: incomeBase,
    marginalRate: marginalRate,
    calcYear: calcYear,
    calcCashReceipt: calcCashReceipt,
    compute: compute,
    commas: commas,
    formatWon: formatWon,
    formatSignedWon: formatSignedWon,
    formatManwonShort: formatManwonShort,
    formatSignedManwonShort: formatSignedManwonShort
  };
})(typeof window !== "undefined" ? window : globalThis);
