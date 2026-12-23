/*!
 * gift-ledger-2027 app.js — 화면 렌더링·이벤트·localStorage 저장
 * 순수 로직·검증·추천은 core.js(GiftLedgerCore)에 있다. 서버 통신 없음.
 */
(function () {
  "use strict";

  var Core = window.GiftLedgerCore;
  if (!Core) return;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var state = {
    entries: [],
    storageOk: true,
    year: new Date().getFullYear(),
    guide: { sit: "wedding", input: "family", att: "meal" },
    filter: { type: "", dir: "", q: "" },
    formDir: "out",
    editingId: null
  };

  var toastTimer = null;

  /* ====================== 저장소 ====================== */
  function loadEntries() {
    try {
      var raw = window.localStorage.getItem(Core.STORAGE_KEY);
      var res = Core.deserialize(raw);
      if (!res.ok) return [];
      return res.entries;
    } catch (e) {
      state.storageOk = false;
      return [];
    }
  }

  function saveEntries() {
    try {
      window.localStorage.setItem(Core.STORAGE_KEY, Core.serialize(state.entries));
    } catch (e) {
      state.storageOk = false;
      $("storageNotice").hidden = false;
    }
  }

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
          var ok = false;
          try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
          document.body.removeChild(ta);
          resolve(!!ok);
        } catch (e2) {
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

  /* ====================== ① 적정 금액 추천 ====================== */
  function buildSitChips() {
    var html = "";
    Core.GUIDE.situations.forEach(function (s) {
      html += '<button type="button" class="chip-toggle" data-sit="' + esc(s.id) + '" aria-pressed="false">' + esc(s.label) + "</button>";
    });
    $("sitGroup").innerHTML = html;
  }

  function renderGuideControls() {
    var sit = Core.GUIDE.getSituation(state.guide.sit) || Core.GUIDE.situations[0];

    Array.prototype.forEach.call($("sitGroup").querySelectorAll("button[data-sit]"), function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-sit") === sit.id ? "true" : "false");
    });

    $("relLabel").textContent = sit.inputLabel;
    var relHtml = "";
    sit.inputs.forEach(function (inp) {
      relHtml += '<button type="button" class="chip-toggle" data-input="' + esc(inp.id) + '" aria-pressed="' +
        (inp.id === state.guide.input ? "true" : "false") + '">' + esc(inp.label) + "</button>";
    });
    $("relGroup").innerHTML = relHtml;

    var hasAtt = sit.attendances && sit.attendances.length > 0;
    $("attField").hidden = !hasAtt;
    if (hasAtt) {
      $("attLabel").textContent = sit.attendanceLabel || "참석 여부";
      var attHtml = "";
      sit.attendances.forEach(function (a) {
        attHtml += '<button type="button" class="chip-toggle" data-att="' + esc(a.id) + '" aria-pressed="' +
          (a.id === state.guide.att ? "true" : "false") + '">' + esc(a.label) + "</button>";
      });
      $("attGroup").innerHTML = attHtml;
    } else {
      $("attGroup").innerHTML = "";
    }
  }

  function li(items) {
    return items.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
  }

  function renderGuideResult() {
    var rec = Core.recommend(state.guide.sit, state.guide.input, state.guide.att);
    $("guideKicker").textContent = rec.kicker;
    $("guideRange").textContent = rec.rangeText;
    $("guideRep").innerHTML = "대표 금액 <b>" + esc(rec.repText) + "</b>" +
      (rec.skipAllowed ? " · 성인이면 생략해도 괜찮아요" : " · 참고용 범위예요");
    $("guideReasons").innerHTML = li(rec.reasons);
    $("guideEnvelope").textContent = rec.envelope;
    $("guideTips").innerHTML = li(rec.tips);

    var box = $("guideCautions");
    if (rec.cautions && rec.cautions.length) {
      box.innerHTML = "<b>주의</b>" + rec.cautions.map(function (c) { return "<span>" + esc(c) + "</span>"; }).join("");
      box.hidden = false;
    } else {
      box.innerHTML = "";
      box.hidden = true;
    }
    return rec;
  }

  function selectSituation(sitId) {
    var sit = Core.GUIDE.getSituation(sitId) || Core.GUIDE.situations[0];
    state.guide.sit = sit.id;
    state.guide.input = sit.inputs[0].id;
    state.guide.att = (sit.attendances && sit.attendances.length) ? sit.attendances[0].id : null;
    renderGuideControls();
    renderGuideResult();
  }

  function bindGuide() {
    $("sitGroup").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-sit]") : null;
      if (!btn) return;
      selectSituation(btn.getAttribute("data-sit"));
    });
    $("relGroup").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-input]") : null;
      if (!btn) return;
      state.guide.input = btn.getAttribute("data-input");
      renderGuideControls();
      renderGuideResult();
    });
    $("attGroup").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-att]") : null;
      if (!btn) return;
      state.guide.att = btn.getAttribute("data-att");
      renderGuideControls();
      renderGuideResult();
    });
    $("guideToLedger").addEventListener("click", function () {
      var rec = Core.recommend(state.guide.sit, state.guide.input, state.guide.att);
      state.editingId = null;
      updateFormMode();
      setDir("out");
      $("fDate").value = Core.todayISO();
      $("fType").value = rec.situationId;
      $("fName").value = "";
      $("fAmount").value = String(rec.rep);
      $("fMemo").value = rec.situationId === "seollal"
        ? rec.inputLabel
        : rec.inputLabel + (rec.attendanceLabel ? " · " + rec.attendanceLabel : "");
      hideFormError();
      var form = $("entryForm");
      if (form.scrollIntoView) form.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(function () {
        try { $("fName").focus({ preventScroll: true }); } catch (e) { $("fName").focus(); }
      }, 320);
      toast("장부 입력란에 금액을 채웠어요. 이름과 날짜를 확인하세요.");
    });
  }

  /* ====================== ② 2027 설날 요약 ====================== */
  function renderSeollal() {
    $("seollalPreview").textContent = Core.seollalShareText();
  }

  function bindSeollal() {
    $("copySeollalBtn").addEventListener("click", function () {
      copyText(Core.seollalShareText()).then(function (ok) {
        toast(ok ? "복사했어요. 카톡에 붙여넣어 보세요." : "복사가 어려우면 미리보기를 길게 눌러 복사해 주세요.");
      });
    });
  }

  /* ====================== ③ 장부 ====================== */
  function buildTypeSelects() {
    var opts = Core.TYPES.map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(t.label) + "</option>";
    }).join("");
    $("fType").innerHTML = opts;
    $("fType").value = "wedding";
    $("filterType").innerHTML = '<option value="">전체 유형</option>' + opts;
    $("filterType").value = "";
  }

  function setDir(dir) {
    state.formDir = dir === "in" ? "in" : "out";
    $("dirOut").setAttribute("aria-pressed", state.formDir === "out" ? "true" : "false");
    $("dirIn").setAttribute("aria-pressed", state.formDir === "in" ? "true" : "false");
  }

  function updateFormMode() {
    var editing = !!state.editingId;
    $("formTitle").textContent = editing ? "기록 수정" : "새 기록 추가";
    $("submitBtn").textContent = editing ? "수정 저장" : "장부에 추가";
    $("cancelEditBtn").hidden = !editing;
  }

  function hideFormError() {
    var el = $("formError");
    el.hidden = true;
    el.textContent = "";
    ["fDate", "fType", "fName", "fAmount", "fMemo"].forEach(function (id) {
      $(id).removeAttribute("aria-invalid");
    });
  }

  function showFormErrors(errors) {
    var keys = ["date", "type", "dir", "name", "amount", "memo"];
    var msgs = [];
    keys.forEach(function (k) { if (errors && errors[k]) msgs.push(errors[k]); });
    if (errors && errors._form) msgs.push(errors._form);
    var el = $("formError");
    el.textContent = msgs.join(" ");
    el.hidden = false;
    var map = { date: "fDate", type: "fType", name: "fName", amount: "fAmount", memo: "fMemo" };
    var first = null;
    keys.forEach(function (k) {
      if (errors && errors[k] && map[k]) {
        $(map[k]).setAttribute("aria-invalid", "true");
        if (!first) first = $(map[k]);
      }
    });
    if (first && first.focus) first.focus();
  }

  function resetForm(keepType) {
    state.editingId = null;
    updateFormMode();
    hideFormError();
    setDir("out");
    $("fDate").value = Core.todayISO();
    if (!keepType) $("fType").value = "wedding";
    $("fName").value = "";
    $("fAmount").value = "";
    $("fMemo").value = "";
  }

  function startEdit(id) {
    var e = null;
    for (var i = 0; i < state.entries.length; i++) if (state.entries[i].id === id) { e = state.entries[i]; break; }
    if (!e) return;
    state.editingId = id;
    updateFormMode();
    hideFormError();
    $("fDate").value = e.date;
    $("fType").value = e.type;
    setDir(e.dir);
    $("fName").value = e.name;
    $("fAmount").value = String(e.amount);
    $("fMemo").value = e.memo || "";
    var form = $("entryForm");
    if (form.scrollIntoView) form.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(function () {
      try { $("fName").focus({ preventScroll: true }); } catch (err) { $("fName").focus(); }
    }, 320);
  }

  function submitForm(ev) {
    if (ev) ev.preventDefault();
    var data = {
      date: $("fDate").value,
      type: $("fType").value,
      dir: state.formDir,
      name: $("fName").value,
      amount: $("fAmount").value,
      memo: $("fMemo").value
    };
    var res;
    if (state.editingId) {
      res = Core.updateEntry(state.entries, state.editingId, data);
    } else {
      res = Core.addEntry(state.entries, data);
    }
    if (!res.ok) {
      showFormErrors(res.errors);
      toast("입력한 내용을 확인해 주세요.");
      return;
    }
    state.entries = res.entries;
    saveEntries();
    var wasEdit = !!state.editingId;
    var keepType = $("fType").value;
    resetForm(true);
    $("fType").value = keepType;
    renderLedger();
    toast(wasEdit ? "기록을 수정했어요." : "장부에 추가했어요.");
  }

  function entryHTML(e) {
    var dirLabel = Core.dirLabel(e.dir);
    var signed = (e.dir === "in" ? "+" : "-") + Core.formatKRW(e.amount);
    var meta = e.date.replace(/-/g, ".");
    if (e.memo) meta += " · " + e.memo;
    var nameEsc = esc(e.name);
    return '<li class="entry" data-id="' + esc(e.id) + '">' +
      '<div class="entry-main">' +
        '<div class="entry-top"><span class="entry-type">' + esc(Core.typeLabel(e.type)) + "</span>" +
          '<span class="entry-dir ' + e.dir + '">' + esc(dirLabel) + "</span>" +
          (e.sample ? '<span class="entry-sample">예시</span>' : "") +
        "</div>" +
        '<b class="entry-name">' + nameEsc + "</b>" +
        '<span class="entry-meta">' + esc(meta) + "</span>" +
      "</div>" +
      '<div class="entry-side">' +
        '<span class="entry-amount ' + e.dir + '">' + esc(signed) + "</span>" +
        '<div class="entry-btns">' +
          '<button type="button" class="icon-btn sm" data-act="edit" data-id="' + esc(e.id) + '" aria-label="' + nameEsc + ' 기록 수정">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>' +
          "</button>" +
          '<button type="button" class="icon-btn sm" data-act="del" data-id="' + esc(e.id) + '" aria-label="' + nameEsc + ' 기록 삭제">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>' +
          "</button>" +
        "</div>" +
      "</div>" +
    "</li>";
  }

  function renderSummary(sum) {
    $("sumOut").textContent = Core.formatKRW(sum.outTotal);
    $("sumIn").textContent = Core.formatKRW(sum.inTotal);
    $("sumNet").textContent = Core.formatSignedKRW(sum.net);
    $("sumNet").className = sum.net > 0 ? "net-pos" : (sum.net < 0 ? "net-neg" : "");
    var hint = "보낸 돈과 받은 돈이 같아요";
    if (sum.net > 0) hint = "받은 돈이 " + Core.formatKRW(sum.net) + " 더 많아요";
    else if (sum.net < 0) hint = "보낸 돈이 " + Core.formatKRW(-sum.net) + " 더 많아요";
    $("sumNetHint").textContent = hint;
    $("yearLabel").textContent = "올해(" + state.year + ") 건수";
    $("sumYear").textContent = sum.yearCount + "건";
  }

  function renderSampleBar() {
    var hasSample = Core.hasSamples(state.entries);
    var text, fillHidden;
    if (hasSample) {
      text = state.entries.some(function (e) { return !e.sample; })
        ? "예시 데이터가 함께 들어 있어요. 필요 없으면 예시만 지울 수 있어요."
        : "지금 보고 있는 기록은 예시 데이터예요. 실제 기록을 추가하면 함께 저장돼요.";
      fillHidden = true;
    } else if (state.entries.length === 0) {
      text = "아직 기록이 없어요. 예시 4건으로 화면을 먼저 체험해 볼 수 있어요.";
      fillHidden = false;
    } else {
      text = "예시로 다시 채워 화면을 비교해 볼 수 있어요.";
      fillHidden = false;
    }
    $("sampleText").textContent = text;
    $("sampleFillBtn").hidden = fillHidden;
    $("sampleClearBtn").hidden = !hasSample;
  }

  function renderList() {
    var filtered = Core.filterEntries(state.entries, state.filter);
    var list = $("entryList");
    var empty = $("listEmpty");
    if (filtered.length) {
      list.innerHTML = filtered.map(entryHTML).join("");
      list.hidden = false;
      empty.hidden = true;
    } else {
      list.innerHTML = "";
      list.hidden = true;
      empty.hidden = false;
      $("listEmptyText").innerHTML = state.entries.length === 0
        ? "아직 기록이 없어요. 위 입력란에 첫 기록을 추가하거나 <b>예시 4건</b>으로 체험해 보세요."
        : "조건에 맞는 기록이 없어요. 필터를 바꾸거나 <b>필터 초기화</b>를 눌러 보세요.";
    }
    var fSum = Core.summarize(filtered, state.year);
    $("filterCount").textContent = "전체 " + state.entries.length + "건 중 " + filtered.length + "건 표시 · 보냄 " +
      Core.formatKRW(fSum.outTotal) + " · 받음 " + Core.formatKRW(fSum.inTotal);
  }

  function renderLedger() {
    renderSummary(Core.summarize(state.entries, state.year));
    renderSampleBar();
    renderList();
  }

  function bindLedger() {
    $("entryForm").addEventListener("submit", submitForm);
    $("cancelEditBtn").addEventListener("click", function () {
      resetForm(false);
      toast("수정을 취소했어요.");
    });
    $("dirOut").addEventListener("click", function () { setDir("out"); });
    $("dirIn").addEventListener("click", function () { setDir("in"); });

    $("amountChips").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-amt]") : null;
      if (!btn) return;
      $("fAmount").value = btn.getAttribute("data-amt");
      $("fAmount").focus();
    });

    $("fAmount").addEventListener("blur", function () {
      var v = Core.parseAmount($("fAmount").value);
      if (!isNaN(v) && v > 0) $("fAmount").value = String(v);
    });

    $("entryList").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("button[data-act]") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      var act = btn.getAttribute("data-act");
      if (act === "edit") {
        startEdit(id);
      } else if (act === "del") {
        var res = Core.removeEntry(state.entries, id);
        if (!res.ok) return;
        state.entries = res.entries;
        if (state.editingId === id) resetForm(false);
        saveEntries();
        renderLedger();
        toast("기록을 삭제했어요.");
      }
    });

    $("sampleFillBtn").addEventListener("click", function () {
      var res = Core.addSamples(state.entries);
      if (!res.ok) { toast(res.error || "예시를 넣을 수 없어요."); return; }
      state.entries = res.entries;
      saveEntries();
      renderLedger();
      toast("예시 4건을 채웠어요. 자유롭게 지우거나 수정해 보세요.");
    });
    $("sampleClearBtn").addEventListener("click", function () {
      var res = Core.clearSamples(state.entries);
      state.entries = res.entries;
      saveEntries();
      renderLedger();
      toast("예시 데이터를 비웠어요.");
    });

    $("filterType").addEventListener("change", function () {
      state.filter.type = this.value;
      renderList();
    });
    $("filterDir").addEventListener("change", function () {
      state.filter.dir = this.value;
      renderList();
    });
    $("filterQ").addEventListener("input", function () {
      state.filter.q = this.value;
      renderList();
    });
    $("filterResetBtn").addEventListener("click", function () {
      state.filter = { type: "", dir: "", q: "" };
      $("filterType").value = "";
      $("filterDir").value = "";
      $("filterQ").value = "";
      renderList();
      toast("필터를 초기화했어요.");
    });

    $("clearAllBtn").addEventListener("click", function () {
      if (state.entries.length === 0) { toast("삭제할 기록이 없어요."); return; }
      $("clearConfirm").hidden = false;
      $("clearConfirmBtn").focus();
    });
    $("clearCancelBtn").addEventListener("click", function () {
      $("clearConfirm").hidden = true;
      $("clearAllBtn").focus();
    });
    $("clearConfirmBtn").addEventListener("click", function () {
      state.entries = Core.clearAll();
      resetForm(false);
      saveEntries();
      renderLedger();
      $("clearConfirm").hidden = true;
      toast("장부의 모든 기록을 삭제했어요.");
    });

    $("csvBtn").addEventListener("click", function () {
      if (state.entries.length === 0) { toast("내보낼 기록이 없어요."); return; }
      var stamp = Core.todayISO().replace(/-/g, "");
      download("경조사비-장부-" + stamp + ".csv", Core.toCSV(state.entries), "text/csv;charset=utf-8");
      toast("CSV 파일을 내려받았어요.");
    });
    $("jsonBackupBtn").addEventListener("click", function () {
      if (state.entries.length === 0) { toast("백업할 기록이 없어요."); return; }
      var stamp = Core.todayISO().replace(/-/g, "");
      download("경조사비-장부-백업-" + stamp + ".json", Core.toBackupJSON(state.entries), "application/json;charset=utf-8");
      toast("JSON 백업 파일을 내려받았어요.");
    });
    $("jsonRestoreBtn").addEventListener("click", function () {
      $("jsonRestoreInput").click();
    });
    $("jsonRestoreInput").addEventListener("change", function () {
      var input = this;
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var parsed = Core.parseBackup(String(reader.result || ""));
        input.value = "";
        if (!parsed.ok) { toast(parsed.error || "백업을 읽을 수 없어요."); return; }
        var merged = Core.mergeEntries(state.entries, parsed.entries);
        if (!merged.ok) { toast(merged.error || "복원할 수 없어요."); return; }
        state.entries = merged.entries;
        saveEntries();
        renderLedger();
        if (merged.added === 0) {
          toast(parsed.skipped > 0
            ? "복원할 수 있는 새 기록이 없어요. (" + parsed.skipped + "건은 형식이 맞지 않아 건너뜀)"
            : "이미 장부에 있는 기록이에요. 새로 복원된 기록은 없어요.");
        } else {
          toast("백업에서 " + merged.added + "건을 복원했어요." + (merged.skipped > 0 ? " (" + merged.skipped + "건은 중복 또는 형식 오류로 건너뜀)" : ""));
        }
      };
      reader.onerror = function () {
        input.value = "";
        toast("파일을 읽지 못했어요.");
      };
      reader.readAsText(file, "utf-8");
    });
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1200);
  }

  /* ====================== 초기화 ====================== */
  function init() {
    state.entries = loadEntries();
    if (!state.storageOk) $("storageNotice").hidden = false;

    buildSitChips();
    buildTypeSelects();
    bindGuide();
    bindSeollal();
    bindLedger();

    renderGuideControls();
    renderGuideResult();
    renderSeollal();

    $("fDate").value = Core.todayISO();
    setDir("out");
    updateFormMode();
    hideFormError();
    renderLedger();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
