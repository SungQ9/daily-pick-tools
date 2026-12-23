/*!
 * gift-ledger-2027 core.js
 * 경조사비·세뱃돈 장부 + 적정 금액 추천 가이드의 순수 로직.
 * 브라우저(window.GiftLedgerCore)와 자동 테스트(QuickJS)가 같은 코드를 사용한다.
 * 서버 통신 없음 · DOM 접근 없음.
 */
(function (root) {
  "use strict";

  /* ====================== 상수 ====================== */
  var STORAGE_KEY = "gift-ledger-2027:v1";
  var BACKUP_APP = "gift-ledger-2027";
  var BACKUP_VERSION = 1;
  var MAX_ENTRIES = 1000;
  var MAX_AMOUNT = 100000000; // 1억 원
  var MAX_NAME_LEN = 40;
  var MAX_MEMO_LEN = 80;
  var MAX_IMPORT_CHARS = 2000000; // 약 2MB

  var TYPES = [
    { id: "wedding", label: "결혼식 축의금", guideId: "wedding" },
    { id: "funeral", label: "장례식 조의금", guideId: "funeral" },
    { id: "dol", label: "돌잔치", guideId: "dol" },
    { id: "housewarming", label: "집들이", guideId: "housewarming" },
    { id: "birthday70", label: "칠순/팔순", guideId: null },
    { id: "seollal", label: "설날 세뱃돈", guideId: "seollal" },
    { id: "chuseok", label: "추석 용돈", guideId: null },
    { id: "other", label: "기타", guideId: null }
  ];

  var DIRECTIONS = [
    { id: "out", label: "보냄" },
    { id: "in", label: "받음" }
  ];

  var TYPE_MAP = {};
  TYPES.forEach(function (t) { TYPE_MAP[t.id] = t; });
  var DIR_MAP = {};
  DIRECTIONS.forEach(function (d) { DIR_MAP[d.id] = d; });

  /* ====================== 날짜·숫자 유틸 ====================== */
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function isValidDate(s) {
    if (typeof s !== "string") return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (y < 2000 || y > 2100) return false;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }

  function todayISO(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseAmount(v) {
    if (typeof v === "number") {
      if (!isFinite(v) || Math.floor(v) !== v) return NaN;
      return v;
    }
    if (typeof v === "string") {
      var t = v.replace(/[\s,원₩]/g, "");
      if (!/^\d+$/.test(t)) return NaN;
      return parseInt(t, 10);
    }
    return NaN;
  }

  function formatNumber(n) {
    var neg = n < 0;
    var s = String(Math.abs(Math.round(n)));
    var out = "";
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ",";
      out += s[i];
    }
    return (neg ? "-" : "") + out;
  }

  function formatKRW(n) { return formatNumber(n) + "원"; }
  function formatSignedKRW(n) {
    if (n > 0) return "+" + formatKRW(n);
    return formatKRW(n);
  }

  function rangeText(min, max) {
    return min === max ? formatKRW(min) : formatKRW(min) + " ~ " + formatKRW(max);
  }

  /* 만 원 단위 축약: 10000 -> 1만, 15000 -> 15,000 */
  function manText(n) {
    if (n % 10000 === 0) return (n / 10000) + "만";
    return formatNumber(n);
  }
  function shortRange(min, max) {
    return min === max ? manText(min) + "원" : manText(min) + "~" + manText(max) + "원";
  }

  function typeLabel(id) { return TYPE_MAP[id] ? TYPE_MAP[id].label : String(id || ""); }
  function dirLabel(id) { return DIR_MAP[id] ? DIR_MAP[id].label : String(id || ""); }

  /* ====================== 장부 CRUD ====================== */
  var idSeq = 0;
  function makeId(prefix) {
    idSeq += 1;
    return (prefix || "e") + Date.now().toString(36) + "_" + idSeq.toString(36) +
      Math.random().toString(36).slice(2, 6);
  }

  function validateEntry(raw) {
    raw = raw || {};
    var errors = {};

    var date = typeof raw.date === "string" ? raw.date.trim() : "";
    if (!isValidDate(date)) errors.date = "날짜를 골라 주세요.";

    var type = raw.type;
    if (!TYPE_MAP[type]) errors.type = "유형을 골라 주세요.";

    var dir = raw.dir;
    if (dir !== "out" && dir !== "in") errors.dir = "구분(보냄/받음)을 골라 주세요.";

    var name = typeof raw.name === "string" ? raw.name.replace(/\s+/g, " ").trim() : "";
    if (!name) errors.name = "이름이나 관계를 적어 주세요.";
    else if (name.length > MAX_NAME_LEN) errors.name = "이름/관계는 " + MAX_NAME_LEN + "자까지 적을 수 있어요.";

    var amount = parseAmount(raw.amount);
    if (isNaN(amount) || amount <= 0) errors.amount = "금액은 1원 이상의 숫자로 적어 주세요.";
    else if (amount > MAX_AMOUNT) errors.amount = "금액은 1억 원 이하로 적어 주세요.";

    var memo = typeof raw.memo === "string" ? raw.memo.replace(/\s+/g, " ").trim() : "";
    if (memo.length > MAX_MEMO_LEN) errors.memo = "메모는 " + MAX_MEMO_LEN + "자까지 적을 수 있어요.";

    var ok = Object.keys(errors).length === 0;
    return {
      ok: ok,
      errors: errors,
      value: ok ? { date: date, type: type, dir: dir, name: name, amount: amount, memo: memo } : null
    };
  }

  function compareEntries(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    var ac = a.createdAt || "", bc = b.createdAt || "";
    if (ac !== bc) return ac < bc ? 1 : -1;
    return a.id < b.id ? 1 : (a.id > b.id ? -1 : 0);
  }

  function sortEntries(entries) {
    return (entries || []).slice().sort(compareEntries);
  }

  function hasId(entries, id) {
    for (var i = 0; i < entries.length; i++) if (entries[i].id === id) return true;
    return false;
  }

  function addEntry(entries, raw, opts) {
    opts = opts || {};
    entries = entries || [];
    var v = validateEntry(raw);
    if (!v.ok) return { ok: false, errors: v.errors, entries: entries };
    if (entries.length >= MAX_ENTRIES) {
      return { ok: false, errors: { _form: "기록은 최대 " + MAX_ENTRIES + "건까지 저장할 수 있어요." }, entries: entries };
    }
    var entry = v.value;
    entry.id = (opts.id && typeof opts.id === "string" && !hasId(entries, opts.id)) ? opts.id : makeId("e");
    entry.createdAt = opts.createdAt || new Date().toISOString();
    if (opts.sample) entry.sample = true;
    return { ok: true, errors: {}, entry: entry, entries: sortEntries(entries.concat([entry])) };
  }

  function updateEntry(entries, id, patch) {
    entries = entries || [];
    var idx = -1;
    for (var i = 0; i < entries.length; i++) if (entries[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, errors: { _form: "수정할 기록을 찾을 수 없어요." }, entries: entries };
    var cur = entries[idx];
    var merged = { date: cur.date, type: cur.type, dir: cur.dir, name: cur.name, amount: cur.amount, memo: cur.memo || "" };
    if (patch) {
      for (var k in patch) {
        if (Object.prototype.hasOwnProperty.call(patch, k) && k !== "id" && k !== "createdAt" && k !== "sample") {
          merged[k] = patch[k];
        }
      }
    }
    var v = validateEntry(merged);
    if (!v.ok) return { ok: false, errors: v.errors, entries: entries };
    var updated = v.value;
    updated.id = cur.id;
    updated.createdAt = cur.createdAt;
    if (cur.sample) updated.sample = true;
    var next = entries.slice();
    next[idx] = updated;
    return { ok: true, errors: {}, entry: updated, entries: sortEntries(next) };
  }

  function removeEntry(entries, id) {
    entries = entries || [];
    var removed = null;
    var next = [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].id === id) removed = entries[i];
      else next.push(entries[i]);
    }
    if (!removed) return { ok: false, removed: null, entries: entries };
    return { ok: true, removed: removed, entries: next };
  }

  function clearAll() { return []; }

  function hasSamples(entries) {
    return (entries || []).some(function (e) { return e.sample === true; });
  }

  function clearSamples(entries) {
    var removed = 0;
    var next = (entries || []).filter(function (e) {
      if (e.sample === true) { removed++; return false; }
      return true;
    });
    return { ok: true, removed: removed, entries: next };
  }

  var SAMPLE_ENTRIES = [
    { id: "sample-1", date: "2026-02-17", type: "seollal", dir: "out", name: "조카 (동생 아들)", amount: 50000, memo: "초등학생 · 새 봉투", createdAt: "2026-02-17T09:00:00.000Z", sample: true },
    { id: "sample-2", date: "2026-05-23", type: "wedding", dir: "in", name: "이하은 (고등학교 친구)", amount: 100000, memo: "내 결혼식 축의", createdAt: "2026-05-23T12:00:00.000Z", sample: true },
    { id: "sample-3", date: "2026-10-18", type: "wedding", dir: "out", name: "김민수 (대학 동기)", amount: 100000, memo: "직접 참석 · 식사", createdAt: "2026-10-18T12:00:00.000Z", sample: true },
    { id: "sample-4", date: "2026-11-29", type: "funeral", dir: "out", name: "박서연 (직장 동료)", amount: 50000, memo: "부친상 · 조문", createdAt: "2026-11-29T10:00:00.000Z", sample: true }
  ];

  function sampleEntries() {
    return SAMPLE_ENTRIES.map(function (e) {
      var o = {};
      for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) o[k] = e[k];
      return o;
    });
  }

  function addSamples(entries) {
    entries = entries || [];
    var have = {};
    entries.forEach(function (e) { have[e.id] = true; });
    var add = sampleEntries().filter(function (e) { return !have[e.id]; });
    if (entries.length + add.length > MAX_ENTRIES) {
      return { ok: false, added: 0, entries: entries, error: "기록이 너무 많아 예시를 넣을 수 없어요." };
    }
    return { ok: true, added: add.length, entries: sortEntries(entries.concat(add)), error: "" };
  }

  /* ====================== 필터·요약 ====================== */
  function filterEntries(entries, filter) {
    filter = filter || {};
    var type = filter.type || "";
    var dir = filter.dir || "";
    var tokens = String(filter.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    return (entries || []).filter(function (e) {
      if (type && e.type !== type) return false;
      if (dir && e.dir !== dir) return false;
      if (tokens.length) {
        var hay = (e.name + " " + (e.memo || "") + " " + typeLabel(e.type) + " " + dirLabel(e.dir)).toLowerCase();
        for (var i = 0; i < tokens.length; i++) if (hay.indexOf(tokens[i]) < 0) return false;
      }
      return true;
    });
  }

  function summarize(entries, year) {
    entries = entries || [];
    var outTotal = 0, inTotal = 0, outCount = 0, inCount = 0, yearCount = 0;
    var yStr = (year === undefined || year === null) ? String(new Date().getFullYear()) : String(year);
    entries.forEach(function (e) {
      if (e.dir === "out") { outTotal += e.amount; outCount++; }
      else if (e.dir === "in") { inTotal += e.amount; inCount++; }
      if (typeof e.date === "string" && e.date.slice(0, 4) === yStr) yearCount++;
    });
    var net = inTotal - outTotal;
    return {
      outTotal: outTotal, inTotal: inTotal, net: net,
      netSign: net > 0 ? "pos" : (net < 0 ? "neg" : "zero"),
      netText: formatSignedKRW(net),
      count: entries.length, outCount: outCount, inCount: inCount,
      yearCount: yearCount, year: yStr
    };
  }

  /* ====================== CSV·JSON ====================== */
  var CSV_HEADER = ["날짜", "구분", "유형", "이름/관계", "금액(원)", "메모"];

  function csvEscape(v) {
    var s = (v === null || v === undefined) ? "" : String(v);
    // 엑셀 수식 인젝션 방지: = + - @ 등으로 시작하면 앞에 작은따옴표
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(entries) {
    var rows = [CSV_HEADER.map(csvEscape).join(",")];
    sortEntries(entries || []).forEach(function (e) {
      rows.push([e.date, dirLabel(e.dir), typeLabel(e.type), e.name, String(e.amount), e.memo || ""].map(csvEscape).join(","));
    });
    // UTF-8 BOM + CRLF: 엑셀에서 한글이 깨지지 않게
    return "\ufeff" + rows.join("\r\n") + "\r\n";
  }

  function toBackupJSON(entries, exportedAt) {
    var list = sortEntries(entries || []).map(function (e) {
      return {
        id: e.id, date: e.date, type: e.type, dir: e.dir, name: e.name,
        amount: e.amount, memo: e.memo || "", createdAt: e.createdAt || ""
      };
    });
    return JSON.stringify({
      app: BACKUP_APP, version: BACKUP_VERSION,
      exportedAt: exportedAt || new Date().toISOString(),
      count: list.length, entries: list
    }, null, 2);
  }

  function parseBackup(text) {
    if (typeof text !== "string" || !text.trim()) {
      return { ok: false, error: "백업 파일이 비어 있어요.", entries: [], skipped: 0 };
    }
    if (text.length > MAX_IMPORT_CHARS) {
      return { ok: false, error: "백업 파일이 너무 커요(2MB 이하).", entries: [], skipped: 0 };
    }
    var data;
    try { data = JSON.parse(text); }
    catch (e) {
      return { ok: false, error: "JSON 백업 파일을 읽을 수 없어요. 이 도구에서 내려받은 파일인지 확인해 주세요.", entries: [], skipped: 0 };
    }
    if (data && !Array.isArray(data) && data.app && data.app !== BACKUP_APP) {
      return { ok: false, error: "다른 도구의 백업 파일이에요.", entries: [], skipped: 0 };
    }
    var list;
    if (Array.isArray(data)) list = data;
    else if (data && Array.isArray(data.entries)) list = data.entries;
    else return { ok: false, error: "백업 파일에 기록(entries)이 없어요.", entries: [], skipped: 0 };

    var out = [], skipped = 0, seen = {};
    var overflow = 0;
    if (list.length > MAX_ENTRIES) { overflow = list.length - MAX_ENTRIES; list = list.slice(0, MAX_ENTRIES); }
    list.forEach(function (raw) {
      var v = validateEntry(raw);
      if (!v.ok) { skipped++; return; }
      var wantId = (raw && typeof raw.id === "string" && raw.id) ? raw.id : "";
      var id = (wantId && !seen[wantId]) ? wantId : makeId("i");
      seen[id] = true;
      v.value.id = id;
      v.value.createdAt = (raw && typeof raw.createdAt === "string" && raw.createdAt) ? raw.createdAt : "1970-01-01T00:00:00.000Z";
      out.push(v.value);
    });
    skipped += overflow;
    if (list.length > 0 && out.length === 0) {
      return { ok: false, error: "복원할 수 있는 기록이 없어요. 기록의 날짜·유형·이름·금액을 확인해 주세요.", entries: [], skipped: skipped };
    }
    return { ok: true, error: "", entries: sortEntries(out), skipped: skipped };
  }

  function mergeEntries(existing, imported) {
    existing = existing || [];
    imported = imported || [];
    var seen = {};
    existing.forEach(function (e) { seen[e.id] = true; });
    var next = existing.slice();
    var added = 0, skipped = 0;
    for (var i = 0; i < imported.length; i++) {
      var e = imported[i];
      if (seen[e.id]) { skipped++; continue; }
      seen[e.id] = true;
      next.push(e);
      added++;
    }
    if (next.length > MAX_ENTRIES) {
      return { ok: false, added: 0, skipped: imported.length, entries: existing, error: "저장 가능한 최대 건수(" + MAX_ENTRIES + "건)를 넘어요. 기존 장부를 정리한 뒤 다시 시도해 주세요." };
    }
    return { ok: true, added: added, skipped: skipped, entries: sortEntries(next), error: "" };
  }

  function serialize(entries) {
    var list = sortEntries(entries || []).map(function (e) {
      var o = {
        id: e.id, date: e.date, type: e.type, dir: e.dir, name: e.name,
        amount: e.amount, memo: e.memo || "", createdAt: e.createdAt || ""
      };
      if (e.sample === true) o.sample = true;
      return o;
    });
    return JSON.stringify({ v: 1, entries: list });
  }

  function deserialize(text) {
    if (!text) return { ok: true, entries: [], skipped: 0, error: "" };
    var data;
    try { data = JSON.parse(text); }
    catch (e) { return { ok: false, entries: [], skipped: 0, error: "저장된 장부를 읽지 못했어요." }; }
    var list = (data && Array.isArray(data.entries)) ? data.entries : (Array.isArray(data) ? data : null);
    if (!list) return { ok: false, entries: [], skipped: 0, error: "저장된 장부 형식이 아니에요." };
    var out = [], skipped = 0, seen = {};
    list.forEach(function (raw) {
      var v = validateEntry(raw);
      if (!v.ok) { skipped++; return; }
      var wantId = (raw && typeof raw.id === "string" && raw.id) ? raw.id : "";
      var id = (wantId && !seen[wantId]) ? wantId : makeId("e");
      seen[id] = true;
      v.value.id = id;
      v.value.createdAt = (raw && typeof raw.createdAt === "string" && raw.createdAt) ? raw.createdAt : "1970-01-01T00:00:00.000Z";
      if (raw && raw.sample === true) v.value.sample = true;
      out.push(v.value);
    });
    return { ok: true, entries: sortEntries(out), skipped: skipped, error: "" };
  }

  /* ====================== 적정 금액 가이드 데이터 ====================== */
  function cell(min, max, rep, note, extra) {
    var o = { min: min, max: max, rep: rep, note: note };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
    return o;
  }

  /* 2027 설날 — 우주항공청 「2027년도 월력요항」(2026-06-29 발표) 기준 */
  var SEOLLAL_2027 = {
    year: 2027,
    seollalDate: "2027-02-07",
    seollalDateLabel: "2월 7일 (일)",
    seollalDateText: "2027년 2월 7일 (일요일 · 음력 1월 1일)",
    holidayRangeText: "2월 6일(토) ~ 2월 9일(화) · 4일",
    holidays: [
      { date: "2027-02-06", day: "토", name: "설날 연휴" },
      { date: "2027-02-07", day: "일", name: "설날 (음력 1월 1일)" },
      { date: "2027-02-08", day: "월", name: "설날 연휴" },
      { date: "2027-02-09", day: "화", name: "대체공휴일" }
    ],
    ages: [
      { id: "preschool", label: "미취학 아동", min: 10000, max: 30000, rep: 10000, skip: false,
        note: "1만~3만 원. 돈의 의미가 아직 작아 상징적으로 주는 경우가 많아요." },
      { id: "elementary", label: "초등학생", min: 30000, max: 50000, rep: 30000, skip: false,
        note: "3만~5만 원. 2026년 설 조사에서 5만 원이 사실상의 최소선으로 꼽혔고, 고학년은 5만 원을 많이 줘요." },
      { id: "teen", label: "중·고등학생", min: 50000, max: 100000, rep: 50000, skip: false,
        note: "5만~10만 원. 카카오페이 2025년 설 평균은 약 7만 4천 원, 최근엔 10만 원이 대세라는 조사도 있어요." },
      { id: "college", label: "대학생", min: 100000, max: 200000, rep: 100000, skip: false,
        note: "10만~20만 원. 성인이지만 아직 소득이 없어 10만 원 안팎을 주는 경우가 많아요." },
      { id: "jobseeker", label: "취업준비생", min: 100000, max: 200000, rep: 100000, skip: true,
        note: "10만~20만 원. 성인이니 생략하는 집도 많아요. 드린다면 응원의 의미로 10만~20만 원을 건네기도 해요." }
    ],
    parents: [
      { id: "parents", label: "부모님 (한 분당)", min: 100000, max: 300000, rep: 200000,
        note: "2026년 설 설문에서 20~40대가 부모님께 드린 명절 용돈은 평균 약 22만 7천 원이었어요. 형편에 따라 10만 원도 좋아요." },
      { id: "elders", label: "조부모·웃어른", min: 50000, max: 100000, rep: 50000,
        note: "형편과 집안 관례에 맞춰요. 부모님과 상의해 금액을 맞추면 편해요." }
    ],
    shareUrl: "https://alzzatools.com/daily-pick-tools/gift-ledger-2027/?utm_source=share&utm_medium=copy&utm_campaign=seollal2027",
    sourceNote: "설문·보도 자료와 일반 관례를 바탕으로 한 참고용 금액이며 법적 기준이 아니에요."
  };

  var guideSituations = [
    {
      id: "wedding", label: "결혼식", inputLabel: "관계",
      inputs: [
        { id: "family", label: "가족·친척" },
        { id: "friend", label: "친한 친구·동창" },
        { id: "coworker", label: "직장 동료·선후배" },
        { id: "neighbor", label: "이웃·일반 지인" },
        { id: "junior", label: "학생·사회 초년생" }
      ],
      attendanceLabel: "참석 여부",
      attendances: [
        { id: "meal", label: "직접 참석 · 식사" },
        { id: "ceremony", label: "직접 참석 · 예식만" },
        { id: "absent", label: "불참 · 축의만" }
      ],
      table: {
        family: {
          meal: cell(100000, 300000, 200000, "직계·형제자매는 20만~50만 원, 사촌·친척은 10만~20만 원이 흔해요. 부모님이나 형제와 금액을 맞추면 편해요."),
          ceremony: cell(100000, 200000, 100000, "가족·친척이 예식만 참석한다면 10만~20만 원이 무난해요."),
          absent: cell(100000, 200000, 100000, "가족·친척은 참석하지 못해도 참석 때와 비슷하게 내는 경우가 많아요.")
        },
        friend: {
          meal: cell(100000, 200000, 100000, "친구 결혼식에 직접 참석할 때 적정 축의금은 미혼 평균 13만 원, 기혼 평균 29만 원이었어요(가연 2026). 10만 원이 가장 흔하고 아주 친하면 20만 원도 내요."),
          ceremony: cell(50000, 100000, 100000, "예식만 참석한다면 5만~10만 원도 괜찮아요. 아주 친한 친구라면 참석 때처럼 10만 원을 내기도 해요."),
          absent: cell(50000, 100000, 50000, "불참하면 한 단계 낮춰 5만 원이 흔해요. 아주 친한 사이라면 10만 원과 함께 축하 메시지를 계좌이체로 보내요.")
        },
        coworker: {
          meal: cell(50000, 100000, 100000, "직장 동료가 참석해 식사까지 할 때는 10만 원이 61.8%로 가장 많았어요(인크루트 2025). 업무로만 아는 사이라면 5만 원도 괜찮아요."),
          ceremony: cell(50000, 100000, 50000, "예식만 참석하거나 업무로만 엮인 동료라면 5만 원이 무난해요."),
          absent: cell(50000, 100000, 50000, "불참하면 5만 원이 흔해요. 같은 팀에서 단체로 낼 때는 팀 방식을 먼저 확인하세요.")
        },
        neighbor: {
          meal: cell(30000, 50000, 50000, "이웃·일반 지인은 5만 원이 가장 흔해요. NH농협은행 2025년 축의금 이체에서도 5만 원이 42.3%로 1위였어요."),
          ceremony: cell(30000, 50000, 30000, "예식만 참석하는 가벼운 사이면 3만~5만 원이면 충분해요."),
          absent: cell(30000, 50000, 30000, "불참하거나 안면만 있는 사이라면 3만~5만 원이면 충분하고, 축의를 하지 않아도 괜찮은 관계예요.")
        },
        junior: {
          meal: cell(30000, 100000, 50000, "학생이나 사회 초년생은 형편대로 3만~5만 원이면 충분해요. 무리해서 따라가지 않아도 돼요."),
          ceremony: cell(30000, 50000, 30000, "학생·사회 초년생은 예식만 참석할 때 3만 원 안팎도 괜찮아요."),
          absent: cell(30000, 50000, 30000, "불참하면 3만 원이나 축하 메시지만 보내도 충분해요.")
        }
      },
      attNotes: {
        meal: "직접 가서 식사까지 한다면 식대를 꼽고 가는 자리예요. 관계 기준 금액 이상으로 준비하는 것이 일반적이에요.",
        ceremony: "예식만 보고 식사를 하지 않는다면 한 단계 낮춰도 괜찮아요. 다만 가족·친척은 참석 때와 비슷하게 내기도 해요.",
        absent: "불참하면 한 단계 낮추는 게 관례예요. 계좌이체로 보냈다면 본인 이름과 축하 메시지를 함께 남기세요."
      },
      generalNote: "정해진 기준은 없어요. 예전에 상대가 내 결혼식에 낸 금액이 있다면 그 금액 이상으로 맞추는 것이 가장 확실해요.",
      envelope: "앞면에 ‘祝 結婚’(축 결혼) 또는 ‘祝 華婚’이라고 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름을 적어요. 봉투 입구가 위로 가게, 새 지폐로 넣어요.",
      tips: [
        "단정한 셔츠·재킷이나 밝은 색 계열 옷이 무난해요. 흰색 계열은 신부와 겹치니 피하고, 과한 노출·화려한 액세서리는 자제해요.",
        "접수대(축의금 접수처)에 봉투를 전달하고, 식사 전에 혼주와 신랑·신부에게 짧게 인사해요.",
        "식사를 한다면 자리 안내를 따르고, 신랑·신부 입장 전에 자리를 잡아요.",
        "계좌이체로 보낼 때는 본인 이름과 ‘축하합니다’ 한 줄을 꼭 남겨요."
      ]
    },
    {
      id: "funeral", label: "장례식", inputLabel: "관계",
      inputs: [
        { id: "family", label: "가족·친척" },
        { id: "friend", label: "친한 친구·지인" },
        { id: "coworker", label: "직장 동료·선후배" },
        { id: "neighbor", label: "이웃·일반 지인" }
      ],
      attendanceLabel: "참석 여부",
      attendances: [
        { id: "visit", label: "직접 조문" },
        { id: "absent", label: "방문 어려움 · 계좌·모바일" }
      ],
      table: {
        family: {
          visit: cell(100000, 300000, 200000, "친척은 10만~30만 원이 일반적이에요. 가까운 가족·형제는 더 내기도 해요."),
          absent: cell(100000, 200000, 100000, "가족·친척은 직접 조문하지 못해도 참석 때와 비슷하게 마음을 전해요.")
        },
        friend: {
          visit: cell(50000, 100000, 100000, "가까운 친구·선후배는 10만 원 안팎이 흔해요. 2026년 5월 설문에서 적정 조의금 평균은 9만 5,300원, 10만 원이 61.8%였어요."),
          absent: cell(50000, 100000, 100000, "직접 조문하지 못해도 조의금은 낮추지 않는 것이 관례예요. 계좌이체·모바일 부의로 마음을 전하고 위로 메시지를 보내세요.")
        },
        coworker: {
          visit: cell(50000, 100000, 50000, "직장 동료·일반 지인은 5만 원이 무난해요. 같은 팀이라 친하면 10만 원, 팀 단위로 모아 낼 때는 그 방식에 맞춰요."),
          absent: cell(50000, 100000, 50000, "방문이 어려우면 5만 원을 계좌이체·모바일 부의로 보내고, 팀 이름이나 본인 이름을 남겨요.")
        },
        neighbor: {
          visit: cell(30000, 50000, 50000, "먼 지인·거래처는 3만~5만 원이 통상 범위예요. 부고만 받은 사이라면 마음만 전해도 괜찮아요."),
          absent: cell(30000, 50000, 30000, "부고만 받은 사이라면 조의금 없이 위로의 말만 전해도 괜찮아요.")
        }
      },
      attNotes: {
        visit: "직접 조문하면 조의금과 함께 짧은 위로의 말을 전해요. 식사 여부보다 조문 여부가 기준이에요.",
        absent: "조문이 어려워도 조의금은 낮추지 않는 것이 관례예요. 계좌이체·모바일 부의로 마음을 전하고 ‘삼가 고인의 명복을 빕니다’ 메시지를 보내요."
      },
      generalNote: "조의금은 새 지폐로 흰 봉투에 넣고, 조문객이 적은 시간을 골라 조용히 인사해요.",
      envelope: "앞면에 ‘賻 儀’(부의) 또는 ‘謹 弔’(근조)라고 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름·소속을 적어요. 흰 봉투에 새 지폐로 넣어요.",
      tips: [
        "검정·짙은 무채색 정장이나 단정한 옷을 입고, 화려한 색·액세서리·짙은 화장은 피해요.",
        "조문객이 적은 시간을 골라 조용히 인사하고, 조의금은 접수처에 전달해요.",
        "상주에게 큰 소리로 인사하기보다 고개 숙여 짧게 위로의 말을 건네요.",
        "조문이 어려우면 계좌이체나 모바일 부의로 마음을 전하고 ‘삼가 고인의 명복을 빕니다’ 메시지를 남겨요."
      ]
    },
    {
      id: "dol", label: "돌잔치", inputLabel: "관계",
      inputs: [
        { id: "family", label: "가족·친척" },
        { id: "friend", label: "친한 친구" },
        { id: "coworker", label: "직장 동료" },
        { id: "neighbor", label: "이웃·지인" }
      ],
      attendanceLabel: "참석 여부",
      attendances: [
        { id: "meal", label: "참석 · 식사" },
        { id: "brief", label: "잠깐 인사 · 식사 X" },
        { id: "absent", label: "불참 · 송금만" }
      ],
      table: {
        family: {
          meal: cell(100000, 300000, 200000, "가까운 친척(삼촌·이모·고모 등)은 20만~50만 원, 일반 친척은 10만~20만 원이 흔해요. 집안 어른들과 금액을 맞추면 편해요."),
          brief: cell(100000, 200000, 100000, "잠깐 들러 인사만 해도 친척은 10만 원 이상 준비하는 경우가 많아요."),
          absent: cell(100000, 200000, 100000, "참석하지 못해도 친척은 10만~20만 원을 보내거나 선물을 따로 전해요.")
        },
        friend: {
          meal: cell(100000, 200000, 100000, "돌잔치에 간다면 현금 10만 원을 고려한다는 응답이 43.9%, 20만 원이 31.4%였어요(엠브레인 2025)."),
          brief: cell(50000, 100000, 50000, "잠깐 인사만 하고 온다면 5만~10만 원이면 충분해요."),
          absent: cell(50000, 100000, 50000, "불참하면 5만 원을 보내거나, 아주 친하면 선물을 따로 전해요.")
        },
        coworker: {
          meal: cell(50000, 100000, 100000, "같은 팀·자주 보는 동료는 5만~10만 원, 얼굴만 아는 동료는 3만~5만 원이면 충분해요. 팀 단위로 모아 낼 수도 있어요."),
          brief: cell(30000, 50000, 50000, "잠깐 들렀다 온다면 5만 원 안팎이면 충분해요."),
          absent: cell(30000, 50000, 30000, "불참하면 3만~5만 원이거나, 축하 메시지만 보내도 괜찮아요.")
        },
        neighbor: {
          meal: cell(30000, 50000, 50000, "지인·이웃은 5만 원이 무난해요."),
          brief: cell(30000, 50000, 30000, "잠깐 들렀다 온다면 3만~5만 원이면 충분해요."),
          absent: cell(30000, 50000, 30000, "불참하면 3만 원 안팎이나 축하 메시지만 보내도 괜찮아요.")
        }
      },
      attNotes: {
        meal: "참석해서 식사까지 한다면 식대를 고려해 관계 기준 이상으로 준비해요.",
        brief: "잠깐 들러 인사만 하고 온다면 한 단계 낮춰도 좋아요. 선물만 전하고 와도 충분해요.",
        absent: "불참하면 한 단계 낮춰도 괜찮아요. 가까운 사이라면 선물을 따로 전하거나 축하 메시지를 보내요."
      },
      generalNote: "돌잔치 축의금은 공개 설문이 많지 않아 일반 관행과 2025년 조사(엠브레인)를 참고했어요. 돌반지·아기 옷 같은 선물로 대신해도 좋아요.",
      envelope: "앞면에 ‘祝 生辰’ 또는 ‘祝 成長’이라고 쓰고, 뒷면에 보내는 사람 이름을 적어요. 축하 카드를 함께 넣어도 좋아요.",
      tips: [
        "밝고 단정한 옷이면 충분해요. 아기 사진을 찍을 때는 주변에 양해를 구하고 플래시는 자제해요.",
        "식사 전에 부모에게 축하 인사를 건네고, 선물이 있으면 함께 전해요.",
        "현금 대신 돌반지·아기 옷·육아용품을 골라도 좋아요. 금값이 부담되면 현금 10만 원이 가장 흔해요."
      ]
    },
    {
      id: "housewarming", label: "집들이", inputLabel: "관계",
      inputs: [
        { id: "family", label: "가족·친척" },
        { id: "friend", label: "친한 친구" },
        { id: "coworker", label: "직장 동료" },
        { id: "neighbor", label: "이웃·지인" }
      ],
      attendanceLabel: "참석 여부",
      attendances: [
        { id: "meal", label: "초대받아 식사" },
        { id: "drop", label: "잠깐 들름 · 선물만" },
        { id: "absent", label: "불참 · 축하만" }
      ],
      table: {
        family: {
          meal: cell(50000, 100000, 50000, "가족·친척 집들이는 5만~10만 원 또는 그에 맞는 선물이 무난해요."),
          drop: cell(30000, 50000, 30000, "잠깐 들러 인사만 한다면 3만~5만 원 상당의 선물이면 충분해요."),
          absent: cell(30000, 50000, 30000, "참석하지 못해도 3만~5만 원 상당의 선물이나 축하 메시지를 전해요.")
        },
        friend: {
          meal: cell(30000, 100000, 50000, "친구 집들이는 3만~5만 원 상당의 선물·상품권·현금이 흔하고, 친하면 10만 원까지도 내요."),
          drop: cell(10000, 50000, 30000, "잠깐 들러 선물만 전하고 온다면 1만~5만 원 상당이면 충분해요."),
          absent: cell(10000, 30000, 30000, "축하 메시지만 보내도 충분해요. 보낸다면 1만~3만 원 상당의 선물이면 돼요.")
        },
        coworker: {
          meal: cell(30000, 50000, 50000, "직장 동료는 3만~5만 원 상당의 선물이나 상품권이 무난해요."),
          drop: cell(10000, 30000, 30000, "잠깐 들렀다 온다면 1만~3만 원 상당의 생활용품이면 충분해요."),
          absent: cell(10000, 30000, 30000, "불참하면 축하 메시지만 보내도 괜찮아요.")
        },
        neighbor: {
          meal: cell(30000, 50000, 30000, "이웃·지인은 3만~5만 원 상당이 무난해요."),
          drop: cell(10000, 30000, 10000, "이웃·지인은 1만~3만 원 상당의 생활용품(휴지·세제·화분 등)도 좋아요."),
          absent: cell(10000, 30000, 10000, "불참하면 축하 메시지만 보내도 충분해요.")
        }
      },
      attNotes: {
        meal: "초대받아 식사를 대접받는다면 현금·상품권 또는 3만~5만 원 상당의 선물이 무난해요.",
        drop: "잠깐 들러 선물만 전하고 올 거라면 1만~3만 원 상당의 생활용품이나 작은 현금도 괜찮아요.",
        absent: "불참하면 축하 메시지만 보내도 충분해요. 보낸다면 3만 원 안팎의 선물·상품권이면 돼요."
      },
      generalNote: "집들이는 보통 결혼식·돌잔치보다 가볍게 준비해요. 음식을 대접받는 자리이니 작은 선물 하나로 충분해요.",
      envelope: "봉투에 ‘집들이’ 또는 ‘祝 新居’라고 적고 뒷면에 이름을 남겨요. 현금보다 생활용품 선물이면 카드에 짧은 메시지를 적어요.",
      tips: [
        "평소보다 깔끔한 옷이면 충분해요. 초대받은 시간에 맞춰 도착하고 너무 늦게까지 머물지 않아요.",
        "음식을 대접받는 자리이니 손님은 현금·상품권·생활용품(휴지·세제·화분 등) 선물로 마음을 전해요.",
        "집 안 구경은 허락을 받고, 신발은 현관에서 정리해요."
      ]
    }
  ];

  /* 설날 세뱃돈 상황: 나이대(inputs)만 고르고 참석 여부 없음 */
  (function buildSeollalSituation() {
    var inputs = [];
    var table = {};
    SEOLLAL_2027.ages.forEach(function (a) {
      inputs.push({ id: a.id, label: a.label });
      var row = {};
      row._ = cell(a.min, a.max, a.rep, a.note, a.skip ? { skip: true } : null);
      table[a.id] = row;
    });
    guideSituations.push({
      id: "seollal", label: "설날 세뱃돈", inputLabel: "나이대",
      inputs: inputs, attendanceLabel: "", attendances: [],
      table: table, attNotes: {},
      generalNote: "나이대별로 흔히 주고받는 금액이에요. 정해진 기준은 없으니 집안 형편과 관행에 맞추세요.",
      envelope: "봉투 앞면에 ‘祝 新年’이라고 쓰거나, 봉투 없이 ‘새해 복 많이 받아라’ 한마디와 함께 새 지폐로 건네요.",
      tips: [
        "새 지폐를 준비해 봉투에 넣으면 아이가 더 반가워해요. 미취학 아동 것은 부모가 맡아 두는 경우가 많아요.",
        "형제·친척 간에 금액을 미리 비슷하게 맞추면 서로 부담이 적어요.",
        "성인이 된 대학생·취업준비생에게는 금액을 줄이거나 세뱃돈 대신 식사·응원의 메시지를 건네도 좋아요."
      ]
    });
  })();

  function getSituation(id) {
    for (var i = 0; i < guideSituations.length; i++) if (guideSituations[i].id === id) return guideSituations[i];
    return null;
  }
  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function recommend(situationId, inputId, attendanceId) {
    var sit = getSituation(situationId) || guideSituations[0];
    var input = findById(sit.inputs, inputId) || sit.inputs[0];
    var att = null;
    if (sit.attendances && sit.attendances.length) {
      att = findById(sit.attendances, attendanceId) || sit.attendances[0];
    }
    var row = sit.table[input.id] || sit.table[sit.inputs[0].id];
    var c = row[att ? att.id : "_"];
    if (!c) throw new Error("guide cell missing: " + sit.id + "/" + input.id + "/" + (att ? att.id : "_"));

    var reasons = [];
    if (c.note) reasons.push(c.note);
    if (att && sit.attNotes && sit.attNotes[att.id]) reasons.push(sit.attNotes[att.id]);
    if (!att && sit.noAttNote) reasons.push(sit.noAttNote);
    if (sit.generalNote) reasons.push(sit.generalNote);

    var cautions = [];
    if ((sit.id === "wedding" || sit.id === "funeral") && c.rep > 50000) {
      cautions.push("받는 분이 공직자 등이고 직무관련성이 있다면 청탁금지법상 " + (sit.id === "funeral" ? "조의금" : "축의금") + "은 5만 원이 상한이라 이 금액을 넘길 수 없어요. 아래 ‘청탁금지법’ 안내를 확인하세요.");
    }

    return {
      ok: true,
      situationId: sit.id, situationLabel: sit.label,
      inputCaption: sit.inputLabel, inputId: input.id, inputLabel: input.label,
      attendanceId: att ? att.id : null, attendanceLabel: att ? att.label : "",
      hasAttendance: !!(sit.attendances && sit.attendances.length),
      min: c.min, max: c.max, rep: c.rep,
      rangeText: rangeText(c.min, c.max),
      repText: formatKRW(c.rep),
      skipAllowed: !!c.skip,
      reasons: reasons,
      cautions: cautions,
      envelope: sit.envelope,
      tips: sit.tips.slice(),
      kicker: [sit.label, input.label, att ? att.label : ""].filter(Boolean).join(" · ")
    };
  }

  function seollalShareText() {
    var s = SEOLLAL_2027;
    var lines = [];
    lines.push("[2027 설날 세뱃돈·명절 용돈 가이드]");
    lines.push("설날 " + s.seollalDateLabel + " · 연휴 " + s.holidayRangeText);
    s.ages.forEach(function (a) {
      lines.push("· " + a.label + " " + shortRange(a.min, a.max) + (a.skip ? " (생략도 괜찮아요)" : ""));
    });
    lines.push("· 부모님 용돈 " + shortRange(s.parents[0].min, s.parents[0].max) + " (한 분당 · 2026년 설 평균 약 22만 7천 원)");
    lines.push("※ 설문·관례를 바탕으로 한 참고용 금액이에요. 공직자 등 직무관련자는 청탁금지법상 축의금·조의금 5만 원 한도.");
    lines.push("→ " + s.shareUrl);
    return lines.join("\n");
  }

  /* ====================== 공개 API ====================== */
  var api = {
    STORAGE_KEY: STORAGE_KEY,
    BACKUP_APP: BACKUP_APP,
    BACKUP_VERSION: BACKUP_VERSION,
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_AMOUNT: MAX_AMOUNT,
    MAX_NAME_LEN: MAX_NAME_LEN,
    MAX_MEMO_LEN: MAX_MEMO_LEN,
    TYPES: TYPES,
    DIRECTIONS: DIRECTIONS,
    typeLabel: typeLabel,
    dirLabel: dirLabel,
    isValidDate: isValidDate,
    todayISO: todayISO,
    parseAmount: parseAmount,
    formatNumber: formatNumber,
    formatKRW: formatKRW,
    formatSignedKRW: formatSignedKRW,
    rangeText: rangeText,
    shortRange: shortRange,
    validateEntry: validateEntry,
    sortEntries: sortEntries,
    addEntry: addEntry,
    updateEntry: updateEntry,
    removeEntry: removeEntry,
    clearAll: clearAll,
    hasSamples: hasSamples,
    clearSamples: clearSamples,
    sampleEntries: sampleEntries,
    addSamples: addSamples,
    filterEntries: filterEntries,
    summarize: summarize,
    csvEscape: csvEscape,
    toCSV: toCSV,
    toBackupJSON: toBackupJSON,
    parseBackup: parseBackup,
    mergeEntries: mergeEntries,
    serialize: serialize,
    deserialize: deserialize,
    SEOLLAL_2027: SEOLLAL_2027,
    GUIDE: {
      situations: guideSituations,
      seollal2027: SEOLLAL_2027,
      getSituation: getSituation,
      recommend: recommend,
      seollalShareText: seollalShareText
    },
    recommend: recommend,
    seollalShareText: seollalShareText
  };

  if (typeof module === "object" && module && module.exports) module.exports = api;
  root.GiftLedgerCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
