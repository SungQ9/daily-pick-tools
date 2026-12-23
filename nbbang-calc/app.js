(function () {
  "use strict";

  var C = window.NbbangCore;
  var state = null;
  var calc = null;
  var openAdv = {};
  var toastTimer = null;
  var hashTimer = null;
  var copyLabelTimer = null;
  var els = {};
  var DEFAULT_SUB = "받을 사람과 보낼 사람을 큰 금액부터 짝지어 송금 횟수를 줄였어요.";

  function $(id) { return document.getElementById(id); }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function participantName(p, idx) {
    var n = (p && p.name ? String(p.name) : "").trim();
    return n || ("참가자 " + ((idx || 0) + 1));
  }

  function nameOf(id) {
    for (var i = 0; i < state.participants.length; i++) {
      if (state.participants[i].id === id) return participantName(state.participants[i], i);
    }
    return "참가자";
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove("show"); }, 2600);
  }

  function showNotice(message) {
    if (!els.hashNotice) return;
    if (message) {
      els.hashNotice.textContent = message;
      els.hashNotice.classList.add("show");
    } else {
      els.hashNotice.textContent = "";
      els.hashNotice.classList.remove("show");
    }
  }

  /* ---------- 초기 상태 ---------- */

  function loadInitialState() {
    var hash = location.hash || "";
    if (!hash || hash.indexOf("#" + C.HASH_PREFIX) !== 0) {
      return { state: C.createDefaultState(), notice: "" };
    }
    var res = C.decodeHash(hash);
    if (res.ok) return { state: res.state, notice: "" };
    var msg = res.reason === "too_long"
      ? "공유 링크가 너무 길어 불러올 수 없어 기본 예시로 열었어요. 정산 내역을 다시 만들거나 '정산 내역 복사'를 이용해 주세요."
      : "공유 링크를 읽을 수 없어 기본 예시로 열었어요. 링크가 잘렸는지 확인하거나 정산표를 다시 만들어 주세요.";
    return { state: C.createDefaultState(), notice: msg };
  }

  /* ---------- 참가자 렌더링 ---------- */

  function renderParticipants() {
    var html = "";
    var canDelete = state.participants.length > C.MIN_PARTICIPANTS;
    for (var i = 0; i < state.participants.length; i++) {
      var p = state.participants[i];
      var nm = participantName(p, i);
      html += '<div class="participant-row" data-pid="' + p.id + '">'
        + '<span class="participant-num" aria-hidden="true">' + (i + 1) + '</span>'
        + '<input type="text" class="participant-name" data-pid="' + p.id + '" value="' + escapeHtml(p.name || "") + '" maxlength="' + C.MAX_NAME_LEN + '" placeholder="참가자 ' + (i + 1) + '" aria-label="참가자 ' + (i + 1) + ' 이름" autocomplete="off">'
        + '<button type="button" class="icon-btn participant-del" data-pid="' + p.id + '" aria-label="' + escapeHtml(nm) + ' 삭제"' + (canDelete ? "" : " disabled") + '>'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M7 7l1 12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6"/></svg>'
        + '</button>'
        + '</div>';
    }
    els.participantsList.innerHTML = html;
  }

  function refreshParticipantLabels() {
    var i;
    for (i = 0; i < state.participants.length; i++) {
      var p = state.participants[i];
      var nm = participantName(p, i);
      var chip = els.expensesList.querySelectorAll('[data-chip-id="' + p.id + '"]');
      for (var k = 0; k < chip.length; k++) chip[k].textContent = nm;
      var opt = els.expensesList.querySelectorAll('option[data-opt-id="' + p.id + '"]');
      for (var m = 0; m < opt.length; m++) opt[m].textContent = nm;
      var adv = els.expensesList.querySelectorAll('[data-adv-name="' + p.id + '"]');
      for (var a = 0; a < adv.length; a++) adv[a].textContent = nm;
    }
  }

  /* ---------- 지출 렌더링 ---------- */

  function fmtWeight(w) {
    var n = C.round2(w);
    return String(n);
  }

  function renderExpenses() {
    if (!state.expenses.length) {
      els.expensesList.innerHTML = '<div class="empty-state">'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
        + '<span><b>아직 지출 항목이 없어요.</b> 아래 [+ 지출 항목 추가]로 첫 지출을 넣어 보세요.</span>'
        + '</div>';
      return;
    }
    var html = "";
    var i, j;
    for (i = 0; i < state.expenses.length; i++) {
      var exp = state.expenses[i];
      var selected = {};
      for (j = 0; j < exp.parts.length; j++) selected[exp.parts[j].id] = true;
      html += '<div class="expense" data-eid="' + exp.id + '">';
      html += '<div class="expense-top"><span class="exp-badge">지출 ' + (i + 1) + '</span>'
        + '<button type="button" class="expense-del" data-eid="' + exp.id + '" aria-label="지출 ' + (i + 1) + ' 삭제">'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M7 7l1 12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2l1-12"/></svg>'
        + '삭제</button></div>';

      html += '<div class="mini-field expense-name"><label for="et_' + exp.id + '">항목 이름</label>'
        + '<input id="et_' + exp.id + '" class="mini-input exp-title" type="text" data-eid="' + exp.id + '" value="' + escapeHtml(exp.title || "") + '" maxlength="' + C.MAX_TITLE_LEN + '" placeholder="예: 1차 고기집" autocomplete="off"></div>';

      html += '<div class="expense-grid">'
        + '<div class="mini-field"><label for="ea_' + exp.id + '">금액</label>'
        + '<div class="money-wrap"><input id="ea_' + exp.id + '" class="exp-amount" type="text" inputmode="numeric" data-eid="' + exp.id + '" value="' + (exp.amount > 0 ? C.formatNumber(exp.amount) : "") + '" placeholder="0" autocomplete="off"><span class="unit">원</span></div></div>'
        + '<div class="mini-field"><label for="ep_' + exp.id + '">결제자</label>'
        + '<select id="ep_' + exp.id + '" class="mini-input exp-payer" data-eid="' + exp.id + '">';
      for (j = 0; j < state.participants.length; j++) {
        var pp = state.participants[j];
        html += '<option value="' + pp.id + '" data-opt-id="' + pp.id + '"' + (pp.id === exp.payerId ? " selected" : "") + '>' + escapeHtml(participantName(pp, j)) + '</option>';
      }
      html += '</select></div></div>';

      html += '<div class="expense-part"><span class="flabel">이 항목을 함께 내는 참여자</span><div class="chips">';
      for (j = 0; j < state.participants.length; j++) {
        var p2 = state.participants[j];
        var on = !!selected[p2.id];
        html += '<button type="button" class="chip-toggle" data-eid="' + exp.id + '" data-chip-id="' + p2.id + '" aria-pressed="' + (on ? "true" : "false") + '">' + escapeHtml(participantName(p2, j)) + '</button>';
      }
      html += '</div></div>';

      var customCount = 0;
      for (j = 0; j < exp.parts.length; j++) {
        if (C.round2(exp.parts[j].w) !== 1 || C.toInt(exp.parts[j].d, 0) > 0) customCount++;
      }
      html += '<details class="adv"' + (openAdv[exp.id] ? " open" : "") + '>'
        + '<summary>일부만 다르게 부담 (가중치·고정 빼기)' + (customCount > 0 ? " · 설정 " + customCount + "명" : "") + '</summary>'
        + '<div class="adv-body">';
      if (exp.parts.length === 0) {
        html += '<p class="adv-note">참여자를 먼저 선택하세요.</p>';
      } else {
        html += '<div class="adv-head"><span>참여자</span><span>가중치</span><span>고정 빼기(원)</span></div>';
        for (j = 0; j < exp.parts.length; j++) {
          var part = exp.parts[j];
          var nm = nameOf(part.id);
          html += '<div class="adv-row">'
            + '<span class="adv-name" data-adv-name="' + part.id + '">' + escapeHtml(nm) + '</span>'
            + '<input class="adv-input adv-w" type="number" inputmode="decimal" min="0" max="' + C.MAX_WEIGHT + '" step="0.1" data-eid="' + exp.id + '" data-pid="' + part.id + '" value="' + fmtWeight(part.w) + '" aria-label="' + escapeHtml(nm) + ' 가중치">'
            + '<input class="adv-input adv-d" type="text" inputmode="numeric" data-eid="' + exp.id + '" data-pid="' + part.id + '" value="' + (C.toInt(part.d, 0) > 0 ? C.formatNumber(part.d) : "") + '" placeholder="0" aria-label="' + escapeHtml(nm) + ' 고정 빼기 금액">'
            + '</div>';
        }
        html += '<p class="adv-note">가중치 1이 기본이에요. 술을 안 마신 사람은 0.5처럼 적게, 많이 마신 사람은 1.5처럼 크게 넣으세요. 고정 빼기는 그 사람 부담에서 먼저 빼고 다른 참여자가 가중치 비율대로 나눠 냅니다.</p>';
      }
      html += '</div></details>';
      html += '</div>';
    }
    els.expensesList.innerHTML = html;
  }

  function formatMoneyInput(input) {
    var old = input.value;
    var caret = input.selectionStart == null ? old.length : input.selectionStart;
    var digitsBefore = old.slice(0, caret).replace(/[^\d]/g, "").length;
    var rawAll = old.replace(/[^\d]/g, "").slice(0, 9);
    if (rawAll === "") {
      input.value = "";
      return "";
    }
    var formatted = C.formatNumber(parseInt(rawAll, 10));
    input.value = formatted;
    if (document.activeElement === input && input.setSelectionRange) {
      var pos = 0, count = 0;
      while (pos < formatted.length && count < digitsBefore) {
        if (formatted.charAt(pos) >= "0" && formatted.charAt(pos) <= "9") count++;
        pos++;
      }
      try { input.setSelectionRange(pos, pos); } catch (err) { /* noop */ }
    }
    return rawAll;
  }

  /* ---------- 결과 렌더링 ---------- */

  function renderTransfers(result) {
    if (!result.transfers.length) {
      els.transfersList.innerHTML = '<li class="empty-state">'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>'
        + '<span><b>송금할 돈이 없어요.</b> 이미 정산이 끝났거나 지출이 없어요.</span></li>';
      els.transferSub.textContent = "보낼 사람과 받을 사람이 없어 송금이 필요하지 않아요.";
      return;
    }
    var html = "";
    for (var i = 0; i < result.transfers.length; i++) {
      var t = result.transfers[i];
      html += '<li class="transfer">'
        + '<span class="transfer-route"><b>' + escapeHtml(result.names[t.fromId]) + '</b>'
        + '<span class="arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg></span>'
        + '<b>' + escapeHtml(result.names[t.toId]) + '</b></span>'
        + '<span class="transfer-amount">' + C.formatWon(t.amount) + '</span>'
        + '</li>';
    }
    els.transfersList.innerHTML = html;
    els.transferSub.textContent = DEFAULT_SUB;
  }

  function renderSummary(result) {
    var html = "";
    for (var i = 0; i < result.rows.length; i++) {
      var r = result.rows[i];
      var cls, text, label;
      if (r.net > 0) {
        cls = "diff-pos"; text = "+" + C.formatWon(r.net); label = "받을 돈";
      } else if (r.net < 0) {
        cls = "diff-neg"; text = "-" + C.formatWon(-r.net); label = "보낼 돈";
      } else {
        cls = "diff-zero"; text = "0원"; label = "정산 끝";
      }
      html += '<tr>'
        + '<td class="name">' + escapeHtml(r.name || ("참가자 " + (i + 1))) + '</td>'
        + '<td class="num">' + C.formatWon(r.paid) + '</td>'
        + '<td class="num">' + C.formatWon(r.burden) + '</td>'
        + '<td class="diff"><span class="' + cls + '">' + text + '</span><span class="diff-label">' + label + '</span></td>'
        + '</tr>';
    }
    els.summaryBody.innerHTML = html;
  }

  function renderRoundingState(result) {
    var unitButtons = els.roundingGroup.querySelectorAll("button[data-unit]");
    for (var i = 0; i < unitButtons.length; i++) {
      var u = Number(unitButtons[i].getAttribute("data-unit"));
      unitButtons[i].setAttribute("aria-pressed", u === state.rounding ? "true" : "false");
    }
    var isRounded = state.rounding !== 1;
    els.bearerRow.hidden = !isRounded;
    var bearerButtons = els.bearerGroup.querySelectorAll("button[data-bearer]");
    for (var j = 0; j < bearerButtons.length; j++) {
      bearerButtons[j].setAttribute("aria-pressed", bearerButtons[j].getAttribute("data-bearer") === state.diffBearer ? "true" : "false");
    }
    var note = result.rounding.unit === 1 ? "" : C.roundingNoteText(result);
    els.roundingNote.textContent = note || "1원 단위까지 정확하게 계산해요.";
    if (isRounded) {
      els.tableNote.textContent = "차액이 +면 받을 돈, −면 보낼 돈이에요. 부담할 돈과 차액에는 " + C.formatWon(state.rounding) + " 단위 반올림 조정이 반영됐어요.";
    } else {
      els.tableNote.textContent = "차액이 +면 받을 돈, −면 보낼 돈이에요. 부담할 돈은 항목별 분담액을 합친 금액이에요.";
    }
  }

  function updateResults() {
    calc = C.calculate(state);

    els.resultTotal.textContent = C.formatWon(calc.total);
    els.resKicker.textContent = "총 지출 · 지출 " + calc.expenseCount + "건";
    if (calc.attendeeCount > 0) {
      els.resultSubline.textContent = "참여 " + calc.attendeeCount + "명 · 1인 평균 " + C.formatWon(calc.avg)
        + " · " + (calc.transferCount > 0 ? calc.transferCount + "번 송금하면 끝나요" : "보낼 돈이 없어요");
      els.statAvgLabel.textContent = "1인 평균 (참여 " + calc.attendeeCount + "명)";
    } else {
      els.resultSubline.textContent = "지출 항목을 추가하면 정산 결과가 여기에 표시돼요.";
      els.statAvgLabel.textContent = "1인 평균";
    }
    els.statAvg.textContent = C.formatWon(calc.avg);
    els.statTransfers.textContent = calc.transferCount + "번";
    els.statPeople.textContent = calc.attendeeCount + "명";
    els.statItems.textContent = calc.expenseCount + "건";
    els.resultSub.textContent = "지출 " + calc.expenseCount + "건 · 참여 " + calc.attendeeCount + "명 · "
      + (state.rounding === 1 ? "1원 단위 정확 계산" : C.formatWon(state.rounding) + " 단위 반올림");

    renderRoundingState(calc);
    renderTransfers(calc);
    renderSummary(calc);
    els.sharePreview.textContent = C.buildShareText(state, calc);
    updateLinkStatus();
    scheduleHashSync();
  }

  /* ---------- URL 해시·링크 ---------- */

  function baseUrl() {
    if (location.protocol === "file:") return location.href.split("#")[0];
    return location.origin + location.pathname;
  }

  function updateLinkStatus() {
    var res = C.buildShareUrl(state, baseUrl());
    if (res.ok) {
      els.linkStatus.classList.remove("warn");
      els.linkStatus.textContent = "정산표 상태가 주소의 # 뒤에 담겨요(" + res.length + "/" + res.max + "자). 링크를 받은 사람은 같은 정산표를 그대로 열 수 있어요.";
    } else {
      els.linkStatus.classList.add("warn");
      els.linkStatus.textContent = "정산표가 길어(" + res.length + "자) 링크에 담을 수 없어요(최대 " + res.max + "자). [정산 내역 복사하기]를 이용해 주세요.";
    }
  }

  function syncHash() {
    var res = C.buildShareUrl(state, baseUrl());
    var target = res.ok ? ("#" + C.HASH_PREFIX + res.payload) : "";
    var newUrl = location.pathname + location.search + target;
    try {
      if (location.hash !== target) history.replaceState(null, "", newUrl);
    } catch (err) {
      if (res.ok && location.hash !== target) location.hash = target;
    }
  }

  function scheduleHashSync() {
    if (hashTimer) clearTimeout(hashTimer);
    hashTimer = setTimeout(syncHash, 120);
  }

  /* ---------- 클립보드 ---------- */

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text, successMessage, onSuccess) {
    function done(ok) {
      if (ok) {
        showToast(successMessage);
        if (onSuccess) onSuccess();
      } else {
        showToast("복사에 실패했어요. 미리보기 글을 길게 눌러 직접 복사해 주세요.");
      }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else {
      done(fallbackCopy(text));
    }
  }

  function track(eventName) {
    try {
      if (typeof window.gtag === "function") window.gtag("event", eventName);
    } catch (err) { /* noop */ }
  }

  /* ---------- 이벤트 ---------- */

  function bindStaticEvents() {
    els.addParticipantBtn.addEventListener("click", function () {
      if (state.participants.length >= C.MAX_PARTICIPANTS) {
        showToast("참가자는 최대 " + C.MAX_PARTICIPANTS + "명까지 추가할 수 있어요.");
        return;
      }
      var p = C.addParticipant(state, "");
      if (!p) return;
      renderParticipants();
      renderExpenses();
      updateResults();
      var inputs = els.participantsList.querySelectorAll(".participant-name");
      var last = inputs[inputs.length - 1];
      if (last) {
        last.focus();
        if (last.scrollIntoView) last.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });

    var presets = document.querySelectorAll(".preset-row .chip[data-count]");
    for (var i = 0; i < presets.length; i++) {
      presets[i].addEventListener("click", function (ev) {
        var count = Number(ev.currentTarget.getAttribute("data-count"));
        C.setParticipantCount(state, count);
        renderParticipants();
        renderExpenses();
        updateResults();
        showToast("참가자 " + state.participants.length + "명 구성으로 맞췄어요.");
      });
    }

    els.addExpenseBtn.addEventListener("click", function () {
      if (state.expenses.length >= C.MAX_EXPENSES) {
        showToast("지출 항목은 최대 " + C.MAX_EXPENSES + "개까지 추가할 수 있어요.");
        return;
      }
      var exp = C.addExpense(state, "", 0, state.participants[0].id);
      if (!exp) return;
      renderExpenses();
      updateResults();
      var titleInput = els.expensesList.querySelector('.exp-title[data-eid="' + exp.id + '"]');
      if (titleInput) {
        titleInput.focus();
        if (titleInput.scrollIntoView) titleInput.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });

    /* 참가자 목록 이벤트 */
    els.participantsList.addEventListener("input", function (ev) {
      var t = ev.target;
      if (!t.classList || !t.classList.contains("participant-name")) return;
      var id = t.getAttribute("data-pid");
      for (var k = 0; k < state.participants.length; k++) {
        if (state.participants[k].id !== id) continue;
        var val = t.value.slice(0, C.MAX_NAME_LEN);
        if (t.value !== val) t.value = val;
        state.participants[k].name = val;
        break;
      }
      refreshParticipantLabels();
      updateResults();
    });

    els.participantsList.addEventListener("focusout", function (ev) {
      var t = ev.target;
      if (!t.classList || !t.classList.contains("participant-name")) return;
      var id = t.getAttribute("data-pid");
      for (var k = 0; k < state.participants.length; k++) {
        if (state.participants[k].id !== id) continue;
        if (!t.value.trim()) {
          var fallback = "참가자 " + (k + 1);
          state.participants[k].name = fallback;
          t.value = fallback;
          refreshParticipantLabels();
          updateResults();
        } else if (t.value !== t.value.replace(/\s+/g, " ").trim()) {
          var trimmed = t.value.replace(/\s+/g, " ").trim();
          state.participants[k].name = trimmed;
          t.value = trimmed;
          refreshParticipantLabels();
          updateResults();
        }
        break;
      }
    });

    els.participantsList.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".participant-del") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-pid");
      var nm = nameOf(id);
      if (!C.removeParticipant(state, id)) {
        showToast("참가자는 최소 " + C.MIN_PARTICIPANTS + "명이 필요해요.");
        return;
      }
      renderParticipants();
      renderExpenses();
      updateResults();
      showToast(nm + "님을 삭제하고 지출 항목에서도 정리했어요.");
    });

    /* 지출 목록 이벤트 */
    els.expensesList.addEventListener("input", function (ev) {
      var t = ev.target;
      var eid = t.getAttribute ? t.getAttribute("data-eid") : null;
      if (!eid) return;
      var exp = C.findExpense(state, eid);
      if (!exp) return;

      if (t.classList.contains("exp-title")) {
        exp.title = t.value.slice(0, C.MAX_TITLE_LEN);
        updateResults();
        return;
      }
      if (t.classList.contains("exp-amount")) {
        var raw = formatMoneyInput(t);
        exp.amount = raw === "" ? 0 : C.toInt(raw, 0);
        updateResults();
        return;
      }
      if (t.classList.contains("adv-w")) {
        var pid = t.getAttribute("data-pid");
        var val = t.value === "" ? 1 : Number(t.value);
        if (!isFinite(val)) val = 1;
        C.setExpensePartValue(state, eid, pid, "w", val);
        updateResults();
        return;
      }
      if (t.classList.contains("adv-d")) {
        var pid2 = t.getAttribute("data-pid");
        var rawD = formatMoneyInput(t);
        C.setExpensePartValue(state, eid, pid2, "d", rawD === "" ? 0 : C.toInt(rawD, 0));
        updateResults();
        return;
      }
    });

    els.expensesList.addEventListener("change", function (ev) {
      var t = ev.target;
      if (t.classList && t.classList.contains("exp-payer")) {
        var eid = t.getAttribute("data-eid");
        var exp = C.findExpense(state, eid);
        if (exp) {
          exp.payerId = t.value;
          updateResults();
        }
        return;
      }
      if (t.classList && t.classList.contains("adv-w")) {
        if (t.value === "") t.value = "1";
        var eid2 = t.getAttribute("data-eid");
        var pid = t.getAttribute("data-pid");
        C.setExpensePartValue(state, eid2, pid, "w", Number(t.value) || 0);
        updateResults();
      }
    });

    els.expensesList.addEventListener("click", function (ev) {
      var chip = ev.target.closest ? ev.target.closest(".chip-toggle") : null;
      if (chip) {
        var eid = chip.getAttribute("data-eid");
        var pid = chip.getAttribute("data-chip-id");
        var on = chip.getAttribute("aria-pressed") !== "true";
        if (!C.setExpenseParticipant(state, eid, pid, on)) {
          showToast("각 지출에는 참여자가 최소 1명 필요해요.");
          return;
        }
        renderExpenses();
        updateResults();
        return;
      }
      var del = ev.target.closest ? ev.target.closest(".expense-del") : null;
      if (del) {
        var eid2 = del.getAttribute("data-eid");
        if (C.removeExpense(state, eid2)) {
          delete openAdv[eid2];
          renderExpenses();
          updateResults();
          showToast("지출 항목을 삭제했어요.");
        }
      }
    });

    /* <details> 열림 상태 기억 (toggle은 버블하지 않아 capture로 받음) */
    els.expensesList.addEventListener("toggle", function (ev) {
      var t = ev.target;
      if (t && t.classList && t.classList.contains("adv")) {
        var parent = t.closest(".expense");
        if (parent) openAdv[parent.getAttribute("data-eid")] = t.open;
      }
    }, true);

    /* 단수 처리 */
    els.roundingGroup.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-unit]") : null;
      if (!btn) return;
      var unit = Number(btn.getAttribute("data-unit"));
      if (C.UNIT_OPTIONS.indexOf(unit) < 0) unit = 1;
      state.rounding = unit;
      updateResults();
    });

    els.bearerGroup.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-bearer]") : null;
      if (!btn) return;
      state.diffBearer = btn.getAttribute("data-bearer") === "treasurer" ? "treasurer" : "payer";
      updateResults();
    });

    /* 복사 버튼 */
    els.copyShareBtn.addEventListener("click", function () {
      var text = C.buildShareText(state, calc || C.calculate(state));
      copyText(text, "카톡·문자에 붙여넣을 정산 내역을 복사했어요.", function () {
        els.copyShareLabel.textContent = "복사했어요";
        if (copyLabelTimer) clearTimeout(copyLabelTimer);
        copyLabelTimer = setTimeout(function () { els.copyShareLabel.textContent = "정산 내역 복사하기"; }, 2000);
        track("nbbang_copy_text");
      });
    });

    els.copyLinkBtn.addEventListener("click", function () {
      var res = C.buildShareUrl(state, baseUrl());
      if (!res.ok) {
        showToast("정산표가 길어 링크에 담을 수 없어요. [정산 내역 복사하기]를 이용해 주세요.");
        return;
      }
      copyText(res.url, "공유 링크를 복사했어요. 링크를 받은 사람은 같은 정산표를 볼 수 있어요.", function () {
        syncHash();
        track("nbbang_copy_link");
      });
    });

    /* 다른 탭/주소창에서 해시가 바뀐 경우 */
    window.addEventListener("hashchange", function () {
      if (!location.hash || location.hash.indexOf("#" + C.HASH_PREFIX) !== 0) return;
      var res = C.decodeHash(location.hash);
      if (res.ok) {
        state = res.state;
        openAdv = {};
        showNotice("");
        renderAll();
      } else {
        showNotice("공유 링크를 읽을 수 없어요. 링크가 잘렸는지 확인해 주세요.");
      }
    });

    /* 관련 도구 GA 클릭 추적 */
    document.addEventListener("click", function (ev) {
      var a = ev.target.closest ? ev.target.closest("[data-ga-event]") : null;
      if (!a || typeof window.gtag !== "function") return;
      try {
        window.gtag("event", a.getAttribute("data-ga-event"), {
          tool: a.getAttribute("data-ga-tool") || "",
          placement: a.getAttribute("data-ga-placement") || ""
        });
      } catch (err) { /* noop */ }
    });
  }

  function cacheEls() {
    els = {
      hashNotice: $("hashNotice"),
      participantsList: $("participantsList"),
      addParticipantBtn: $("addParticipantBtn"),
      expensesList: $("expensesList"),
      addExpenseBtn: $("addExpenseBtn"),
      resultSub: $("resultSub"),
      resKicker: $("resKicker"),
      resultTotal: $("resultTotal"),
      resultSubline: $("resultSubline"),
      statAvgLabel: $("statAvgLabel"),
      statAvg: $("statAvg"),
      statTransfers: $("statTransfers"),
      statPeople: $("statPeople"),
      statItems: $("statItems"),
      roundingGroup: $("roundingGroup"),
      bearerRow: $("bearerRow"),
      bearerGroup: $("bearerGroup"),
      roundingNote: $("roundingNote"),
      transferSub: $("transferSub"),
      transfersList: $("transfersList"),
      summaryBody: $("summaryBody"),
      tableNote: $("tableNote"),
      sharePreview: $("sharePreview"),
      copyShareBtn: $("copyShareBtn"),
      copyShareLabel: $("copyShareLabel"),
      copyLinkBtn: $("copyLinkBtn"),
      linkStatus: $("linkStatus"),
      toast: $("toast")
    };
  }

  function renderAll() {
    renderParticipants();
    renderExpenses();
    updateResults();
  }

  function init() {
    cacheEls();
    var loaded = loadInitialState();
    state = loaded.state;
    bindStaticEvents();
    renderAll();
    if (loaded.notice) showNotice(loaded.notice);
    syncHash();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
