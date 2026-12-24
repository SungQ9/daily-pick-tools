/*!
 * car-tax-2027 app.js — 화면 렌더링·이벤트
 * 순수 로직·검증·계산은 core.js(CarTax2027Core)에 있다. 서버 통신 없음 · 저장 없음.
 */
(function () {
  "use strict";

  var Core = window.CarTax2027Core;
  if (!Core) return;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var state = {
    type: "ice",
    cc: "1998",
    regYear: "2027",
    result: null,
    refundStage: "jan",
    lastValid: null
  };

  var toastTimer = null;

  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      function fallback() {
        try {
          var ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.top = "-1000px";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          var ok = document.execCommand("copy");
          document.body.removeChild(ta);
          resolve(!!ok);
        } catch (e) {
          resolve(false);
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, fallback);
      } else {
        fallback();
      }
    });
  }

  /* ====================== 컨트롤 생성 ====================== */
  function buildPresets() {
    var wrap = $("ccPresets");
    wrap.innerHTML = "";
    Core.PRESETS.forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.setAttribute("data-cc", String(p.cc));
      b.setAttribute("aria-pressed", "false");
      b.textContent = p.label;
      b.addEventListener("click", function () {
        $("ccInput").value = String(p.cc);
        state.cc = String(p.cc);
        recalc();
      });
      wrap.appendChild(b);
    });
  }

  function buildRegYears() {
    var sel = $("regYear");
    sel.innerHTML = "";
    for (var y = Core.REG_YEAR_MAX; y >= 1990; y--) {
      var age = Core.carAge(y);
      var opt = document.createElement("option");
      opt.value = String(y);
      var red = Core.reductionRate(age);
      var redText = red > 0 ? " · 경감 " + Math.round(red * 100) + "%" : "";
      opt.textContent = y + "년 (" + age + "년차" + redText + ")";
      sel.appendChild(opt);
    }
    var old = document.createElement("option");
    old.value = "1985";
    old.textContent = "1990년 이전 (12년차 이상 · 경감 50%)";
    sel.appendChild(old);
    sel.value = state.regYear;
  }

  /* ====================== 결과 렌더 ====================== */
  function renderResult(result) {
    var v = result.vehicle;
    var jan = result.map.jan;
    var reg = result.map.regular;

    var desc;
    if (v.type === "ev") {
      desc = "전기차·수소차 · 정액 100,000원";
    } else {
      desc = Core.formatNumber(v.cc) + "cc · " + v.regYear + "년 등록(" + v.age + "년차)";
    }
    $("resKicker").textContent = "2027년 1월 연납 시 절약 예상 · " + desc;
    $("resBig").textContent = Core.formatKRW(jan.saving);
    $("resSubline").textContent = "정기분 " + Core.formatKRW(reg.total) + " → 1월 연납 " + Core.formatKRW(jan.total) +
      " (본세 " + Core.formatKRW(jan.body) + " + 지방교육세 " + Core.formatKRW(jan.edu) + ") · 실효 공제율 " + jan.rateText;

    $("statBase").textContent = Core.formatKRW(reg.body);
    $("statEdu").textContent = Core.formatKRW(reg.edu);
    $("statRegular").textContent = Core.formatKRW(reg.total);
    if (v.type === "ev") {
      $("statAgeLabel").textContent = "차령 경감 (전기차 제외)";
      $("statAge").textContent = "0% · 정액";
    } else if (v.age < 3) {
      $("statAgeLabel").textContent = "차령 경감 (" + v.age + "년차)";
      $("statAge").textContent = "0%";
    } else {
      $("statAgeLabel").textContent = "차령 경감 (" + v.age + "년차)";
      $("statAge").textContent = Math.round(v.reductionRate * 100) + "%";
    }

    // 연납 안내(경고 박스)
    var noteHtml = "";
    noteHtml += "<b>마감 안내</b>";
    noteHtml += "<span>1월 연납 신청·납부는 2027-01-16(토)~2027-02-01(월)이에요. 1월 31일(일)이 일요일이라 하루 연장된 기한이에요(지방세기본법 제24조 제1항).</span>";
    noteHtml += "<span>공제 일수는 1월 31일 기준 334일로 계산했어요. 연장된 2월 1일에 납부하면 하루치(이 차량 기준 약 " +
      Core.formatKRW(Math.max(10, Core.floor10(v.effective / 365 * 0.05))) + ") 적을 수 있어요.</span>";
    if (v.type === "ev" || v.effective <= 100000) {
      noteHtml += "<span>연세액(본세)이 10만 원 이하인 차량은 지자체가 6월에 1년 치를 한꺼번에 고지할 수 있어요. 이 경우 제2기분 세액의 5%(" +
        Core.formatKRW(result.payments.jun.discount) + ")가 공제돼요.</span>";
    }
    $("resNote").innerHTML = noteHtml;

    $("sharePreview").textContent = Core.shareText(result);
  }

  function renderCompare(result) {
    var wrap = $("compareList");
    var html = "";
    result.stages.forEach(function (st) {
      var cls = "cmp-row";
      if (st.id === "regular") cls += " cmp-regular";
      if (st.recommended) cls += " cmp-best";
      html += '<li class="' + cls + '" data-stage="' + st.id + '">';
      html += '<div class="cmp-head"><b class="cmp-name">' + esc(st.short) + "</b>";
      if (st.recommended) html += '<span class="cmp-badge">가장 유리</span>';
      html += '<span class="cmp-rate">공제율 ' + esc(st.rateText) + "</span></div>";
      html += '<p class="cmp-period">' + esc(st.period) + " · 마감 " + esc(st.deadlineText) + "</p>";
      if (st.deadlineNote) html += '<p class="cmp-endnote">' + esc(st.deadlineNote) + "</p>";
      html += '<dl class="cmp-amounts">';
      html += "<div><dt>본세</dt><dd class=\"cmp-body\">" + esc(Core.formatKRW(st.body)) + "</dd></div>";
      html += "<div><dt>지방교육세</dt><dd class=\"cmp-edu\">" + esc(Core.formatKRW(st.edu)) + "</dd></div>";
      html += "<div><dt>합계</dt><dd class=\"cmp-total\">" + esc(Core.formatKRW(st.total)) + "</dd></div>";
      html += "<div><dt>절약</dt><dd class=\"cmp-saving\">" + (st.saving > 0 ? "−" + esc(Core.formatKRW(st.saving)) : "0원") + "</dd></div>";
      html += "</dl>";
      if (st.id === "jan" || st.id === "mar") {
        html += '<p class="cmp-pay">연세액 전체를 한 번에 내요 · 공제 계산: ' + esc(st.expr) + "</p>";
      } else if (st.id === "jun") {
        html += '<p class="cmp-pay">이번에 내는 연납액 ' + esc(Core.formatKRW(result.payments.jun.total)) +
          " (제2기분만 · 공제 " + esc(Core.formatKRW(result.payments.jun.discount)) + ") · 제1기분은 6월 정기분으로 따로</p>";
      } else if (st.id === "sep") {
        html += '<p class="cmp-pay">이번에 내는 연납액 ' + esc(Core.formatKRW(result.payments.sep.total)) +
          " (10~12월분만 · 공제 " + esc(Core.formatKRW(result.payments.sep.discount)) + ") · 나머지는 정기분으로</p>";
      } else {
        html += '<p class="cmp-pay">6월(1~6월분)과 12월(7~12월분)에 나눠 내요 · 할인 없음</p>';
      }
      html += "</li>";
    });
    wrap.innerHTML = html;
  }

  function syncPresetPressed() {
    var cc = Core.parseCc(state.cc);
    var btns = document.querySelectorAll("#ccPresets button");
    for (var i = 0; i < btns.length; i++) {
      var on = cc && Number(btns[i].getAttribute("data-cc")) === cc;
      btns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function renderRefund() {
    var result = state.result;
    if (!result) return;
    var dateEl = $("refundDate");
    var stageId = $("refundStage").value;
    var date = dateEl.value;
    var r = Core.refundEstimate(result.vehicle, stageId, date);

    if (!r.ok) {
      $("refundError").textContent = r.error;
      $("refundError").hidden = false;
      $("refundBig").textContent = "—";
      $("refundSub").textContent = "양도일·말소일을 확인하면 환급 추정액을 계산해요.";
      $("refundDetail").innerHTML = "";
      $("refundZero").hidden = true;
      return;
    }
    $("refundError").hidden = true;
    $("refundBig").textContent = Core.formatKRW(r.refund);
    $("refundSub").textContent = r.stageName + " 실납부 " + Core.formatKRW(r.paid.total) + " − 보유기간 부담 " +
      Core.formatKRW(r.owed.total) + " (" + Core.formatKRW(r.owed.body) + " + 지방교육세 " + Core.formatKRW(r.owed.edu) +
      ") · 보유 " + Core.formatNumber(r.ownedDays) + "일 · 남은 " + Core.formatNumber(r.remainingDays) + "일";
    $("refundDetail").innerHTML =
      "<li><span>연납으로 낸 금액</span><b>" + esc(Core.formatKRW(r.paid.total)) +
      "</b><small>본세 " + esc(Core.formatKRW(r.paid.body)) + " + 지방교육세 " + esc(Core.formatKRW(r.paid.edu)) +
      (r.paid.partial ? " · 이번 연납분만" : " · 연세액 전체") + "</small></li>" +
      "<li><span>양도일 전날까지 보유기간 부담</span><b>" + esc(Core.formatKRW(r.owed.total)) +
      "</b><small>본세 " + esc(Core.formatKRW(r.owed.body)) + " + 지방교육세 " + esc(Core.formatKRW(r.owed.edu)) +
      " (" + esc(r.transferDate) + " 전날까지 " + r.ownedDays + "일)</small></li>" +
      "<li><span>남은 기간</span><b>" + esc(Core.formatNumber(r.remainingDays)) + "일</b><small>" +
      esc(r.transferDate) + " ~ 2027-12-31</small></li>";
    $("refundZero").textContent = r.zeroNote;
    $("refundZero").hidden = !r.zeroNote;
  }

  /* ====================== 입력·계산 ====================== */
  function showErrors(errors) {
    var el = $("formError");
    var keys = Object.keys(errors || {});
    if (!keys.length) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.textContent = keys.map(function (k) { return errors[k]; }).join(" ");
    el.hidden = false;
  }

  function recalc() {
    syncPresetPressed();
    var res = Core.calcAll({ type: state.type, cc: state.cc, regYear: state.regYear });
    if (!res.ok) {
      showErrors(res.errors);
      return;
    }
    showErrors({});
    state.result = res;
    renderResult(res);
    renderCompare(res);
    renderRefund();
  }

  function setVehicleType(type) {
    state.type = type === "ev" ? "ev" : "ice";
    var btns = document.querySelectorAll("#vtypeGroup button");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-pressed", btns[i].getAttribute("data-vtype") === state.type ? "true" : "false");
    }
    var isEv = state.type === "ev";
    $("ccField").hidden = isEv;
    $("evNote").hidden = !isEv;
    if (isEv) {
      $("regYearField").hidden = true;
    } else {
      $("regYearField").hidden = false;
    }
    recalc();
  }

  function initRefund() {
    var sel = $("refundStage");
    sel.innerHTML = "";
    ["jan", "mar", "jun", "sep"].forEach(function (id) {
      var m = Core.stageMeta(id);
      var opt = document.createElement("option");
      opt.value = id;
      opt.textContent = m.name + " (" + m.period + ")";
      sel.appendChild(opt);
    });
    sel.value = state.refundStage;
    var dateEl = $("refundDate");
    dateEl.value = "2027-06-30";
    dateEl.min = Core.stageMeta(state.refundStage).end;
    dateEl.max = "2027-12-31";

    sel.addEventListener("change", function () {
      var min = Core.stageMeta(sel.value).end;
      dateEl.min = min;
      if (!dateEl.value || dateEl.value < min) dateEl.value = min;
      renderRefund();
    });
    dateEl.addEventListener("input", renderRefund);
    dateEl.addEventListener("change", renderRefund);
  }

  function init() {
    buildPresets();
    buildRegYears();

    // 차량 구분 칩
    var vbtns = document.querySelectorAll("#vtypeGroup button");
    for (var i = 0; i < vbtns.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () { setVehicleType(btn.getAttribute("data-vtype")); });
      })(vbtns[i]);
    }

    // 배기량
    var ccEl = $("ccInput");
    ccEl.value = state.cc;
    syncPresetPressed();
    ccEl.addEventListener("input", function () {
      state.cc = ccEl.value;
      syncPresetPressed();
      recalc();
    });

    // 등록 연도
    var yearEl = $("regYear");
    yearEl.addEventListener("change", function () {
      state.regYear = yearEl.value;
      recalc();
    });

    // 결과 복사
    $("copyBtn").addEventListener("click", function () {
      if (!state.result) return;
      var text = Core.shareText(state.result);
      copyText(text).then(function (ok) {
        if (ok) {
          toast("결과를 복사했어요. 카톡·메모에 붙여넣어 보세요.");
          if (typeof window.gtag === "function") window.gtag("event", "copy_result", { tool: "car-tax-2027" });
        } else {
          toast("복사에 실패했어요. 미리보기 문구를 길게 눌러 복사해 주세요.");
        }
      });
    });

    initRefund();
    setVehicleType("ice");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
