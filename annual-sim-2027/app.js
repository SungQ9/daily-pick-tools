(function () {
  "use strict";
  var Core = window.AnnualSim2027Core;
  if (!Core) return;

  var STORAGE_KEY = "alzza.annualSim2027.v1";
  var $ = function (id) { return document.getElementById(id); };

  function clone(o) {
    var r = {}, k;
    for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k];
    return r;
  }

  var state = clone(Core.DEFAULTS);
  var lastResult = null;
  var lastTips = [];
  var toastTimer = null;

  function commas(n) { return Core.commas(n); }
  function won(n) { return Core.formatWon(n); }
  function pct1(x) { return (Math.round(x * 10) / 10).toFixed(1) + "%"; }
  function shortMan(n) {
    var man = Math.round(Math.abs(n) / 10000);
    var s = commas(n < 0 ? -man : man) + "만원";
    return s;
  }
  function roundTo(n, unit) { unit = unit || 1; return Math.round(n / unit) * unit; }
  function toast(msg) {
    var t = $("toast"); if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function readInt(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^0-9]/g, "")) || 0;
  }
  function readFloat(el) {
    if (!el) return 0;
    var n = parseFloat(String(el.value).replace(/[^0-9.]/g, ""));
    return isFinite(n) ? n : 0;
  }

  /* ---------------- localStorage ---------------- */
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* private mode 등 */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object") return false;
      state = Core.normalizeInput(obj);
      return true;
    } catch (e) { return false; }
  }
  function clearSaved() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* noop */ }
  }

  /* ---------------- 입력 → state ---------------- */
  function syncFromInputs() {
    state.salaryMan = readInt($("salaryInput"));
    state.mealMan = readInt($("mealInput"));
    state.rentMan = readInt($("rentInput"));
    state.maintMan = readInt($("maintInput"));
    state.loanMan = readInt($("loanInput"));
    state.loanRate = readFloat($("loanRateInput"));
    state.cc = readInt($("ccInput"));
    state.regYear = readInt($("regYearInput"));
    state.carPrepay = !!$("prepayCheck").checked;
    state.livingMan = readInt($("livingInput"));
    state.sideMan = readInt($("sideInput"));
    state.sideType = $("sideType").value === "biz" ? "biz" : "free";
    state.specialMan = readInt($("specialInput"));
    state.specialMonth = Number($("specialMonth").value) || 1;
  }

  function writeInputs() {
    $("salaryInput").value = state.salaryMan;
    $("mealInput").value = state.mealMan;
    $("famVal").textContent = state.family + "명";
    $("rentInput").value = state.rentMan;
    $("maintInput").value = state.maintMan;
    $("loanInput").value = state.loanMan;
    $("loanRateInput").value = state.loanRate;
    $("ccInput").value = state.cc;
    $("regYearInput").value = state.regYear;
    $("prepayCheck").checked = !!state.carPrepay;
    $("livingInput").value = state.livingMan;
    $("sideInput").value = state.sideMan;
    $("sideType").value = state.sideType;
    $("specialInput").value = state.specialMan;
    $("specialMonth").value = String(state.specialMonth);
    setPressed("housingSeg", "hmode", state.housingMode);
    setPressed("carSeg", "hasCar", state.hasCar ? "yes" : "no");
    setPressed("mealChips", "data-meal", String(state.mealMan));
    $("panelRent").hidden = state.housingMode !== "rent";
    $("panelJeonse").hidden = state.housingMode !== "jeonse";
    $("panelCar").hidden = !state.hasCar;
    renderChips();
  }

  function setPressed(containerId, attr, value) {
    var box = $(containerId);
    if (!box) return;
    var btns = box.querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-pressed", String(btns[i].getAttribute(attr) === value));
    }
  }

  function renderChips() {
    var list = $("salaryChips");
    if (!list) return;
    var btns = list.querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) {
      var v = Number(btns[i].getAttribute("data-v"));
      btns[i].setAttribute("aria-pressed", String(v === state.salaryMan));
    }
  }

  /* ---------------- 렌더: 결과 요약 ---------------- */
  function renderSummary(res) {
    var hero = $("resultHero");
    hero.classList.toggle("deficit", res.isDeficit);
    $("resBig").textContent = won(res.annualSavings);
    if (res.isDeficit) {
      $("resKicker").textContent = "예상 연간 순저축 — 적자";
      $("resSub").textContent = "연간 지출이 실수령보다 " + won(res.deficit) + " 많아요. 지출·주거·차량 항목을 줄이면 저축이 플러스로 돌아섭니다.";
    } else {
      $("resKicker").textContent = "예상 연간 순저축액";
      $("resSub").textContent = "월평균 " + won(roundTo(res.monthlyAvgSavings)) + " · 저축률 " + pct1(res.savingsRate) + " (실수령 총액 기준)";
    }
    $("stGross").textContent = won(res.totalGross);
    $("stGrossSub").textContent = "급여 " + won(res.salary.annualGross) + (res.side.gross > 0 ? " + 부업 " + won(res.side.gross) : "");
    $("stNet").textContent = won(res.totalNet);
    $("stNetSub").textContent = res.side.net > 0 ? "급여 " + won(res.salary.annualNet) + " + 부업 세후 " + won(res.side.net) : "급여 실수령 " + won(res.salary.annualNet);
    $("stDed").textContent = won(res.totalDeduction);
    $("stDedSub").textContent = "4대보험 " + won(res.salary.annualInsurance) + " + 세금 " + won(res.salary.annualTax + res.side.tax);
    $("stExp").textContent = won(res.totalExpense);
    $("stExpSub").textContent = "월 약 " + won(roundTo(res.totalExpense / 12));
    $("stNetMonthly").textContent = won(res.salary.netMonthly);
    $("stNetMonthlySub").textContent = "세전 월급 " + won(res.salary.grossMonthly) + " · 세후 " + pct1(res.salary.netRatio);
    $("stMonthly").textContent = won(roundTo(res.monthlyAvgSavings));
    $("stMonthlySub").textContent = res.isDeficit ? "매달 " + won(roundTo(res.deficit / 12)) + "씩 부족" : "12개월 누적곡선과 동일";
    $("stRate").textContent = pct1(res.savingsRate);
    $("stRateSub").textContent = "실수령 총액 대비 순저축";
    $("stFixed").textContent = pct1(res.fixedRatio);
    $("stFixedSub").textContent = "주거+생활+차량 " + won(res.fixedCost);

    var caut = [];
    if (!res.car.ok) {
      caut.push("차량 정보를 확인해 주세요: " + (res.car.errors.cc || res.car.errors.regYear || "배기량·등록 연도가 올바르지 않아요.") + " (자동차세는 합계에서 0원으로 계산돼요)");
    }
    if (res.isDeficit) caut.push("연간 지출이 실수령보다 " + won(res.deficit) + " 많아 적자예요.");
    if (res.salary.grossMonthly > 0 && res.salary.netRatio < 75) caut.push("4대보험·세금 부담이 세전 월급의 " + pct1(100 - res.salary.netRatio) + "예요. 부양가족 수·비과세 식대를 실제와 맞게 넣었는지 확인해 보세요.");
    var box = $("cautions");
    if (caut.length) {
      box.hidden = false;
      box.className = "cautions" + (res.isDeficit ? " danger" : "");
      box.innerHTML = "<b>확인해 주세요</b>" + caut.map(function (c) { return "<span>" + esc(c) + "</span>"; }).join("");
    } else {
      box.hidden = true;
      box.innerHTML = "";
    }
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------------- 렌더: 도넛 + 막대 ---------------- */
  var SEG_COLORS = {
    deduction: "var(--c-ded)", housing: "var(--c-house)", living: "var(--c-live)",
    car: "var(--c-car)", special: "var(--c-special)", savings: "var(--c-save)"
  };
  var SEG_NOTES = {
    deduction: "4대보험·소득세·지방소득세+부업 원천징수",
    housing: "월세+관리비 또는 전세대출 이자(연)",
    living: "월 고정 생활비 × 12",
    car: "2027 자동차세(연납 또는 정기분 합계)",
    special: "경조사·특별지출(연)",
    savings: "실수령에서 세금·지출을 뺀 나머지"
  };

  function renderDonut(res) {
    var items = [];
    var i, s;
    for (i = 0; i < res.segments.length; i++) {
      s = res.segments[i];
      if (res.isDeficit && s.key === "savings") continue;
      if (s.amount > 0) items.push(s);
    }
    var base = 0;
    for (i = 0; i < items.length; i++) base += items[i].amount;
    if (!(base > 0)) {
      $("donutBox").innerHTML = '<p class="sub" style="text-align:center">금액을 입력하면 수입 구성이 여기에 표시돼요.</p>';
      $("legendBox").innerHTML = "";
      return;
    }

    var R = 72, C = 2 * Math.PI * R, cx = 100, cy = 100, sw = 26;
    var offset = 0;
    var circles = '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="var(--surface-2)" stroke-width="' + sw + '"></circle>';
    var rows = "";
    for (i = 0; i < items.length; i++) {
      s = items[i];
      var frac = s.amount / base;
      var len = frac * C;
      var gap = len > 6 ? 1.6 : 0;
      circles += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="' + SEG_COLORS[s.key] + '" stroke-width="' + sw +
        '" stroke-dasharray="' + Math.max(len - gap, 0.01).toFixed(2) + ' ' + (C - Math.max(len - gap, 0.01)).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"></circle>';
      offset += len;
      var pct = frac * 100;
      var note = SEG_NOTES[s.key] || "";
      if (s.key === "savings" && !res.isDeficit) note = "월평균 " + won(roundTo(res.monthlyAvgSavings));
      rows += '<li>' +
        '<div class="lg-top"><span class="dot" style="background:' + SEG_COLORS[s.key] + '"></span>' +
        '<span class="lg-name">' + esc(s.label) + '</span>' +
        '<span class="lg-amt">' + won(s.amount) + '</span>' +
        '<span class="lg-pct">' + pct1(pct) + '</span></div>' +
        '<div class="bar"><i style="width:' + Math.max(pct, 1.5).toFixed(1) + '%;background:' + SEG_COLORS[s.key] + '"></i></div>' +
        (note ? '<span class="lg-note">' + esc(note) + '</span>' : '') +
        '</li>';
    }
    var centerVal, centerLbl;
    if (res.isDeficit) {
      centerVal = "적자";
      centerLbl = "-" + shortMan(res.deficit);
    } else {
      centerVal = pct1(res.savingsRate);
      centerLbl = "저축률";
    }
    var svg = '<svg viewBox="0 0 200 200" role="img" aria-label="세전 수입 ' + esc(won(res.totalGross)) + ' 구성: 세금·4대보험, 주거비, 생활비, 자동차세, 특별지출, 저축 비중">' +
      circles +
      '<text x="100" y="97" text-anchor="middle" class="donut-center-num">' + esc(centerVal) + '</text>' +
      '<text x="100" y="115" text-anchor="middle" class="donut-center-lbl">' + esc(centerLbl) + '</text>' +
      '<text x="100" y="132" text-anchor="middle" class="donut-center-lbl">기준: 세전 총수입</text>' +
      '</svg>';
    $("donutBox").innerHTML = svg;
    $("legendBox").innerHTML = rows;
  }

  /* ---------------- 렌더: 12개월 누적 저축 곡선 ---------------- */
  function textWidth(t, size) {
    var w = 0;
    for (var k = 0; k < t.length; k++) {
      var c = t.charCodeAt(k);
      if (c === 32) w += size * 0.30;
      else if (c >= 0x1100 && c <= 0xD7A3) w += size * 1.0;
      else w += size * 0.58;
    }
    return w;
  }

  function renderCurve(res) {
    var cum = res.monthly.cum;
    var W = 340, H = 200, L = 12, R = 16, T = 20, B = 28;
    var minV = cum[0], maxV = cum[0], i;
    for (i = 1; i < cum.length; i++) {
      if (cum[i] < minV) minV = cum[i];
      if (cum[i] > maxV) maxV = cum[i];
    }
    var lo = Math.min(0, minV);
    var hi = Math.max(maxV, 1);
    hi = hi + (hi - lo) * 0.14;
    var plotW = W - L - R, plotH = H - T - B;
    function X(m) { return L + plotW * m / 12; }
    function Y(v) { return T + plotH * (1 - (v - lo) / (hi - lo)); }
    var yZero = Y(0);

    var line = "";
    for (i = 0; i <= 12; i++) line += (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(cum[i]).toFixed(1) + " ";
    var area = line + "L" + X(12).toFixed(1) + " " + yZero.toFixed(1) + " L" + X(0).toFixed(1) + " " + yZero.toFixed(1) + " Z";

    var carMonths = res.monthly.carByMonth;
    var spMonth = res.specialAnnual > 0 ? res.specialMonth : 0;
    var xMonths = [1, 3, 6, 9, 12];

    /* 점 위치 모아 두기 (라벨 충돌 검사용) */
    var dotPos = [];
    var dots = "";
    for (i = 1; i <= 12; i++) {
      var isCar = !!carMonths[i];
      var isSp = (i === spMonth);
      var r = (isCar || isSp) ? 3.9 : 2.4;
      dotPos.push({ x: X(i), y: Y(cum[i]), r: r });
      var cls = "curve-dot" + (isSp ? " special" : (isCar ? " hit" : "")) + (i === 12 ? " end" : "");
      dots += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(cum[i]).toFixed(1) + '" r="' + r + '" class="' + cls + '">' +
        '<title>' + i + '월 누적 ' + esc(won(roundTo(cum[i]))) + (isSp ? " · 특별지출 " + esc(won(res.specialAnnual)) : "") +
        (isCar ? " · " + esc(res.monthly.labels[i] || "자동차세") + " " + esc(won(carMonths[i])) : "") + '</title></circle>';
    }

    /* 12월 누적값 라벨은 곡선이 비어 있는 왼쪽 위 모서리에 둔다 */
    var endText = "12월 누적 " + shortMan(res.annualSavings);
    var endW = textWidth(endText, 10.5);
    var endX = L + 2, endY = 13;
    var placed = [{ x0: endX - 1, x1: endX + endW + 2, y0: endY - 11, y1: endY + 4 }];
    if (lo < 0) placed.push({ x0: L + 2, x1: L + 2 + textWidth("0원", 9) + 2, y0: yZero - 13, y1: yZero - 2 });

    function hits(r) {
      if (r.x0 < 2 || r.x1 > W - 2 || r.y0 < 2 || r.y1 > H - 4) return true;
      for (var d = 0; d < dotPos.length; d++) {
        var dp = dotPos[d];
        if (r.x0 < dp.x + dp.r + 3.5 && r.x1 > dp.x - dp.r - 3.5 && r.y0 < dp.y + dp.r + 3.5 && r.y1 > dp.y - dp.r - 3.5) return true;
      }
      for (var q = 0; q < placed.length; q++) {
        var pr = placed[q];
        if (r.x0 < pr.x1 + 2 && r.x1 > pr.x0 - 2 && r.y0 < pr.y1 + 1.5 && r.y1 > pr.y0 - 1.5) return true;
      }
      for (var a = 0; a < xMonths.length; a++) {
        var ax = X(xMonths[a]);
        if (r.x0 < ax + 11 && r.x1 > ax - 11 && r.y0 < H - 3 && r.y1 > H - 18) return true;
      }
      return false;
    }

    var labelsSvg = "";
    function placeLabel(month, text) {
      var x = X(month), y = Y(cum[month]);
      var w = textWidth(text, 9);
      var cands = [
        { ax: x, ay: y - 10, anchor: "middle" },
        { ax: x + 8, ay: y + 4, anchor: "start" },
        { ax: x - 8, ay: y + 4, anchor: "end" },
        { ax: x, ay: y + 17, anchor: "middle" },
        { ax: x, ay: y - 23, anchor: "middle" },
        { ax: x + 10, ay: y - 12, anchor: "start" },
        { ax: x - 10, ay: y - 12, anchor: "end" },
        { ax: x + 10, ay: y + 14, anchor: "start" },
        { ax: x - 10, ay: y + 14, anchor: "end" },
        { ax: x, ay: y - 36, anchor: "middle" },
        { ax: x, ay: y + 30, anchor: "middle" },
        { ax: x, ay: y + 43, anchor: "middle" }
      ];
      var chosen = null, chosenRect = null;
      for (var c = 0; c < cands.length; c++) {
        var cd = cands[c];
        var x0 = cd.anchor === "middle" ? cd.ax - w / 2 : (cd.anchor === "start" ? cd.ax : cd.ax - w);
        var rect = { x0: x0, x1: x0 + w, y0: cd.ay - 9.5, y1: cd.ay + 2.5 };
        if (!hits(rect)) { chosen = cd; chosenRect = rect; break; }
      }
      if (!chosen) {
        chosen = cands[0];
        chosenRect = { x0: chosen.ax - w / 2, x1: chosen.ax + w / 2, y0: chosen.ay - 9.5, y1: chosen.ay + 2.5 };
      }
      placed.push(chosenRect);
      labelsSvg += '<text x="' + chosen.ax.toFixed(1) + '" y="' + chosen.ay.toFixed(1) + '" text-anchor="' + chosen.anchor + '" class="curve-lbl hit">' + esc(text) + '</text>';
    }
    if (res.car.hasCar && res.car.ok) {
      if (res.car.prepay) placeLabel(1, "1월 연납 " + shortMan(res.car.janTotal));
      else { placeLabel(6, "6월 자동차세"); placeLabel(12, "12월 자동차세"); }
    }
    if (spMonth) placeLabel(spMonth, spMonth + "월 특별지출");

    /* x축 라벨 */
    var axis = "";
    for (i = 0; i < xMonths.length; i++) {
      var m = xMonths[i];
      axis += '<text x="' + X(m).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (m === 12 ? "end" : "middle") + '" class="curve-axis">' + m + '월</text>';
    }
    /* 0원 기준선 */
    var zeroLine = "";
    if (lo < 0) {
      zeroLine = '<line x1="' + L + '" y1="' + yZero.toFixed(1) + '" x2="' + (W - R) + '" y2="' + yZero.toFixed(1) + '" class="curve-zero"></line>' +
        '<text x="' + (L + 2) + '" y="' + (yZero - 4).toFixed(1) + '" class="curve-axis">0원</text>';
    }
    var endLabel = '<text x="' + endX.toFixed(1) + '" y="' + endY.toFixed(1) + '" text-anchor="start" class="curve-endlabel">' + esc(endText) + '</text>';

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="1월부터 12월까지 누적 저축액 곡선. 12월 누적 ' + esc(won(res.annualSavings)) + '">' +
      '<defs><linearGradient id="curveFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" style="stop-color:var(--accent-solid);stop-opacity:.30"></stop>' +
      '<stop offset="1" style="stop-color:var(--accent-solid);stop-opacity:.02"></stop>' +
      '</linearGradient></defs>' +
      zeroLine +
      '<path d="' + area + '" fill="url(#curveFill)"></path>' +
      '<path d="' + line + '" class="curve-line"></path>' +
      dots + labelsSvg + endLabel + axis +
      '</svg>';
    $("curveBox").innerHTML = svg;

    /* 이벤트 목록 */
    var hitsList = [];
    if (res.car.hasCar && res.car.ok) {
      if (res.car.prepay) {
        hitsList.push('<li><b>1월</b><span>자동차세 1월 연납 ' + esc(won(res.car.annual)) + ' — 정기분 ' + esc(won(res.car.regularTotal)) + ' 대비 ' + esc(won(res.car.saving)) + ' 절약</span></li>');
      } else {
        var s0 = res.car.schedule[0], s1 = res.car.schedule[1];
        hitsList.push('<li><b>6월</b><span>자동차세 정기분 1기 ' + esc(won(s0.amount)) + '</span></li>');
        hitsList.push('<li><b>12월</b><span>자동차세 정기분 2기 ' + esc(won(s1.amount)) + ' — 1월 연납이면 연 ' + esc(won(res.car.saving)) + ' 절약</span></li>');
      }
    }
    if (res.specialAnnual > 0) {
      hitsList.push('<li><b>' + res.specialMonth + '월</b><span>경조사·특별지출 ' + esc(won(res.specialAnnual)) + '</span></li>');
    }
    /* 누적 저축이 가장 낮은 달 */
    var lowMonth = 1;
    for (i = 2; i <= 12; i++) if (cum[i] < cum[lowMonth]) lowMonth = i;
    var lowReason = "";
    if (res.car.hasCar && res.car.ok) {
      for (i = 0; i < res.car.schedule.length; i++) {
        if (res.car.schedule[i].month === lowMonth) { lowReason = "자동차세 납부가 있는 달"; break; }
      }
    }
    if (spMonth === lowMonth) lowReason = (lowReason ? lowReason + "에 특별지출까지 겹친 달" : "특별지출이 있는 달");
    hitsList.push('<li><b>참고</b><span>누적 저축이 가장 적은 달은 ' + lowMonth + '월(' + esc(won(roundTo(cum[lowMonth]))) + ')' +
      (lowReason ? " — " + esc(lowReason) + "이에요." : " — 일시 지출 없이 매달 꾸준히 쌓여요.") + '</span></li>');
    $("hitsBox").innerHTML = hitsList.join("");

    /* 월별 표 (간단) */
    var tbl = "";
    for (i = 1; i <= 12; i++) {
      var mm = res.monthly.months[i - 1];
      tbl += "<li><span>" + i + "월</span><b>" + won(roundTo(mm.cum)) + "</b></li>";
    }
    $("monthList").innerHTML = tbl;
  }

  /* ---------------- 렌더: 절약 포인트 3줄 ---------------- */
  function buildTips(res) {
    var tips = [];
    var car = res.car;

    /* 1) 자동차세 */
    if (!car.hasCar) {
      tips.push("차량 없음 — 자동차세 0원이에요. 차량을 알아보는 중이라면 <a href=\"../car-tax-2027/\">2027 자동차세 계산기</a>에서 배기량·연식별 세액과 1월 연납 절약액을 미리 확인해 보세요.");
    } else if (!car.ok) {
      tips.push("배기량·등록 연도를 확인해 주세요 — 자동차세를 계산할 수 없어 이번 합계에서 0원으로 빠져 있어요.");
    } else if (car.prepay) {
      tips.push("자동차세 <b>1월 연납 적용 중</b> — 정기분 " + won(car.regularTotal) + " 대비 연 <b>" + won(car.saving) + " 절약</b>. 2027년 1월 연납 기한은 2월 1일(월)이에요.");
    } else {
      tips.push("자동차세를 <b>1월 연납</b>으로 바꾸면 연 <b>" + won(car.saving) + " 절약</b> — 정기분 " + won(car.regularTotal) + " → 연납 " + won(car.janTotal) + ". 2027년 1월 연납 기한은 2월 1일(월).");
    }

    /* 2) 고정비 비중 */
    if (res.totalNet <= 0) {
      tips.push("실수령액이 0원이라 고정비 비중을 진단할 수 없어요. 연봉을 입력해 주세요.");
    } else if (res.fixedRatio >= 70) {
      var cut10 = res.livingAnnual * 0.1;
      tips.push("고정비(주거·생활·차량)가 실수령의 <b>" + pct1(res.fixedRatio) + "</b>로 70%를 넘었어요. 월 생활비 " + won(res.livingMonthly) + " 중 10%(" + won(roundTo(cut10 / 12)) + ")만 줄여도 연 <b>" + won(roundTo(cut10)) + "</b>이 저축으로 돌아와요.");
    } else if (res.fixedRatio >= 50) {
      var excess = res.fixedCost - res.totalNet * 0.5;
      var newRate = (res.annualSavings + excess) / res.totalNet * 100;
      tips.push("고정비 비중 <b>" + pct1(res.fixedRatio) + "</b> — 50% 이하 안정권까지 연 <b>" + won(roundTo(excess, 10000)) + "</b>만 줄이면 저축률이 " + pct1(res.savingsRate) + " → " + pct1(newRate) + "로 올라가요.");
    } else {
      var emergency = res.totalExpense / 12 * 3;
      tips.push("고정비 비중 <b>" + pct1(res.fixedRatio) + "</b>로 50% 이하 안정권이에요. 저축률 " + pct1(res.savingsRate) + " — 비상금 3개월치(월 지출 × 3 ≈ <b>" + won(roundTo(emergency, 10000)) + "</b>)를 먼저 채우면 안심이에요.");
    }

    /* 3) 주거 비교 */
    var h = res.housing;
    if (h.mode === "rent") {
      if (h.monthly <= 0) {
        tips.push("주거비가 0원으로 잡혀 있어요 — 본가 거주라면 그대로 두고, 별도 주거비가 있다면 월세·관리비를 입력해 주세요.");
      } else {
        tips.push("월세+관리비는 월 <b>" + won(h.monthly) + "</b>(연 " + won(h.annual) + "). 같은 집의 전세대출 이자가 월 " + won(h.monthly) + "보다 적으면 전세가 유리해요(보증금·기회비용 제외 단순 비교) — <a href=\"../rent-calc/\">전세 vs 월세 계산기</a>에서 손익분기 월세를 확인하세요.");
      }
    } else {
      if (h.loan <= 0 || h.loanRate <= 0) {
        tips.push("전세대출 원금·금리를 넣으면 월 이자를 계산해 월세와 비교해 드려요. <a href=\"../rent-calc/\">전세 vs 월세 계산기</a>에서 손익분기 월세도 확인해 보세요.");
      } else {
        tips.push("전세대출 이자는 월 <b>" + won(roundTo(h.monthly)) + "</b>(연 " + won(h.annual) + "). 같은 집 월세+관리비가 월 " + won(roundTo(h.monthly)) + "보다 적으면 월세가 유리해요(기회비용 제외) — <a href=\"../rent-calc/\">전세 vs 월세 계산기</a>에서 전환율·갱신 5% 상한도 함께 확인하세요.");
      }
    }
    return tips;
  }

  function renderTips(res) {
    lastTips = buildTips(res);
    var html = "";
    for (var i = 0; i < lastTips.length; i++) html += "<li>" + lastTips[i] + "</li>";
    $("tipsList").innerHTML = html;
  }

  /* ---------------- 렌더: 상세 내역 ---------------- */
  function renderDetail(res) {
    var s = res.salary;
    var left = "" +
      row("월 급여 (세전)", won(s.grossMonthly)) +
      row("비과세 식대 (월)", won(s.nonTaxMonthly)) +
      row("국민연금 (월 5%)", won(s.pension)) +
      row("건강보험 (월 3.595%)", won(s.health)) +
      row("장기요양 (월)", won(s.ltc)) +
      row("고용보험 (월 1.0%)", won(s.emp)) +
      row("소득세 (월 · 부양 " + s.family + "명)", won(s.incomeTax)) +
      row("지방소득세 (월)", won(s.localTax)) +
      row("월 공제 합계", won(s.deduction)) +
      row("월 실수령액", won(s.netMonthly), "sum") +
      row("연 실수령액 (×12)", won(s.annualNet), "sum");
    $("detailLeft").innerHTML = left;

    var car = res.car;
    var right = "";
    right += row("부업 소득 (세전·연)", res.side.gross > 0 ? won(res.side.gross) : "없음");
    if (res.side.gross > 0) {
      right += row("부업 원천징수 (" + (res.side.rate * 100).toFixed(1) + "%)", won(res.side.tax));
      right += row("부업 세후 (연)", won(res.side.net));
    }
    if (res.housing.mode === "rent") {
      right += row("월세 + 관리비 (월)", won(res.housing.monthly));
      right += row("주거비 (연)", won(res.housing.annual));
    } else {
      right += row("전세대출 이자 (월)", won(roundTo(res.housing.monthly)));
      right += row("전세대출 이자 (연)", won(res.housing.annual));
    }
    if (car.hasCar && car.ok) {
      right += row("자동차세 정기분 (" + car.cc.toLocaleString() + "cc)", won(car.regularTotal));
      right += row("자동차세 1월 연납", won(car.janTotal));
      right += row(car.prepay ? "자동차세 적용액 (연납)" : "자동차세 적용액 (정기분)", won(car.annual), "sum");
      right += row("연납 절약액", won(car.saving));
    } else if (!car.ok) {
      right += row("자동차세", "입력 확인 필요");
    }
    right += row("월 고정 생활비 (월)", won(res.livingMonthly));
    right += row("생활비 (연)", won(res.livingAnnual));
    right += row("경조사·특별지출 (" + res.specialMonth + "월)", won(res.specialAnnual));
    $("detailRight").innerHTML = right;
  }
  function row(k, v, cls) {
    return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span>' + esc(k) + '</span><b>' + esc(v) + '</b></li>';
  }

  /* ---------------- 차량 실시간 안내 ---------------- */
  function renderCarLive(res) {
    var box = $("carLive");
    if (!res.input.hasCar) { box.hidden = true; return; }
    box.hidden = false;
    var c = res.car;
    if (!c.ok) {
      box.className = "form-error";
      box.textContent = c.errors.cc || c.errors.regYear || "배기량·등록 연도를 확인해 주세요.";
      $("ccInput").setAttribute("aria-invalid", c.errors.cc ? "true" : "false");
      $("regYearInput").setAttribute("aria-invalid", c.errors.regYear ? "true" : "false");
      return;
    }
    $("ccInput").setAttribute("aria-invalid", "false");
    $("regYearInput").setAttribute("aria-invalid", "false");
    box.className = "car-live";
    var reduc = c.isReduced ? ("차령 " + c.age + "년차 · " + Math.round(c.reductionRate * 100) + "% 경감 적용, ") : ("차령 " + c.age + "년차 · 경감 없음, ");
    box.innerHTML = "2027년 자동차세: 정기분 <b>" + won(c.regularTotal) + "</b> → 1월 연납 <b>" + won(c.janTotal) + "</b> (절약 " + won(c.saving) + ")<br>" +
      "<span>" + reduc + c.cc.toLocaleString() + "cc × " + c.rate + "원/cc = " + won(c.effective) + " + 지방교육세 30%</span>";
  }

  /* ---------------- 메인 렌더 ---------------- */
  function render() {
    lastResult = Core.calcAll(state);
    renderSummary(lastResult);
    renderDonut(lastResult);
    renderCurve(lastResult);
    renderTips(lastResult);
    renderDetail(lastResult);
    renderCarLive(lastResult);
  }

  function onInput() {
    syncFromInputs();
    setPressed("mealChips", "data-meal", String(state.mealMan));
    save();
    render();
  }

  /* ---------------- 요약 텍스트 복사 ---------------- */
  function stripTags(html) { return String(html).replace(/<[^>]+>/g, ""); }
  function buildSummaryText(res) {
    var lines = [];
    lines.push("[2027 연간 재무·세금 시뮬레이터 요약]");
    lines.push("· 세전 총수입: " + won(res.totalGross) + " (급여 " + won(res.salary.annualGross) + (res.side.gross > 0 ? " + 부업 " + won(res.side.gross) : "") + ")");
    lines.push("· 실수령 총액: " + won(res.totalNet) + " (월 급여 실수령 " + won(res.salary.netMonthly) + ")");
    lines.push("· 4대보험·세금: " + won(res.totalDeduction) + " (4대보험 " + won(res.salary.annualInsurance) + " + 세금 " + won(res.salary.annualTax + res.side.tax) + ")");
    lines.push("· 연간 총지출: " + won(res.totalExpense) + " (주거 " + won(res.housingAnnual) + " · 생활 " + won(res.livingAnnual) + " · 자동차세 " + won(res.carAnnual) + " · 특별지출 " + won(res.specialAnnual) + ")");
    lines.push("· 예상 연간 순저축: " + won(res.annualSavings) + (res.isDeficit ? " (적자 " + won(res.deficit) + ")" : ""));
    lines.push("· 월평균 저축: " + won(roundTo(res.monthlyAvgSavings)) + " · 저축률 " + pct1(res.savingsRate));
    lines.push("· 절약 포인트:");
    for (var i = 0; i < lastTips.length; i++) lines.push("  " + (i + 1) + ") " + stripTags(lastTips[i]));
    lines.push("※ 2027년 4대보험 요율·근로소득 간이세액표·지방세법 기준 참고용 추정치 · alzzatools.com/daily-pick-tools/annual-sim-2027/");
    return lines.join("\n");
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (done) done(ok);
  }
  function copySummary() {
    if (!lastResult) render();
    var text = buildSummaryText(lastResult);
    var finish = function (ok) { toast(ok ? "요약 텍스트를 복사했어요" : "복사에 실패했어요 — 길게 눌러 직접 복사해 주세요"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { finish(true); }, function () { fallbackCopy(text, finish); });
    } else {
      fallbackCopy(text, finish);
    }
    if (typeof gtag === "function") { try { gtag("event", "annual_sim_copy"); } catch (e) { /* noop */ } }
  }

  function resetAll() {
    state = clone(Core.DEFAULTS);
    clearSaved();
    writeInputs();
    render();
    toast("예시 기본값으로 초기화했어요");
  }

  function init() {
    var restored = load();
    writeInputs();
    if (restored) toast("저장해 둔 내 입력값을 불러왔어요");

    var ids = ["salaryInput", "mealInput", "rentInput", "maintInput", "loanInput", "loanRateInput", "ccInput", "regYearInput", "livingInput", "sideInput", "specialInput"];
    ids.forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", onInput);
    });
    $("prepayCheck").addEventListener("change", onInput);
    $("sideType").addEventListener("change", onInput);
    $("specialMonth").addEventListener("change", onInput);

    $("famMinus").addEventListener("click", function () {
      state.family = Math.max(1, (Number(state.family) || 1) - 1);
      $("famVal").textContent = state.family + "명";
      save(); render();
    });
    $("famPlus").addEventListener("click", function () {
      state.family = Math.min(6, (Number(state.family) || 1) + 1);
      $("famVal").textContent = state.family + "명";
      save(); render();
    });

    /* 비과세 식대 빠른 선택 */
    $("mealChips").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      var v = Number(b.getAttribute("data-meal")) || 0;
      $("mealInput").value = v;
      onInput();
    });

    /* 연봉 칩 */
    $("salaryChips").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      state.salaryMan = Number(b.getAttribute("data-v"));
      $("salaryInput").value = state.salaryMan;
      renderChips();
      save(); render();
    });

    /* 주거 모드 토글 */
    $("housingSeg").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      state.housingMode = b.getAttribute("hmode") === "jeonse" ? "jeonse" : "rent";
      setPressed("housingSeg", "hmode", state.housingMode);
      $("panelRent").hidden = state.housingMode !== "rent";
      $("panelJeonse").hidden = state.housingMode !== "jeonse";
      save(); render();
    });

    /* 차량 유무 토글 */
    $("carSeg").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!b) return;
      state.hasCar = b.getAttribute("hasCar") === "yes";
      setPressed("carSeg", "hasCar", state.hasCar ? "yes" : "no");
      $("panelCar").hidden = !state.hasCar;
      save(); render();
    });

    $("btnCopy").addEventListener("click", copySummary);
    $("btnReset").addEventListener("click", resetAll);

    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
