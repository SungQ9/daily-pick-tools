(function () {
  "use strict";

  var C = window.RentCore;

  var $ = function (id) { return document.getElementById(id); };
  var toastTimer = null;
  var lastCompare = null;
  var lastConvert = null;
  var lastRenewal = null;

  var state = {
    activeTab: "compare",
    cmode: "toMonthly",
    baseRate: C.BASE_RATE
  };

  /* ---------- 기본값 ---------- */

  var CONVERT_FIELDS = {
    toMonthly: ["cv-total", "cv-keep"],
    toDeposit: ["cv-cur-deposit", "cv-cur-rent", "cv-target-rent"],
    check: ["cv-conv-deposit", "cv-contract-rent"]
  };

  var CONVERT_DEFAULTS = {
    "cv-total": 300000000,
    "cv-keep": 100000000,
    "cv-cur-deposit": 0,
    "cv-cur-rent": 200000,
    "cv-target-rent": 0,
    "cv-conv-deposit": 30000000,
    "cv-contract-rent": 150000
  };

  var COMPARE_DEFAULTS = {
    "cmp-jd": 300000000,
    "cmp-ratio": "80",
    "cmp-loan-rate": "4.5",
    "cmp-dep-rate": "3.3",
    "cmp-md": 50000000,
    "cmp-rent": 800000,
    "cmp-maint": 0
  };

  var RENEWAL_DEFAULTS = {
    "rn-old-deposit": 300000000,
    "rn-old-rent": 0,
    "rn-new-deposit": 315000000,
    "rn-new-rent": 0
  };

  /* ---------- 도우미 ---------- */

  function addCommas(n) {
    var s = String(Math.round(Math.abs(n)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function digitsOf(str) {
    return String(str == null ? "" : str).replace(/[^0-9]/g, "");
  }

  function readMoney(id) {
    var raw = digitsOf($(id).value).slice(0, 11);
    var n = raw === "" ? 0 : parseInt(raw, 10);
    if (!isFinite(n)) n = 0;
    return Math.max(0, Math.min(n, C.MAX_AMOUNT));
  }

  function readNum(id) {
    var v = parseFloat(String($(id).value).replace(/[^0-9.]/g, ""));
    return isFinite(v) ? v : 0;
  }

  function pressedValue(containerId, attr) {
    var box = $(containerId);
    if (!box) return null;
    var btn = box.querySelector('button[aria-pressed="true"]');
    return btn ? btn.getAttribute(attr) : null;
  }

  function setPressed(containerId, attr, value) {
    var box = $(containerId);
    if (!box) return;
    var buttons = box.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute(attr) === String(value);
      buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function toast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  function copyText(text, okMsg) {
    var msg = okMsg || "요약을 복사했어요";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { toast(msg); },
        function () { fallbackCopy(text, msg); }
      );
    } else {
      fallbackCopy(text, msg);
    }
  }

  function fallbackCopy(text, msg) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      toast(ok ? msg : "복사에 실패했어요 — 길게 눌러 직접 복사해 주세요");
    } catch (err) {
      toast("복사에 실패했어요 — 길게 눌러 직접 복사해 주세요");
    }
  }

  /* ---------- 탭 ---------- */

  var tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
  var panels = {
    compare: $("panel-compare"),
    convert: $("panel-convert"),
    renewal: $("panel-renewal")
  };

  function activateTab(name, focus, writeHash) {
    if (!panels[name]) name = "compare";
    state.activeTab = name;
    tabs.forEach(function (btn) {
      var on = btn.getAttribute("data-tab") === name;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
      if (on && focus) btn.focus();
    });
    Object.keys(panels).forEach(function (k) { panels[k].hidden = (k !== name); });
    if ($("rateBar")) $("rateBar").hidden = (name === "compare");
    if (writeHash) {
      try {
        if (history.replaceState) history.replaceState(null, "", "#" + name);
      } catch (err) { /* noop */ }
    }
  }

  tabs.forEach(function (btn, idx) {
    btn.addEventListener("click", function () {
      activateTab(btn.getAttribute("data-tab"), false, true);
    });
    btn.addEventListener("keydown", function (e) {
      var dir = e.key === "ArrowRight" ? 1 : (e.key === "ArrowLeft" ? -1 : 0);
      if (!dir) return;
      e.preventDefault();
      var next = tabs[(idx + dir + tabs.length) % tabs.length];
      activateTab(next.getAttribute("data-tab"), true, true);
    });
  });

  window.addEventListener("hashchange", function () {
    var h = (location.hash || "").replace("#", "");
    if (panels[h] && h !== state.activeTab) activateTab(h, false, false);
  });

  /* ---------- 입력 포맷 ---------- */

  function formatMoneyInput(input) {
    var old = input.value;
    var caret = input.selectionStart == null ? old.length : input.selectionStart;
    var digitsBefore = old.slice(0, caret).replace(/[^0-9]/g, "").length;
    var raw = old.replace(/[^0-9]/g, "").slice(0, 11);
    if (raw === "") {
      input.value = "";
      return;
    }
    var val = addCommas(parseInt(raw, 10));
    input.value = val;
    if (document.activeElement === input && input.setSelectionRange) {
      var pos = 0, count = 0;
      while (pos < val.length && count < digitsBefore) {
        var ch = val.charAt(pos);
        if (ch >= "0" && ch <= "9") count++;
        pos++;
      }
      try { input.setSelectionRange(pos, pos); } catch (err) { /* noop */ }
    }
  }

  function bindMoney(id, onChange) {
    var el = $(id);
    if (!el) return;
    el.addEventListener("input", function () {
      formatMoneyInput(el);
      onChange();
    });
    el.addEventListener("blur", function () {
      if (el.value === "") el.value = "0";
      else formatMoneyInput(el);
      onChange();
    });
  }

  function bindRate(id, max, onChange) {
    var el = $(id);
    if (!el) return;
    el.addEventListener("input", function () {
      var v = el.value.replace(/[^0-9.]/g, "");
      var parts = v.split(".");
      if (parts.length > 2) v = parts[0] + "." + parts.slice(1).join("");
      if (v.length > 6) v = v.slice(0, 6);
      el.value = v;
      onChange();
    });
    el.addEventListener("blur", function () {
      var n = parseFloat(el.value);
      if (!isFinite(n)) n = 0;
      if (n < 0) n = 0;
      if (n > max) n = max;
      el.value = String(Math.round(n * 100) / 100);
      onChange();
    });
  }

  function bindChips() {
    var groups = document.querySelectorAll("[data-chips]");
    Array.prototype.forEach.call(groups, function (group) {
      var target = $(group.getAttribute("data-chips"));
      if (!target) return;
      group.addEventListener("click", function (e) {
        var btn = e.target && e.target.closest ? e.target.closest(".chip") : null;
        if (!btn || !target) return;
        target.value = addCommas(Number(btn.getAttribute("data-value")));
        target.dispatchEvent(new Event("input", { bubbles: true }));
        target.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });
  }

  /* ---------- 기준금리 바 ---------- */

  function renderRateBar() {
    var b = C.normalizeBaseRate(readNum("baseRate"));
    state.baseRate = b;
    var cap = C.getCapRate(b);
    var fixed = C.isCapFixed(b);
    $("capRateOut").textContent = "연 " + C.formatPct(cap) + (fixed ? " (연 10% 고정 상한)" : "");
    var note = $("capRateNote");
    if (fixed) {
      note.textContent = "기준금리 " + b + "% + 연 2.0%p가 연 10%를 넘어, 시행령상 고정 상한 연 10%가 적용돼요.";
      note.classList.add("warn");
    } else {
      note.textContent = "연 10%와 한국은행 기준금리 + 연 2.0%p 중 낮은 비율 · 기준금리 " + b + "%" + (b === C.BASE_RATE ? " (2026-11-26 시행)" : " (직접 입력)");
      note.classList.remove("warn");
    }
  }

  /* ---------- TAB 1: 전세 vs 월세 ---------- */

  function calcCompare() {
    var params = {
      jeonseDeposit: readMoney("cmp-jd"),
      loanRatio: readNum("cmp-ratio"),
      loanRate: readNum("cmp-loan-rate"),
      depositRate: readNum("cmp-dep-rate"),
      taxAfter: $("cmp-tax").checked,
      monthlyDeposit: readMoney("cmp-md"),
      monthlyRent: readMoney("cmp-rent"),
      maintDiff: readMoney("cmp-maint"),
      years: parseInt(pressedValue("cmp-years", "data-years"), 10) || 2
    };
    var r = C.compareJeonseMonthly(params);
    lastCompare = r;
    renderCompare(r);
    return r;
  }

  function renderCompare(r) {
    var p = r.inputs;
    var big = $("cmp-big");
    var kicker = $("cmp-kicker");
    var subline = $("cmp-subline");

    kicker.textContent = "월 실질 주거비 차이 · " + p.years + "년 거주";
    big.className = "big";
    if (r.winner === "tie") {
      big.textContent = "월 비용이 비슷해요";
      subline.innerHTML = "월 차이 <b>0원</b> · 전세 " + C.formatWon(r.jeonseMonthly) + " / 월세 " + C.formatWon(r.wolseMonthly);
    } else if (r.winner === "jeonse") {
      big.textContent = "전세가 유리";
      subline.innerHTML = "월세보다 월 <b>" + C.formatWon(-r.diffMonthly) + "</b> 적어요 · 전세 " + C.formatWon(r.jeonseMonthly) + " / 월세 " + C.formatWon(r.wolseMonthly);
    } else {
      big.textContent = "월세가 유리";
      subline.innerHTML = "전세보다 월 <b>" + C.formatWon(r.diffMonthly) + "</b> 적어요 · 전세 " + C.formatWon(r.jeonseMonthly) + " / 월세 " + C.formatWon(r.wolseMonthly);
    }

    $("cmp-stat-jeonse").textContent = C.formatWon(r.jeonseMonthly);
    $("cmp-stat-wolse").textContent = C.formatWon(r.wolseMonthly);
    $("cmp-stat-breakeven").textContent = r.breakevenRent < 0 ? "0원 미만" : C.formatWon(r.breakevenRent);

    $("cmp-cash-label").textContent = p.years + "년 총 현금 유출 차이";
    var cashEl = $("cmp-stat-cash");
    if (r.cashDiff > 0) cashEl.textContent = "월세가 " + C.formatWon(r.cashDiff) + " 적음";
    else if (r.cashDiff < 0) cashEl.textContent = "전세가 " + C.formatWon(-r.cashDiff) + " 적음";
    else cashEl.textContent = "0원 (같음)";

    /* 손익분기 안내 */
    var call = $("cmp-callout");
    call.className = "callout info";
    if (r.breakevenRent < 0) {
      call.innerHTML = "<b>손익분기 월세가 0원 미만이에요.</b> 월세가 0원이어도 전세가 월 " +
        C.formatWon(Math.abs(r.diffMonthly)) + " 유리해요. 월세 보증금 기회비용과 관리비 차이가 전세 비용보다 커서 그래요.";
    } else {
      var gap = r.breakevenRent - r.wolseRent;
      var tail;
      if (gap > 0) tail = "지금 월세 " + C.formatWon(r.wolseRent) + "은 손익분기보다 " + C.formatWon(gap) + " 낮아 <b>월세가 유리</b>해요.";
      else if (gap < 0) tail = "지금 월세 " + C.formatWon(r.wolseRent) + "은 손익분기보다 " + C.formatWon(-gap) + " 높아 <b>전세가 유리</b>해요.";
      else tail = "지금 월세 " + C.formatWon(r.wolseRent) + "은 손익분기와 같아요.";
      call.innerHTML = "현재 조건에서 월세가 <b>" + C.formatWon(r.breakevenRent) + " 이하</b>면 월세가 유리하고, 그보다 많으면 전세가 유리해요. " + tail;
    }

    /* 항목별 비교표 */
    var rows = [
      { label: "보증금", a: C.formatWon(p.jeonseDeposit), b: C.formatWon(p.monthlyDeposit) },
      { label: "전세대출", a: p.loanRatio > 0 ? C.formatWon(r.loan) + " (" + p.loanRatio + "%)" : "없음", b: "-" },
      { label: "월 전세대출 이자", a: C.formatWon(r.loanInterest), b: "-" },
      { label: "월 기회비용 (연 " + C.formatPct(r.effectiveDepositRate) + ")", a: C.formatWon(r.ownCost), b: C.formatWon(r.wolseDepositCost) },
      { label: "월세", a: "-", b: C.formatWon(r.wolseRent) },
      { label: "관리비 차이", a: "-", b: C.formatWon(r.wolseMaint) },
      { label: "월 실질 주거비", a: C.formatWon(r.jeonseMonthly), b: C.formatWon(r.wolseMonthly), total: true },
      { label: p.years + "년 총 현금 유출", a: C.formatWon(r.jeonseCash), b: C.formatWon(r.wolseCash) },
      { label: p.years + "년 총 실질 비용", a: C.formatWon(r.jeonseReal), b: C.formatWon(r.wolseReal) }
    ];
    var html = "";
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      html += '<tr' + (row.total ? ' class="total-row"' : "") + '>'
        + '<td class="name">' + row.label + '</td>'
        + '<td class="num' + (row.total ? " total" : "") + '">' + row.a + '</td>'
        + '<td class="num' + (row.total ? " total" : "") + '">' + row.b + '</td>'
        + '</tr>';
    }
    $("cmp-tbody").innerHTML = html;

    var basis = "기회비용은 예·적금 연 " + p.depositRate + "%";
    if (p.taxAfter) basis += "에서 이자소득세·지방소득세 15.4%를 뺀 연 " + C.formatPct(r.effectiveDepositRate) + "를 적용했어요.";
    else basis += "를 그대로 적용했어요.";
    basis += " 보증금은 돌려받는 돈이라 총 현금 유출에서 뺐고, 전세대출 이자와 월세·관리비 차이만 셌어요. 모든 금액은 원 단위 반올림 · 2026-12-24 기준 · 참고용";
    $("cmp-basis").textContent = basis;
  }

  /* ---------- TAB 2: 법정 전환율 ---------- */

  function calcConvert() {
    var base = C.normalizeBaseRate(readNum("baseRate"));
    var r;
    if (state.cmode === "toMonthly") {
      r = C.convertDepositToMonthly({
        totalDeposit: readMoney("cv-total"),
        keepDeposit: readMoney("cv-keep"),
        baseRate: base
      });
      var prev = $("cv-converted-preview");
      if (r.valid) prev.textContent = "월세로 전환되는 보증금 " + C.formatWon(r.convertedDeposit) + " (" + C.formatWon(r.totalDeposit) + " − " + C.formatWon(r.keepDeposit) + ")";
      else prev.textContent = "월세로 전환되는 보증금이 없어요. 남길 보증금을 전세 보증금보다 작게 입력하세요.";
      renderConvertToMonthly(r);
    } else if (state.cmode === "toDeposit") {
      r = C.convertMonthlyToDeposit({
        currentDeposit: readMoney("cv-cur-deposit"),
        currentRent: readMoney("cv-cur-rent"),
        targetRent: readMoney("cv-target-rent"),
        baseRate: base
      });
      var prev2 = $("cv-reduced-preview");
      if (r.valid) prev2.textContent = "줄어드는 월세 " + C.formatWon(r.reducedRent) + " (연 " + C.formatWon(r.annualRentReduced) + ")";
      else prev2.textContent = "줄어드는 월세가 없어요. 목표 월세를 현재 월세보다 낮게 입력하세요.";
      renderConvertToDeposit(r);
    } else {
      r = C.checkConversionRate({
        convertedDeposit: readMoney("cv-conv-deposit"),
        monthlyRent: readMoney("cv-contract-rent"),
        baseRate: base
      });
      renderConvertCheck(r);
    }
    lastConvert = r;
    return r;
  }

  function setStat(prefix, idx, label, value) {
    $(prefix + "-stat" + idx + "-label").textContent = label;
    $(prefix + "-stat" + idx).textContent = value;
  }

  function renderConvertToMonthly(r) {
    var big = $("cv-big");
    big.className = "big";
    $("cv-kicker").textContent = "법정 상한 월세 · 연 " + C.formatPct(r.capRate) + " (기준금리 " + r.baseRate + "% + 2.0%p)";
    if (r.valid) {
      big.textContent = C.formatWon(r.monthlyCap);
      $("cv-subline").innerHTML = "전환 대상 보증금 <b>" + C.formatWon(r.convertedDeposit) + "</b> × 연 " + C.formatPct(r.capRate) + " ÷ 12 · 월세는 이 금액을 넘을 수 없어요";
    } else {
      big.textContent = "—";
      $("cv-subline").textContent = "남길 보증금을 전세 보증금보다 작게 입력하세요.";
    }
    setStat("cv", 1, "전환 대상 보증금", C.formatWon(r.convertedDeposit));
    setStat("cv", 2, "연간 상한 월세", C.formatWon(r.annualCap));
    setStat("cv", 3, "상한의 90%", C.formatWon(r.monthlyAt90));
    setStat("cv", 4, "상한의 80%", C.formatWon(r.monthlyAt80));
    var call = $("cv-callout");
    call.className = "callout info";
    call.innerHTML = "<b>법정 상한은 '최대'예요.</b> 임대인·임차인이 합의하면 이보다 낮은 월세로 정할 수 있어요. 상한을 넘는 약정은 임차인에게 불리한 부분이 효력이 없고(제10조), 초과 지급분은 반환을 청구할 수 있어요(제10조의2).";
    $("cv-basis").textContent = "법정 상한 전환율 = min(연 10%, 기준금리 " + r.baseRate + "% + 연 2.0%p) = 연 " + C.formatPct(r.capRate) + " · 월세 상한 = 전환되는 보증금 × 상한 ÷ 12 · 2026-12-24 확인 기준 · 참고용";
  }

  function renderConvertToDeposit(r) {
    var big = $("cv-big");
    big.className = "big";
    $("cv-kicker").textContent = "필요한 보증금 증액 · 연 " + C.formatPct(r.capRate) + " 환산";
    if (r.valid) {
      big.textContent = "+" + C.formatWon(r.increaseDeposit);
      $("cv-subline").innerHTML = "월세 <b>" + C.formatWon(r.reducedRent) + "</b>을 보증금으로 전환 · 변경 후 보증금 " + C.formatWon(r.newDeposit);
    } else {
      big.textContent = "—";
      $("cv-subline").textContent = "목표 월세를 현재 월세보다 낮게 입력하세요.";
    }
    setStat("cv", 1, "현재 보증금", C.formatWon(r.currentDeposit));
    setStat("cv", 2, "줄어드는 월세", C.formatWon(r.reducedRent));
    setStat("cv", 3, "변경 후 보증금", C.formatWon(r.newDeposit));
    setStat("cv", 4, "연간 월세 감소", C.formatWon(r.annualRentReduced));
    var call = $("cv-callout");
    call.className = "callout info";
    call.innerHTML = "<b>참고 환산액이에요.</b> 제7조의2는 보증금을 월세로 바꿀 때의 상한을 정한 조문이라, 월세→보증금 환산은 같은 법정 비율을 적용한 참고값이에요. 실제 조건은 임대인과 합의로 정해요.";
    $("cv-basis").textContent = "필요 보증금 증액 = 줄어드는 월세 × 12 ÷ 연 " + C.formatPct(r.capRate) + " (기준금리 " + r.baseRate + "% + 연 2.0%p) · 2026-12-24 확인 기준 · 참고용";
  }

  function renderConvertCheck(r) {
    var big = $("cv-big");
    var call = $("cv-callout");
    if (!r.valid) {
      big.className = "big";
      big.textContent = "—";
      $("cv-kicker").textContent = "현재 계약 전환율 판정 · 연 " + C.formatPct(r.capRate) + " 기준";
      $("cv-subline").textContent = "월세로 전환된 보증금을 입력하세요.";
      setStat("cv", 1, "법정 상한 월세", "—");
      setStat("cv", 2, "적용 전환율", "—");
      setStat("cv", 3, "월 초과 차임", "—");
      setStat("cv", 4, "1년 누적 초과분", "—");
      call.className = "callout info";
      call.innerHTML = "월세로 전환된 보증금과 현재 월세를 넣으면 적용 전환율이 법정 상한(연 " + C.formatPct(r.capRate) + ")을 넘는지 판정해 드려요.";
      $("cv-basis").textContent = "적용 전환율 = 월세 × 12 ÷ 전환된 보증금 × 100 · 법정 상한 = min(연 10%, 기준금리 " + r.baseRate + "% + 연 2.0%p) = 연 " + C.formatPct(r.capRate);
      return;
    }
    if (r.status === "over") {
      big.className = "big bad";
      $("cv-kicker").textContent = "적용 전환율 · 법정 상한 초과 (상한 연 " + C.formatPct(r.capRate) + ")";
      big.textContent = C.formatPct(r.rate);
      $("cv-subline").innerHTML = "법정 상한보다 <b>" + C.formatPct(r.rateGapPct) + "p</b> 높아요 · 월 <b>" + C.formatWon(r.overMonthly) + "</b> 초과 (1년 " + C.formatWon(r.overYearly) + ")";
      setStat("cv", 1, "법정 상한 월세", C.formatWon(r.monthlyCap));
      setStat("cv", 2, "월 초과 차임", C.formatWon(r.overMonthly));
      setStat("cv", 3, "1년 누적 초과분", C.formatWon(r.overYearly));
      setStat("cv", 4, "상한 대비", C.formatPct(r.capRatioPct));
      call.className = "callout bad";
      call.innerHTML = "<b>초과분 반환청구가 가능해요.</b> 제10조의2에 따라 법정 산정률을 넘겨 지급한 차임은 반환을 청구할 수 있고, 제10조에 따라 임차인에게 불리한 약정은 효력이 없어요. 계약서·납부 내역을 확인하고 주택임대차분쟁조정위원회(1644-5599) 상담이나 법률 상담을 받아 보세요.";
    } else {
      big.className = "big good";
      $("cv-kicker").textContent = "적용 전환율 · 법정 상한 이내 (상한 연 " + C.formatPct(r.capRate) + ")";
      big.textContent = C.formatPct(r.rate);
      $("cv-subline").innerHTML = "법정 상한 이내 · 월 <b>" + C.formatWon(r.headroomMonthly) + "</b> 여유 (월 상한 " + C.formatWon(r.monthlyCap) + ")";
      setStat("cv", 1, "법정 상한 월세", C.formatWon(r.monthlyCap));
      setStat("cv", 2, "월 여유 한도", C.formatWon(r.headroomMonthly));
      setStat("cv", 3, "1년 기준 여유", C.formatWon(r.headroomYearly));
      setStat("cv", 4, "상한 대비", C.formatPct(r.capRatioPct));
      call.className = "callout good";
      call.innerHTML = "<b>법정 상한 이내예요.</b> 상한은 최대치이므로 실제 전환율은 당사자 합의로 더 낮게 정할 수 있어요. 계약서에 전환되는 보증금과 월세를 정확히 적어 두세요.";
    }
    $("cv-basis").textContent = "적용 전환율 = 월세 × 12 ÷ 월세로 전환된 보증금 × 100 · 법정 상한 = min(연 10%, 기준금리 " + r.baseRate + "% + 연 2.0%p) = 연 " + C.formatPct(r.capRate) + " · 2026-12-24 확인 기준 · 참고용";
  }

  /* ---------- TAB 3: 계약갱신 5% 상한 ---------- */

  function calcRenewal() {
    var r = C.calcRenewal({
      baseRate: C.normalizeBaseRate(readNum("baseRate")),
      oldDeposit: readMoney("rn-old-deposit"),
      oldRent: readMoney("rn-old-rent"),
      newDeposit: readMoney("rn-new-deposit"),
      newRent: readMoney("rn-new-rent")
    });
    lastRenewal = r;
    renderRenewal(r);
    return r;
  }

  function renderRenewal(r) {
    var p = r.inputs;
    var big = $("rn-big");
    var call = $("rn-callout");
    $("rn-kicker").textContent = "갱신 5% 상한 판정 · 환산 전환율 연 " + C.formatPct(r.capRate);

    if (!r.valid) {
      big.className = "big";
      big.textContent = "—";
      $("rn-subline").textContent = "변경 전 보증금 또는 월세를 입력하세요.";
      $("rn-stat-max").textContent = "—";
      $("rn-gap-label").textContent = "남은 한도";
      $("rn-stat-gap").textContent = "—";
      $("rn-stat-old").textContent = "—";
      $("rn-stat-new").textContent = "—";
      $("rn-limit-dep").textContent = "—";
      $("rn-limit-dep-inc").textContent = "—";
      $("rn-limit-rent").textContent = "—";
      $("rn-limit-rent-inc").textContent = "—";
      call.className = "callout info";
      call.innerHTML = "변경 전 보증금과 월세를 넣으면 환산보증금 기준 5% 상한 안인지 판정해 드려요.";
      $("rn-basis").textContent = "환산보증금 = 보증금 + 월세 × 12 ÷ 연 " + C.formatPct(r.capRate) + " · 2026-12-24 확인 기준 · 참고용";
      return;
    }

    if (r.status === "over") {
      big.className = "big bad";
      big.textContent = "5% 상한 초과";
      $("rn-subline").innerHTML = "인상률 <b>" + C.formatPct(r.increaseRate) + "</b> (" + C.formatWon(r.increaseAmount) + " 증가) · 환산보증금 " + C.formatWon(r.oldStand) + " → " + C.formatWon(r.newStand) + " · 최대 " + C.formatWon(r.maxStand);
      $("rn-gap-label").textContent = "상한 초과 금액";
      $("rn-stat-gap").textContent = C.formatWon(r.overAmount);
      call.className = "callout bad";
      call.innerHTML = "<b>5% 상한을 " + C.formatWon(r.overAmount) + " 초과했어요.</b> 초과 부분은 효력이 없고(제10조), 초과 지급분은 반환을 청구할 수 있어요(제10조의2). 최대 한도(환산보증금 " + C.formatWon(r.maxStand) + ") 안으로 조정을 요청하거나 주택임대차분쟁조정위원회(1644-5599) 상담을 받아 보세요.";
    } else {
      big.className = "big good";
      big.textContent = r.increaseAmount < 0 ? "5% 상한 이내 (인하)" : "5% 상한 이내";
      var rateTxt = r.increaseAmount < 0 ? "인하율 " + C.formatPct(-r.increaseRate) : "인상률 " + C.formatPct(r.increaseRate);
      var amtTxt = r.increaseAmount < 0 ? C.formatWon(-r.increaseAmount) + " 감소" : C.formatWon(r.increaseAmount) + " 증가";
      $("rn-subline").innerHTML = rateTxt + " <b>(" + amtTxt + ")</b> · 환산보증금 " + C.formatWon(r.oldStand) + " → " + C.formatWon(r.newStand) + " · 최대 " + C.formatWon(r.maxStand);
      $("rn-gap-label").textContent = "남은 한도";
      $("rn-stat-gap").textContent = C.formatWon(r.headroomAmount);
      call.className = "callout good";
      call.innerHTML = "<b>5% 상한 이내예요.</b> 최대 인상 가능 금액은 " + C.formatWon(r.maxIncrease) + "이고, 남은 한도는 " + C.formatWon(r.headroomAmount) + "이에요. 증액 후 1년 이내에는 다시 증액을 청구할 수 없어요(제7조).";
    }

    $("rn-stat-max").textContent = C.formatWon(r.maxIncrease);
    $("rn-stat-old").textContent = C.formatWon(r.oldStand);
    $("rn-stat-new").textContent = C.formatWon(r.newStand);

    $("rn-limit-dep").textContent = "최대 " + C.formatWon(r.maxDepositOnly);
    $("rn-limit-dep-inc").textContent = "인상 +" + C.formatWon(r.maxDepositIncrease);
    $("rn-limit-rent").textContent = "최대 " + C.formatWon(r.maxRentOnly);
    $("rn-limit-rent-inc").textContent = "인상 +" + C.formatWon(r.maxRentIncrease);

    $("rn-basis").textContent = "환산보증금 = 보증금 + 월세 × 12 ÷ 연 " + C.formatPct(r.capRate) + " (기준금리 " + r.baseRate + "% + 연 2.0%p) · 인상률 = (변경 후 환산보증금 − 변경 전 환산보증금) ÷ 변경 전 환산보증금 × 100 · 2026-12-24 확인 기준 · 참고용";
  }

  /* ---------- 초기화·버튼 ---------- */

  function setMoneyField(id, n) {
    var el = $(id);
    if (el) el.value = addCommas(n);
  }

  function resetCompare() {
    setMoneyField("cmp-jd", COMPARE_DEFAULTS["cmp-jd"]);
    $("cmp-ratio").value = COMPARE_DEFAULTS["cmp-ratio"];
    $("cmp-loan-rate").value = COMPARE_DEFAULTS["cmp-loan-rate"];
    $("cmp-dep-rate").value = COMPARE_DEFAULTS["cmp-dep-rate"];
    $("cmp-tax").checked = true;
    setMoneyField("cmp-md", COMPARE_DEFAULTS["cmp-md"]);
    setMoneyField("cmp-rent", COMPARE_DEFAULTS["cmp-rent"]);
    setMoneyField("cmp-maint", COMPARE_DEFAULTS["cmp-maint"]);
    setPressed("cmp-years", "data-years", 2);
    calcCompare();
    toast("기본값으로 되돌렸어요");
  }

  function resetConvert() {
    Object.keys(CONVERT_FIELDS).forEach(function (mode) {
      CONVERT_FIELDS[mode].forEach(function (id) {
        setMoneyField(id, CONVERT_DEFAULTS[id]);
      });
    });
    calcConvert();
    toast("기본값으로 되돌렸어요");
  }

  function resetRenewal() {
    Object.keys(RENEWAL_DEFAULTS).forEach(function (id) {
      setMoneyField(id, RENEWAL_DEFAULTS[id]);
    });
    calcRenewal();
    toast("기본값으로 되돌렸어요");
  }

  function setConvertMode(mode) {
    if (!C.CONVERT_MODES || C.CONVERT_MODES.indexOf(mode) < 0) mode = "toMonthly";
    state.cmode = mode;
    setPressed("cv-mode", "data-cmode", mode);
    Object.keys(CONVERT_FIELDS).forEach(function (k) {
      var box = $("cv-fields-" + k);
      if (box) box.hidden = (k !== mode);
    });
    calcConvert();
  }

  function bindAll() {
    /* 1번 탭 */
    ["cmp-jd", "cmp-md", "cmp-rent", "cmp-maint"].forEach(function (id) { bindMoney(id, calcCompare); });
    bindRate("cmp-ratio", 100, calcCompare);
    bindRate("cmp-loan-rate", 30, calcCompare);
    bindRate("cmp-dep-rate", 20, calcCompare);
    $("cmp-tax").addEventListener("change", calcCompare);
    $("cmp-years").addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("button[data-years]") : null;
      if (!btn) return;
      setPressed("cmp-years", "data-years", btn.getAttribute("data-years"));
      calcCompare();
    });
    $("cmp-copy").addEventListener("click", function () {
      if (!lastCompare) calcCompare();
      copyText(C.buildCompareText(lastCompare), "비교 요약을 복사했어요 — 카톡·커뮤니티에 붙여넣으세요");
    });
    $("cmp-reset").addEventListener("click", resetCompare);

    /* 2번 탭 */
    ["cv-total", "cv-keep", "cv-cur-deposit", "cv-cur-rent", "cv-target-rent", "cv-conv-deposit", "cv-contract-rent"].forEach(function (id) {
      bindMoney(id, calcConvert);
    });
    $("cv-mode").addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("button[data-cmode]") : null;
      if (!btn) return;
      setConvertMode(btn.getAttribute("data-cmode"));
    });
    $("cv-copy").addEventListener("click", function () {
      if (!lastConvert) calcConvert();
      copyText(C.buildConversionText(lastConvert), "전환 계산 요약을 복사했어요");
    });
    $("cv-reset").addEventListener("click", resetConvert);

    /* 3번 탭 */
    ["rn-old-deposit", "rn-old-rent", "rn-new-deposit", "rn-new-rent"].forEach(function (id) {
      bindMoney(id, calcRenewal);
    });
    $("rn-same").addEventListener("click", function () {
      setMoneyField("rn-new-deposit", readMoney("rn-old-deposit"));
      setMoneyField("rn-new-rent", readMoney("rn-old-rent"));
      calcRenewal();
      toast("변경 전 조건과 똑같이 맞췄어요");
    });
    $("rn-max").addEventListener("click", function () {
      var r = calcRenewal();
      if (!r.valid) {
        toast("변경 전 보증금을 먼저 입력하세요");
        return;
      }
      var oldRent = readMoney("rn-old-rent");
      setMoneyField("rn-new-rent", oldRent);
      setMoneyField("rn-new-deposit", r.maxDepositOnly);
      calcRenewal();
      toast("보증금만 5% 상한까지 올린 조건을 넣었어요");
    });
    $("rn-copy").addEventListener("click", function () {
      if (!lastRenewal) calcRenewal();
      copyText(C.buildRenewalText(lastRenewal), "갱신 상한 요약을 복사했어요");
    });
    $("rn-reset").addEventListener("click", resetRenewal);

    /* 기준금리 */
    bindRate("baseRate", C.MAX_BASE_RATE, function () {
      renderRateBar();
      calcConvert();
      calcRenewal();
    });
    $("rateReset").addEventListener("click", function () {
      $("baseRate").value = String(C.BASE_RATE);
      renderRateBar();
      calcConvert();
      calcRenewal();
      toast("기준금리를 3.25%로 되돌렸어요");
    });
  }

  /* ---------- 시작 ---------- */

  function init() {
    bindAll();
    bindChips();
    renderRateBar();
    var h = (location.hash || "").replace("#", "");
    activateTab(panels[h] ? h : "compare", false, false);
    setConvertMode("toMonthly");
    calcCompare();
    calcConvert();
    calcRenewal();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
