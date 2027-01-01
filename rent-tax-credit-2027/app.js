(function () {
  "use strict";
  var Core = window.RentTaxCredit2027Core;
  if (!Core) return;

  var STORAGE_KEY = "alzza.rentTaxCredit2027.v1";
  var $ = function (id) { return document.getElementById(id); };

  function clone(o) {
    var r = {}, k;
    for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k];
    return r;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c];
    });
  }

  var state = Core.normalizeInput(clone(Core.DEFAULTS));
  var viewYear = "2027";
  var lastResult = null;
  var toastTimer = null;

  var commas = Core.commas, won = Core.formatWon;

  function pct(m) { return (Math.round(m * 1000) / 10) + "%"; }

  function toast(msg) {
    var t = $("toast"); if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function readNumber(el) {
    if (!el) return 0;
    var n = parseFloat(String(el.value).replace(/[^0-9.]/g, ""));
    return isFinite(n) ? n : 0;
  }

  /* ---------------- localStorage ---------------- */
  function save() {
    try {
      var out = clone(state);
      out.viewYear = viewYear;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch (e) { /* private mode */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object") return false;
      state = Core.normalizeInput(obj);
      if (obj.viewYear === "2026" || obj.viewYear === "2027") viewYear = obj.viewYear;
      return true;
    } catch (e) { return false; }
  }
  function clearSaved() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* noop */ }
  }

  /* ---------------- 입력 표시 ---------------- */
  function rentDisplay() {
    if (state.rentUnit === "won") return String(state.rentMonthly);
    var man = state.rentMonthly / 10000;
    var r = Math.round(man * 100) / 100;
    return String(r);
  }

  function writeInputs() {
    var ri = $("rentInput");
    ri.value = rentDisplay();
    ri.setAttribute("aria-invalid", "false");
    $("rentUnitLabel").textContent = state.rentUnit === "won" ? "원" : "만원";
    $("rentHint").textContent = state.rentUnit === "won" ? "단위: 원 (예: 1000000)" : "단위: 만원 (예: 100)";
    $("rentInput").setAttribute("inputmode", state.rentUnit === "won" ? "numeric" : "decimal");

    $("incomeInput").value = String(Math.round(state.income / 10000 * 100) / 100);
    $("incomeFieldLabel").textContent = state.incomeType === "salary" ? "연간 총급여" : "연간 종합소득금액";
    $("incomeNote").innerHTML = state.incomeType === "salary"
      ? "비과세 식대·교통비 등을 뺀 <b>총급여</b>를 넣어요. 총급여 8,000만원 초과면 대상이 아니에요. <a href=\"../first-salary-2027/\">첫 월급 실수령액 계산기</a>에서 급여 명세를 확인할 수 있어요."
      : "성실사업자·성실신고확인대상자 등 <b>종합소득금액</b> 기준(조세특례제한법 제122조의3)으로 판정해요. 종합소득금액 7,000만원 이하가 대상이고, 4,500만원 이하이거나 청년이면 17%예요.";
    $("incomeChips").setAttribute("aria-label", state.incomeType === "salary" ? "총급여 빠른 선택" : "종합소득금액 빠른 선택");

    $("youthCheck").checked = !!state.youth;
    $("chkHouse").checked = !!state.checks.house;
    $("chkOwner").checked = !!state.checks.owner;
    $("chkAddress").checked = !!state.checks.address;
    $("chkContract").checked = !!state.checks.contract;
    $("chkIncome").checked = !!state.checks.income;

    $("monthsVal").textContent = state.months + "개월";
    $("monthsMinus").disabled = state.months <= Core.LIMITS.months.min;
    $("monthsPlus").disabled = state.months >= Core.LIMITS.months.max;

    syncPressed();
  }

  function syncPressed() {
    var unitBtns = $("rentUnitSeg").querySelectorAll("button");
    for (var i = 0; i < unitBtns.length; i++) unitBtns[i].setAttribute("aria-pressed", unitBtns[i].getAttribute("data-unit") === state.rentUnit ? "true" : "false");

    var typeBtns = $("incomeTypeSeg").querySelectorAll("button");
    for (var j = 0; j < typeBtns.length; j++) typeBtns[j].setAttribute("aria-pressed", typeBtns[j].getAttribute("data-type") === state.incomeType ? "true" : "false");

    var yearBtns = $("yearSeg").querySelectorAll("button");
    for (var k = 0; k < yearBtns.length; k++) yearBtns[k].setAttribute("aria-pressed", yearBtns[k].getAttribute("data-year") === viewYear ? "true" : "false");

    var rc = $("rentChips").querySelectorAll("button");
    for (var a = 0; a < rc.length; a++) {
      rc[a].setAttribute("aria-pressed", Number(rc[a].getAttribute("data-rent")) * 10000 === state.rentMonthly ? "true" : "false");
    }
    var ic = $("incomeChips").querySelectorAll("button");
    for (var b = 0; b < ic.length; b++) {
      ic[b].setAttribute("aria-pressed", Number(ic[b].getAttribute("data-income")) * 10000 === state.income ? "true" : "false");
    }
  }

  /* ---------------- 결과 렌더 ---------------- */
  function renderResult(res) {
    var y27 = res.y2027, y26 = res.y2026;
    var cur = viewYear === "2027" ? y27 : y26;
    var other = viewYear === "2027" ? y26 : y27;

    // 큰 결과 카드
    var hero = $("resultHero");
    hero.classList.toggle("zero", !cur.eligible);
    $("resKicker").textContent = cur.label + " · " + (cur.eligible ? "지방소득세 포함 체감 환급액" : "월세 세액공제 대상 아님");
    $("resBig").textContent = cur.eligible ? won(cur.total) : "0원";
    if (!cur.eligible) {
      $("resSub").innerHTML = "대상 아님: <b>" + esc(cur.reason) + "</b> · 아래 4번에서 현금영수증 소득공제 추정액을 확인하세요.";
    } else {
      var cmpOther = viewYear === "2027"
        ? "2026년 귀속 " + won(y26.total) + " 대비 " + Core.formatSignedWon(res.diff)
        : "2027년 지급분 " + won(y27.total) + " 대비 " + Core.formatSignedWon(-res.diff);
      $("resSub").innerHTML = "소득세 세액공제 <b>" + won(cur.credit) + "</b>(" + cur.ratePct + "%) + 지방소득세 <b>" + won(cur.localTax) + "</b> · " + cmpOther;
    }

    // 차액 배너
    var banner = $("diffBanner");
    banner.classList.remove("neg", "zero");
    if (res.diff > 0) {
      $("diffValue").textContent = Core.formatSignedWon(res.diff);
      $("diffSub").textContent = "2026년 " + won(y26.total) + " → 2027년 " + won(y27.total) + " (지방소득세 포함 · 국세 차액 " + Core.formatSignedWon(res.diffCredit) + ")";
    } else if (res.diff < 0) {
      banner.classList.add("neg");
      $("diffValue").textContent = Core.formatSignedWon(res.diff);
      $("diffSub").textContent = "2026년 " + won(y26.total) + " → 2027년 " + won(y27.total) + " (지방소득세 포함)";
    } else {
      banner.classList.add("zero");
      $("diffValue").textContent = "차액 0원";
      $("diffSub").textContent = y27.eligible
        ? "한도(1,000만→1,400만원)와 공제율이 모두 같게 적용돼 두 해 금액이 같아요. 월세가 연 1,000만원을 넘거나 청년이면 2027년에 늘어나요."
        : "두 해 모두 공제 대상이 아니거나 월세가 없어 차액이 없어요.";
    }

    // 주의 배너
    var caut = $("cautions");
    var html = "";
    if (!y27.eligible && y27.reason) {
      html += "<b>2027년 지급분 공제 대상 아님</b><span>" + esc(y27.reason) + " → 월세 세액공제를 받을 수 없어요. 월세를 현금영수증으로 남기면 신용카드등 소득공제를 받을 수 있어요(아래 4번).</span>";
    }
    if (!res.checksPassed) {
      html += "<b>자격 체크리스트 미확인</b><span>체크하지 않은 요건: " + esc(res.unchecked.join(", ")) + " — 이 요건에 해당하면 실제로는 공제받을 수 없어요.</span>";
    }
    if (y27.eligible && y27.rateKind === "youth") {
      html += "<b>청년 우대 17% 적용</b><span>청년 연령 기준은 대통령령에서 정합니다. 2027.1.1 시행 시행령 제95조에는 아직 청년 연령 조항이 없어 시행령 개정 내용을 확인하세요. 청년 우대는 2027~2029년 지급분에만 적용돼요.</span>";
    }
    if (y27.eligible && !y26.eligible) {
      html += "<b>2026년에는 대상이 아니었어요</b><span>2026년 귀속은 대상이 아니지만 2027년 지급분은 대상이에요.</span>";
    }
    if (y27.annualRent === 0) {
      html += "<b>월세를 입력해 주세요</b><span>월세 금액이 0원이면 공제액도 0원이에요.</span>";
    }
    if (html) { caut.innerHTML = html; caut.hidden = false; } else { caut.hidden = true; caut.innerHTML = ""; }

    // 통계
    $("stRate").textContent = cur.eligible ? cur.ratePct + "%" : "대상 아님";
    $("stRateSub").textContent = cur.eligible ? cur.rateLabel : cur.reason;
    $("stApplied").textContent = won(cur.appliedRent);
    $("stAppliedSub").textContent = "연간 월세 " + Core.formatManwonShort(cur.annualRent) + " · 한도 " + Core.formatManwonShort(cur.cap);
    $("stOver").textContent = won(cur.overCap);
    $("stOverSub").textContent = !cur.eligible ? "대상 아님" : (cur.overCap > 0 ? "한도 " + Core.formatManwonShort(cur.cap) + " 초과분은 제외" : "한도 " + Core.formatManwonShort(cur.cap) + " 이내");
    $("stCredit").textContent = won(cur.credit);
    $("stCreditSub").textContent = cur.eligible ? "공제대상 월세 × " + cur.ratePct + "%" : "대상 아님";
    $("stLocal").textContent = won(cur.localTax);
    $("stLocalSub").textContent = "소득세 세액공제의 10%";
    $("stTotal").textContent = won(cur.total);
    $("stTotalSub").textContent = cur.eligible ? "체감 환급률 " + cur.effectivePct + "% (국세 + 지방세)" : "대상 아님";

    $("stOtherLabel").textContent = other.label + " 환급액";
    $("stOther").textContent = won(other.total);
    $("stOtherSub").textContent = other.eligible ? "공제율 " + other.ratePct + "% · 한도 " + Core.formatManwonShort(other.cap) : "대상 아님 · " + other.reason;
    $("stDiff").textContent = Core.formatSignedWon(res.diff);
    $("stDiffSub").textContent = "2027년 − 2026년 (지방소득세 포함)";

    // 차액 구성
    var rows = "";
    if (y26.eligible && y27.eligible) {
      rows += "<li><span>한도 확대 (1,000만원 → 1,400만원)</span><b>" + Core.formatSignedWon(res.capEffect) + "</b></li>";
      rows += "<li><span>공제율 변화 (" + y26.ratePct + "% → " + y27.ratePct + "%)</span><b>" + Core.formatSignedWon(res.rateEffect) + "</b></li>";
      rows += "<li class=\"sum\"><span>합계 · 지방소득세 포함 차액</span><b>" + Core.formatSignedWon(res.diff) + "</b></li>";
    } else {
      rows += "<li><span>2026년 귀속</span><b>" + (y26.eligible ? won(y26.total) : "대상 아님") + "</b></li>";
      rows += "<li><span>2027년 지급분</span><b>" + (y27.eligible ? won(y27.total) : "대상 아님") + "</b></li>";
      rows += "<li class=\"sum\"><span>합계 · 지방소득세 포함 차액</span><b>" + Core.formatSignedWon(res.diff) + "</b></li>";
    }
    $("diffList").innerHTML = rows;
    if (res.diff < 0) $("diffList").lastChild.classList.add("neg");
  }

  /* ---------------- SVG 비교 막대 ---------------- */
  function renderChart(res) {
    var a = res.y2026, b = res.y2027; // a = 2026, b = 2027
    var W = 320, H = 236, base = 190, maxH = 118;
    var maxVal = Math.max(a.total, b.total, 1);
    function h(v) { return v <= 0 ? 0 : Math.round(v / maxVal * maxH); }
    var bw = 66;
    var cx1 = 92, cx2 = 228;

    function bar(cx, credit, local, clsA, clsB) {
      var hTot = h(credit + local);
      var hCre = h(credit);
      var hLoc = Math.max(0, hTot - hCre);
      var x = cx - bw / 2;
      var out = "";
      if (hTot > 0) {
        out += "<rect class=\"" + clsA + "\" x=\"" + x + "\" y=\"" + (base - hCre) + "\" width=\"" + bw + "\" height=\"" + hCre + "\" rx=\"4\"/>";
        if (hLoc > 0) out += "<rect class=\"" + clsB + "\" x=\"" + x + "\" y=\"" + (base - hTot) + "\" width=\"" + bw + "\" height=\"" + hLoc + "\" rx=\"3\"/>";
      }
      return out;
    }

    function label(cx, v, eligible) {
      if (!eligible || v <= 0) return "<text class=\"chart-val muted\" x=\"" + cx + "\" y=\"" + (base - 8) + "\" text-anchor=\"middle\">대상 아님</text>";
      var topY = base - h(v);
      return "<text class=\"chart-val\" x=\"" + cx + "\" y=\"" + (topY - 7) + "\" text-anchor=\"middle\">" + Core.formatManwonShort(v) + "</text>";
    }

    var diffTxt = res.diff === 0 ? "차액 없음" : Core.formatSignedManwonShort(res.diff);
    var badgeW = Math.max(84, 16 + diffTxt.length * 11);
    var bx = (W - badgeW) / 2;

    var svg = "";
    svg += "<svg viewBox=\"0 0 " + W + " " + H + "\" role=\"img\" aria-label=\"2026년 귀속 " + esc(won(a.total)) + ", 2027년 지급분 " + esc(won(b.total)) + " 비교 막대\" xmlns=\"http://www.w3.org/2000/svg\">";
    // 차액 배지
    svg += "<rect class=\"chart-diff-bg\" x=\"" + bx + "\" y=\"8\" width=\"" + badgeW + "\" height=\"24\" rx=\"12\"/>";
    svg += "<text class=\"chart-diff\" x=\"" + (W / 2) + "\" y=\"24\" text-anchor=\"middle\">" + esc(diffTxt) + "</text>";
    // 기준선
    svg += "<line class=\"chart-base\" x1=\"24\" y1=\"" + base + "\" x2=\"" + (W - 24) + "\" y2=\"" + base + "\"/>";
    // 막대
    svg += bar(cx1, a.credit, a.localTax, "chart-bar-a-2026", "chart-bar-b-2026");
    svg += bar(cx2, b.credit, b.localTax, "chart-bar-a", "chart-bar-b");
    // 값 라벨
    svg += label(cx1, a.total, a.eligible);
    svg += label(cx2, b.total, b.eligible);
    // 연도·한도 라벨
    svg += "<text class=\"chart-year\" x=\"" + cx1 + "\" y=\"" + (base + 20) + "\" text-anchor=\"middle\">2026년 귀속</text>";
    svg += "<text class=\"chart-cap\" x=\"" + cx1 + "\" y=\"" + (base + 35) + "\" text-anchor=\"middle\">한도 1,000만원</text>";
    svg += "<text class=\"chart-year\" x=\"" + cx2 + "\" y=\"" + (base + 20) + "\" text-anchor=\"middle\">2027년 지급분</text>";
    svg += "<text class=\"chart-cap\" x=\"" + cx2 + "\" y=\"" + (base + 35) + "\" text-anchor=\"middle\">한도 1,400만원</text>";
    svg += "</svg>";

    $("compareChart").innerHTML = svg;

    var note;
    if (a.eligible && b.eligible) {
      note = "2026년 귀속 <b>" + won(a.total) + "</b>(" + a.ratePct + "% × " + Core.formatManwonShort(a.appliedRent) + ") → 2027년 지급분 <b>" + won(b.total) + "</b>(" + b.ratePct + "% × " + Core.formatManwonShort(b.appliedRent) + "), 차액 <b>" + Core.formatSignedWon(res.diff) + "</b>.";
    } else if (b.eligible) {
      note = "2026년은 대상이 아니고 2027년 지급분은 대상이에요: <b>" + won(b.total) + "</b>.";
    } else if (a.eligible) {
      note = "2026년 귀속만 대상이에요: <b>" + won(a.total) + "</b>. 2027년 지급분은 " + esc(b.reason) + ".";
    } else {
      note = "두 해 모두 공제 대상이 아니에요. " + esc(b.reason || a.reason) + ".";
    }
    $("chartNote").innerHTML = note;
  }

  /* ---------------- 현금영수증 소득공제 비교 ---------------- */
  function renderCash(res) {
    var y27 = res.y2027, cash = res.cash;
    $("cmpTaxCredit").textContent = y27.eligible ? won(y27.total) : "0원";
    $("cmpTaxCreditSub").textContent = y27.eligible
      ? "소득세 " + won(y27.credit) + " + 지방소득세 " + won(y27.localTax) + " · " + y27.ratePct + "%"
      : "공제 대상 아님 — " + y27.reason;
    $("cmpCash").textContent = won(cash.saving);
    $("cmpCashSub").textContent = "추가 소득공제 " + won(cash.deduction) + " × 추정 한계세율 " + pct(cash.effectiveMarginal) + " (지방소득세 포함)";

    var verdict = $("cmpVerdict");
    if (y27.eligible) {
      var gap = y27.total - cash.saving;
      verdict.innerHTML = "<b>월세 세액공제가 유리해요</b><span>2027년 지급분 세액공제 " + won(y27.total) + " vs 현금영수증 소득공제 추정 " + won(cash.saving) + " → <b>" + won(Math.abs(gap)) + "</b> 차이. 같은 월세로 둘 다 받을 수 없어요(시행령 제121조의2 제6항 제11호).</span>";
    } else {
      verdict.innerHTML = "<b>월세 세액공제 대상이 아니에요</b><span>" + esc(y27.reason) + " → 월세를 현금영수증으로 남기면 신용카드등 소득공제로 " + won(cash.saving) + "(추정)을 받을 수 있어요.</span>";
    }

    var rows = "";
    rows += "<li><span>현금영수증·직불카드 공제율</span><b>30%</b></li>";
    rows += "<li><span>최저사용금액 (총급여의 25%)</span><b>" + won(cash.minUse) + " 초과 가정</b></li>";
    rows += "<li><span>소득공제 한도 (부양가족 없음)</span><b>" + won(cash.cap) + "</b></li>";
    rows += "<li><span>월세 × 30%</span><b>" + won(cash.rawDeduction) + "</b></li>";
    rows += "<li><span>추가 소득공제 (한도 적용)</span><b>" + won(cash.deduction) + (cash.capped ? " (한도 적용)" : "") + "</b></li>";
    rows += "<li><span>추정 과세표준</span><b>" + won(cash.taxable) + "</b></li>";
    rows += "<li><span>추정 한계세율 (소득세 + 지방소득세)</span><b>" + pct(cash.marginalRate) + " + " + pct(cash.marginalRate * 0.1) + " = " + pct(cash.effectiveMarginal) + "</b></li>";
    rows += "<li class=\"sum\"><span>현금영수증 소득공제 추정 절세액</span><b>" + won(cash.saving) + "</b></li>";
    $("cmpAssumptions").innerHTML = rows;
  }

  /* ---------------- 전체 렌더 ---------------- */
  function render() {
    var res = Core.compute(state);
    lastResult = res;
    $("annualRentInline").textContent = won(res.y2027.annualRent);
    renderResult(res);
    renderChart(res);
    renderCash(res);
  }

  function onInput() {
    save();
    render();
  }

  /* ---------------- 요약 복사 ---------------- */
  function buildSummaryText(res) {
    var y27 = res.y2027, y26 = res.y2026, cash = res.cash;
    var incLabel = state.incomeType === "salary" ? "총급여" : "종합소득금액";
    var lines = [];
    lines.push("2027 월세 세액공제 계산 결과 (알짜 도구함)");
    lines.push("· 월세 " + won(state.rentMonthly) + " × " + state.months + "개월 = 연 " + won(y27.annualRent));
    lines.push("· " + incLabel + " " + won(state.income) + (state.youth ? " · 청년 특례 체크" : ""));
    lines.push("· 2027년 지급분: " + (y27.eligible
      ? "공제대상 월세 " + won(y27.appliedRent) + " × " + y27.ratePct + "% = 소득세 " + won(y27.credit) + " + 지방소득세 " + won(y27.localTax) + " = 체감 환급 " + won(y27.total)
      : "대상 아님 (" + y27.reason + ")"));
    lines.push("· 2026년 귀속: " + (y26.eligible
      ? "공제대상 월세 " + won(y26.appliedRent) + " × " + y26.ratePct + "% = 소득세 " + won(y26.credit) + " + 지방소득세 " + won(y26.localTax) + " = 체감 환급 " + won(y26.total)
      : "대상 아님 (" + y26.reason + ")"));
    lines.push("· 2027년 − 2026년 차액: " + Core.formatSignedWon(res.diff) + " (지방소득세 포함)");
    lines.push("· 현금영수증 소득공제 추정: " + won(cash.saving) + " (같은 월세로 중복 불가)");
    lines.push("참고용 추정치 · 2027.1.1 시행 조세특례제한법 제95조의2 기준");
    return lines.join("\n");
  }

  function fallbackCopy(text, done) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      done(!!ok);
    } catch (e) { done(false); }
  }

  function copySummary() {
    if (!lastResult) return;
    var text = buildSummaryText(lastResult);
    var finish = function (ok) { toast(ok ? "결과 요약을 복사했어요" : "복사에 실패했어요 — 길게 눌러 직접 복사해 주세요"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { finish(true); }, function () { fallbackCopy(text, finish); });
    } else {
      fallbackCopy(text, finish);
    }
  }

  function resetAll() {
    state = Core.normalizeInput(clone(Core.DEFAULTS));
    viewYear = "2027";
    clearSaved();
    writeInputs();
    render();
    toast("예시 기본값으로 초기화했어요");
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    var restored = load();
    writeInputs();
    render();
    if (restored) toast("저장해 둔 내 입력값을 불러왔어요");

    var ri = $("rentInput");
    ri.addEventListener("input", function () {
      var v = readNumber(ri);
      if (state.rentUnit === "won") state.rentMonthly = Math.round(v);
      else state.rentMonthly = Math.round(v * 10000);
      ri.setAttribute("aria-invalid", "false");
      syncPressed();
      onInput();
    });
    ri.addEventListener("blur", function () {
      state = Core.normalizeInput(state);
      ri.value = rentDisplay();
      onInput();
    });

    $("rentUnitSeg").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      var u = b.getAttribute("data-unit");
      if (u !== "man" && u !== "won") return;
      if (state.rentUnit === u) return;
      // 현재 입력값을 먼저 반영한 뒤 단위만 바꿔 같은 금액을 다시 표시
      var v = readNumber(ri);
      if (state.rentUnit === "won") state.rentMonthly = Math.round(v);
      else state.rentMonthly = Math.round(v * 10000);
      state.rentUnit = u;
      state = Core.normalizeInput(state);
      writeInputs();
      onInput();
    });

    $("rentChips").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      state.rentMonthly = Number(b.getAttribute("data-rent")) * 10000;
      state.rentUnit = "man";
      state = Core.normalizeInput(state);
      writeInputs();
      onInput();
    });

    $("monthsMinus").addEventListener("click", function () {
      state.months = Math.max(Core.LIMITS.months.min, state.months - 1);
      writeInputs();
      onInput();
    });
    $("monthsPlus").addEventListener("click", function () {
      state.months = Math.min(Core.LIMITS.months.max, state.months + 1);
      writeInputs();
      onInput();
    });

    $("incomeTypeSeg").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      var t = b.getAttribute("data-type");
      if (t !== "salary" && t !== "total") return;
      state.incomeType = t;
      state = Core.normalizeInput(state);
      writeInputs();
      onInput();
    });

    var ii = $("incomeInput");
    ii.addEventListener("input", function () {
      var v = readNumber(ii);
      ii.setAttribute("aria-invalid", "false");
      state.income = Math.round(v * 10000);
      syncPressed();
      onInput();
    });
    ii.addEventListener("blur", function () {
      state = Core.normalizeInput(state);
      ii.value = String(Math.round(state.income / 10000 * 100) / 100);
      onInput();
    });

    $("incomeChips").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      state.income = Number(b.getAttribute("data-income")) * 10000;
      state = Core.normalizeInput(state);
      writeInputs();
      onInput();
    });

    $("youthCheck").addEventListener("change", function () {
      state.youth = !!$("youthCheck").checked;
      onInput();
    });

    [["chkHouse", "house"], ["chkOwner", "owner"], ["chkAddress", "address"], ["chkContract", "contract"], ["chkIncome", "income"]].forEach(function (pair) {
      $(pair[0]).addEventListener("change", function () {
        state.checks[pair[1]] = !!$(pair[0]).checked;
        onInput();
      });
    });

    $("yearSeg").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      var y = b.getAttribute("data-year");
      if (y !== "2026" && y !== "2027") return;
      viewYear = y;
      syncPressed();
      onInput();
    });

    $("btnCopy").addEventListener("click", copySummary);
    $("btnReset").addEventListener("click", resetAll);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
