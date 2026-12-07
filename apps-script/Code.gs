/**
 * 금요일 테니스 — 참가 체크로 대진표 자동 생성 (구글 시트용 Apps Script)
 *
 * 설치: 시트 > 확장 프로그램 > Apps Script 에 이 파일 내용을 붙여 넣고 저장 →
 *       시트를 새로고침 → 메뉴 "테니스 > 자동 생성 켜기" 를 한 번 실행.
 *
 * 참가자 탭: "이름" 제목 줄 오른쪽으로 금요일마다 날짜 열(체크박스).
 *            날짜 칸 바로 윗칸에 숫자를 적으면 그 주 코트 수.
 * 대진표 탭: 날짜별 덩어리를 최신이 위로 오게 쌓는다. 사이트가 이 탭을 읽는다.
 */
const CONFIG = {
  ROSTER_SHEET: '금요일 테니스 모임', // 참가자 탭 이름
  BRACKET_SHEET: '대진표',            // 대진표 탭 이름 (없으면 만든다)
  COURTS: 3,                          // 기본 코트 수
  ROUNDS: 4,                          // 라운드 수
  HOUR: 17,                           // 매주 금요일 자동 생성 시각
  TZ: 'Asia/Seoul',
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('테니스')
    .addItem('이번 주 대진표 지금 만들기', 'makeNow')
    .addItem('다음 금요일 참가 열 추가', 'addNextColumn')
    .addSeparator()
    .addItem('자동 생성 켜기 (매주 금 오후 5시)', 'install')
    .addToUi();
}

/** 한 번만 실행: 금요일 오후 5시 자동 실행을 걸고, 이번 주 참가 열과 대진표 탭을 준비한다. */
function install() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'weeklyBracket')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('weeklyBracket').timeBased()
    .onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(CONFIG.HOUR).nearMinute(0).inTimezone(CONFIG.TZ).create();
  bracketSheet_();
  addColumnFor_(upcomingFriday_());
  SpreadsheetApp.getUi().alert('매주 금요일 오후 5시쯤(5시~5시 15분) 대진표가 자동으로 만들어져요.');
}

/** 금요일 오후 5시에 자동 실행. 이미 그 날 대진표가 있으면 건드리지 않는다. */
function weeklyBracket() {
  const date = upcomingFriday_();
  if (!findBlock_(bracketSheet_(), date)) build_(date);
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + 7);
  addColumnFor_(next);
}

/** 메뉴: 이번 주(다가오는 금요일) 대진표를 지금 만든다. 있으면 물어보고 다시 만든다. */
function makeNow() {
  const ui = SpreadsheetApp.getUi();
  const date = upcomingFriday_();
  const sheet = bracketSheet_();
  const old = findBlock_(sheet, date);
  if (old) {
    const ok = ui.alert(title_(date) + '가 이미 있어요. 지우고 다시 만들까요?', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    sheet.deleteRows(old.start, old.count);
  }
  ui.alert(build_(date));
}

/** 메뉴: 다음 금요일 참가 열을 만든다(이번 주 열이 없으면 이번 주 것부터). */
function addNextColumn() {
  let date = upcomingFriday_();
  if (dateColumn_(readRoster_(), date) >= 0) date.setUTCDate(date.getUTCDate() + 7);
  SpreadsheetApp.getUi().alert(addColumnFor_(date) ? label_(date) + ' 열을 추가했어요.' : label_(date) + ' 열이 이미 있어요.');
}

// ───────────────────────── 시트 읽기·쓰기 ─────────────────────────

function ymd_(d) { return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }
function label_(d) { const p = ymd_(d); return p[1] + '월 ' + p[2] + '일'; }
function title_(d) { return ymd_(d)[0] + '년 ' + label_(d) + ' 대진표'; }

/** 한국 시간 기준, 오늘이 금요일이면 오늘, 아니면 다가오는 금요일 (UTC 필드에 날짜를 담는다) */
function upcomingFriday_() {
  const p = Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-M-d').split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7));
  return d;
}

function readRoster_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.ROSTER_SHEET) || ss.getSheets()[0];
  const values = sheet.getDataRange().getValues();
  const head = values.findIndex((r) => r.some((c) => String(c).trim() === '이름'));
  if (head < 0) throw new Error('참가자 탭에서 "이름" 제목 칸을 찾지 못했어요.');
  const find = (t) => values[head].findIndex((c) => String(c).trim() === t);
  return { sheet: sheet, values: values, head: head, nameCol: find('이름'), genderCol: find('성별'), tz: ss.getSpreadsheetTimeZone() };
}

/** 제목 줄에서 그 날짜 열을 찾는다. 날짜 서식 칸과 "12/11", "12월 11일" 글자 모두 인식. */
function dateColumn_(roster, date) {
  const want = ymd_(date);
  return roster.values[roster.head].findIndex((c) => {
    if (c instanceof Date) {
      const p = Utilities.formatDate(c, roster.tz, 'yyyy-M-d').split('-').map(Number);
      return p[1] === want[1] && p[2] === want[2];
    }
    const m = String(c).match(/(\d{1,2})\s*[\/.월\-]\s*(\d{1,2})/);
    return !!m && Number(m[1]) === want[1] && Number(m[2]) === want[2];
  });
}

function isChecked_(v) {
  if (v === true) return true;
  return ['true', 'o', 'ㅇ', 'v', 'y', '1', '참', '참석', '✓', '✔'].indexOf(String(v).trim().toLowerCase()) >= 0;
}

/** 참가 열을 성별(없으면 이름) 열 바로 오른쪽에 끼워 넣는다 → 가장 가까운 금요일이 항상 이름 옆. */
function addColumnFor_(date) {
  const roster = readRoster_();
  if (dateColumn_(roster, date) >= 0) return false;
  const after = (roster.genderCol >= 0 ? roster.genderCol : roster.nameCol) + 1; // 1부터 세는 열 번호
  const sheet = roster.sheet;
  sheet.insertColumnAfter(after);
  const col = after + 1;
  const p = ymd_(date);
  sheet.getRange(roster.head + 1, col).setValue(new Date(p[0], p[1] - 1, p[2])).setNumberFormat('M/d');
  let last = roster.head;
  roster.values.forEach((r, i) => { if (i > roster.head && String(r[roster.nameCol]).trim()) last = i; });
  if (last > roster.head) sheet.getRange(roster.head + 2, col, last - roster.head, 1).clearContent().insertCheckboxes();
  if (roster.head > 0) sheet.getRange(roster.head, col).clearContent().clearDataValidations();
  return true;
}

function bracketSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(CONFIG.BRACKET_SHEET) || ss.insertSheet(CONFIG.BRACKET_SHEET);
}

/** 대진표 탭 A열에서 그 날짜의 덩어리(제목 줄 ~ 다음 제목 줄 전)를 찾는다. */
function findBlock_(sheet, date) {
  const last = sheet.getLastRow();
  if (!last) return null;
  const col = sheet.getRange(1, 1, last, 1).getDisplayValues().map((r) => r[0].trim());
  const start = col.indexOf(title_(date));
  if (start < 0) return null;
  let end = col.findIndex((v, i) => i > start && /대진표$/.test(v));
  if (end < 0) end = last;
  return { start: start + 1, count: end - start };
}

/** 그 날짜 참가자를 읽어 대진표를 만들고 대진표 탭 맨 위에 쓴다. 결과 문장을 돌려준다. */
function build_(date) {
  const roster = readRoster_();
  const col = dateColumn_(roster, date);
  if (col < 0) return label_(date) + ' 참가 열이 없어요. 제목 줄에 날짜 열을 먼저 만들어 주세요.';

  const players = [];
  roster.values.forEach((r, i) => {
    const name = String(r[roster.nameCol]).trim();
    if (i > roster.head && name && isChecked_(r[col])) {
      players.push({ name: name, gender: roster.genderCol >= 0 ? String(r[roster.genderCol]).trim() : '' });
    }
  });
  if (players.length < 4) return label_(date) + ' 참가 체크가 ' + players.length + '명이라 대진표를 만들지 않았어요(4명부터).';

  const above = roster.head > 0 ? Number(roster.values[roster.head - 1][col]) : 0;
  const courts = Math.min(above >= 1 ? Math.floor(above) : CONFIG.COURTS, Math.floor(players.length / 4));
  const rounds = generateBracket(players, courts, CONFIG.ROUNDS, Math.random);
  const rows = toRows(title_(date), rounds, courts);

  const sheet = bracketSheet_();
  if (sheet.getLastRow()) sheet.insertRowsBefore(1, rows.length);
  if (sheet.getMaxColumns() < rows[0].length) sheet.insertColumnsAfter(sheet.getMaxColumns(), rows[0].length - sheet.getMaxColumns());
  sheet.getRange(1, 1, rows.length, rows[0].length).clearFormat().setValues(rows);
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(12);
  sheet.getRange(3, 1, 1, rows[0].length).setFontWeight('bold').setBackground('#D2E9FC');
  return title_(date) + '를 만들었어요. 참가 ' + players.length + '명 · 코트 ' + courts + '면 · ' + rounds.length + '라운드';
}

// ───────────────────────── 대진 짜기 (시트와 무관한 순수 함수) ─────────────────────────

/**
 * players: [{name, gender}] → [{matches: [{court, teams: [[a,b],[c,d]]}], waiting: [name]}]
 * - 게임 수가 적은 사람부터 코트에 넣어 게임 수를 고르게 맞춘다(쉬는 사람이 돌아가며 나온다).
 * - 같은 파트너·같은 상대가 되풀이되지 않게, 두 팀의 남녀 구성이 비슷하게 짠다.
 */
function generateBracket(players, courts, rounds, rng) {
  const rand = rng || Math.random;
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  };
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const games = {}, partner = {}, opponent = {}, woman = {};
  players.forEach((p) => { games[p.name] = 0; woman[p.name] = /^(여|f|w)/i.test(p.gender || '') ? 1 : 0; });
  const seats = courts * 4;

  const cost = (order) => {
    let c = 0;
    for (let k = 0; k < order.length; k += 4) {
      const a = order[k], b = order[k + 1], x = order[k + 2], y = order[k + 3];
      c += 10 * ((partner[key(a, b)] || 0) + (partner[key(x, y)] || 0));
      c += 2 * ((opponent[key(a, x)] || 0) + (opponent[key(a, y)] || 0) + (opponent[key(b, x)] || 0) + (opponent[key(b, y)] || 0));
      c += 3 * Math.abs(woman[a] + woman[b] - woman[x] - woman[y]);
    }
    return c;
  };

  const out = [];
  for (let r = 0; r < rounds; r++) {
    const order = shuffle(players.map((p) => p.name)).sort((a, b) => games[a] - games[b]);
    const playing = order.slice(0, seats), waiting = order.slice(seats);

    let best = null, bestCost = Infinity;
    for (let t = 0; t < 600 && bestCost > 0; t++) {
      const cand = shuffle(playing), c = cost(cand);
      if (c < bestCost) { best = cand; bestCost = c; }
    }

    const matches = [];
    for (let k = 0; k < best.length; k += 4) {
      const a = best[k], b = best[k + 1], x = best[k + 2], y = best[k + 3];
      partner[key(a, b)] = (partner[key(a, b)] || 0) + 1;
      partner[key(x, y)] = (partner[key(x, y)] || 0) + 1;
      [[a, x], [a, y], [b, x], [b, y]].forEach((q) => { opponent[key(q[0], q[1])] = (opponent[key(q[0], q[1])] || 0) + 1; });
      [a, b, x, y].forEach((n) => { games[n]++; });
      matches.push({ court: k / 4 + 1, teams: [[a, b], [x, y]] });
    }
    out.push({ matches: matches, waiting: waiting });
  }
  return out;
}

/** 대진표 탭에 쓸 줄들. 코트마다 2열+빈 열 1, 왼쪽 열 두 명이 한 팀·오른쪽 열 두 명이 한 팀. 끝에 빈 줄 2개. */
function toRows(title, rounds, courts) {
  const waitCol = courts * 3;
  const maxWait = rounds.reduce((n, r) => Math.max(n, r.waiting.length), 0);
  const width = waitCol + Math.max(1, maxWait);
  const blank = () => new Array(width).fill('');
  const rows = [blank(), blank(), blank()];
  rows[0][0] = title;
  for (let c = 0; c < courts; c++) rows[2][c * 3] = (c + 1) + '코트';
  rows[2][waitCol] = '대기자';
  rounds.forEach((r) => {
    const top = blank(), bottom = blank();
    r.matches.forEach((m) => {
      const c = (m.court - 1) * 3;
      top[c] = m.teams[0][0]; bottom[c] = m.teams[0][1];
      top[c + 1] = m.teams[1][0]; bottom[c + 1] = m.teams[1][1];
    });
    r.waiting.forEach((n, i) => { top[waitCol + i] = n; });
    rows.push(top, bottom, blank());
  });
  rows.push(blank());
  return rows;
}

if (typeof module !== 'undefined') module.exports = { generateBracket: generateBracket, toRows: toRows };
