/**
 * 금요일 테니스 — 참가 체크로 대진표 자동 생성 (구글 시트용 Apps Script)
 *
 * 설치: 시트 > 확장 프로그램 > Apps Script 에 이 파일 내용을 붙여 넣고 저장 →
 *       시트를 새로고침 → 메뉴 "테니스 > 자동 생성 켜기" 를 한 번 실행.
 *
 * 참가자 탭: "이름" 제목 줄 오른쪽으로 금요일마다 날짜 열(체크박스).
 *            제목 줄 바로 아래 "코트수" 줄: 날짜 아래 칸에 숫자를 적으면 그 주 코트 수.
 *            비워 두면 참가 인원에 맞춰 2~3면으로 자동 결정(12명부터 3면).
 *            함께 읽는 열(제목 줄 이름으로 찾음, 없어도 됨):
 *              성별     여 / 남
 *              시작년월 2023-03, 2023.3, 2023 처럼 → 구력 계산 (USE_SKILL 이 꺼져 있으면 읽지 않음)
 *              실력     초급/중급/상급 또는 1~5 숫자. 비어 있으면 구력으로 대신함 (USE_SKILL 이 꺼져 있으면 읽지 않음)
 *              대회팀   같이 대회 나가는 두 사람에게 같은 글자(A, B …). "해당 없음"은 없는 것으로 봄
 *              대회팀 게임수  그 팀이 같은 편으로 뛸 게임 수. "전체"(매 게임) 또는 숫자. 비어 있으면 전체
 *            "참여인원" 줄: 새 날짜 열을 만들 때 체크 수를 세는 수식을 넣는다.
 *            게스트: 회원 아래 줄에 이름·성별·실력을 적고 그 날짜에 체크하면 회원과 똑같이 대진에 들어간다.
 * 대진표 탭: 날짜별 덩어리를 최신이 위로 오게 쌓는다. 사이트가 이 탭을 읽는다.
 *
 * 참가 신청(사이트의 "참가 신청" 탭): 이 스크립트를 웹 앱으로 배포하면, 회원이 사이트에서 이름을 고르고
 *   참가를 누를 때 참가자 탭의 체크가 바뀐다. 앞으로 WEEKS_AHEAD 주치 금요일을 받고, 금요일 CLOSE_HOUR 시에 마감.
 *   배포: Apps Script 오른쪽 위 "배포 > 새 배포 > 유형: 웹 앱 > 실행: 나 > 액세스: 모든 사용자".
 *   코드를 고친 뒤에는 "배포 관리 > 수정(연필) > 버전: 새 버전 > 배포" 를 해야 웹 앱에 반영된다.
 */
const CONFIG = {
  ROSTER_SHEET: '금요일 테니스 모임', // 참가자 탭 이름
  BRACKET_SHEET: '대진표',            // 대진표 탭 이름 (없으면 만든다)
  MIN_COURTS: 2,                      // 코트수 칸이 비었을 때: 최소 코트 수
  MAX_COURTS: 3,                      //                       최대 코트 수 (4명당 1면, 12명부터 3면)
  ROUNDS: 7,                          // 라운드 수 (8시~11시)
  USE_SKILL: false,                   // 실력·구력으로 팀 균형 맞추기. 지금은 끔(나중에 true로 바꾸면 실력·시작년월 열을 읽음)
  EARLY_COURTS: 2,                    // 3면인 날: 8시부터 쓸 수 있는 코트 수
  LATE_FROM_ROUND: 3,                 // 3면인 날: 나머지 코트(9시부터)는 이 라운드부터 배정
  TEAM_GAMES: Infinity,               // "대회팀 게임수" 칸이 비었을 때: Infinity = 전체(매 게임 같은 편). 숫자로 바꾸면 그 게임 수까지
  HOUR: 17,                           // 매주 금요일 자동 생성 시각
  WEEKS_AHEAD: 5,                     // 참가 신청을 받는 금요일 수(이번 주 포함)
  CLOSE_HOUR: 12,                     // 참가 신청 마감: 그 금요일 이 시각(낮 12시)
  GUEST_CLOSE_HOUR: 16,               // 게스트 추가 마감: 그 금요일 이 시각(오후 4시). 대진표 생성(HOUR)보다 앞이어야 한다
  TZ: 'Asia/Seoul',
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('테니스')
    .addItem('이번 주 대진표 지금 만들기', 'makeNow')
    .addItem('날짜 골라서 대진표 만들기 (지난 주 등)', 'makeForDate')
    .addItem('앞으로 5주 참가 열 만들기', 'addNextColumn')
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
  ensureCourtRow_();
  ensureWeeks_();
  SpreadsheetApp.getUi().alert('매주 금요일 오후 5시쯤(5시~5시 15분) 대진표가 자동으로 만들어져요.');
}

/** 금요일 오후 5시에 자동 실행. 이미 그 날 대진표가 있으면 건드리지 않는다. */
function weeklyBracket() {
  const date = upcomingFriday_();
  if (!findBlock_(bracketSheet_(), date)) build_(date);
  ensureWeeks_();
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

/** 메뉴: 날짜를 입력받아 그 날짜 열의 체크로 대진표를 만든다(지난 주 기록 남기기 등). */
function makeForDate() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('어느 날짜 대진표를 만들까요?', '참가자 탭 제목 줄에 있는 날짜를 적어 주세요. 예: 26.12.04', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const p = headerDate(res.getResponseText());
  if (!p) { ui.alert('날짜를 읽지 못했어요. 26.12.04 처럼 적어 주세요.'); return; }
  const year = p[0] ? (p[0] < 100 ? 2000 + p[0] : p[0]) : ymd_(upcomingFriday_())[0];
  const date = new Date(Date.UTC(year, p[1] - 1, p[2]));
  const sheet = bracketSheet_();
  const old = findBlock_(sheet, date);
  if (old) {
    const ok = ui.alert(title_(date) + '가 이미 있어요. 지우고 다시 만들까요?', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    sheet.deleteRows(old.start, old.count);
  }
  ui.alert(build_(date));
}

/** 메뉴: 앞으로 WEEKS_AHEAD 주치 금요일 참가 열을 만든다(이미 있는 날짜는 건너뜀). */
function addNextColumn() {
  const made = ensureWeeks_();
  SpreadsheetApp.getUi().alert(made.length ? made.join(', ') + ' 열을 추가했어요.' : '앞으로 ' + CONFIG.WEEKS_AHEAD + '주 참가 열이 이미 다 있어요.');
}

/** 이번 주부터 WEEKS_AHEAD 주치 금요일 열이 없으면 만든다. 만든 날짜 이름들을 돌려준다. */
function ensureWeeks_() {
  const made = [];
  for (let k = 0; k < CONFIG.WEEKS_AHEAD; k++) {
    const d = upcomingFriday_();
    d.setUTCDate(d.getUTCDate() + 7 * k);
    if (addColumnFor_(d)) made.push(label_(d));
  }
  return made;
}

// ───────────────────────── 참가 신청 (웹 앱) ─────────────────────────

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 사이트가 참가 현황을 읽는다. */
function doGet() {
  try { return json_(joinState_()); } catch (err) { return json_({ ok: false, error: String(err && err.message || err) }); }
}

/**
 * 사이트가 참가/취소를 보낸다. 본문: {"name": "이름", "date": "2026-12-11", "attend": true}
 * 게스트 추가·변경: {"action": "guest", "name": "이름", "gender": "남"|"여", "dates": ["2026-12-11", …]}
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  let out;
  try {
    lock.waitLock(15000);
    const req = JSON.parse(e.postData.contents);
    const name = String(req.name || '').trim();
    out = req.action === 'guest'
      ? setGuest_(name, String(req.gender || '').trim(), Array.isArray(req.dates) ? req.dates.map(String) : [])
      : setAttend_(name, String(req.date || ''), req.attend === true);
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  } finally {
    try { lock.releaseLock(); } catch (err) { /* 이미 풀림 */ }
  }
  return json_(out);
}

/** 지금 시각(한국)을 yyyymmddHH 숫자로. 마감 비교용. */
function nowKey_() { return Number(Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyyMMddHH')); }

/** 날짜 열 → "2026-12-11" */
function dateStr_(d) {
  const two = (n) => ('0' + n).slice(-2);
  return d.ymd[0] + '-' + two(d.ymd[1]) + '-' + two(d.ymd[2]);
}

/** 참가 신청을 받는 날짜 열: 오늘 이후, 가까운 날부터 WEEKS_AHEAD 개 */
function joinDates_(roster, today) {
  return dateColumns_(roster).filter((d) => d.key >= today).sort((a, b) => a.key - b.key).slice(0, CONFIG.WEEKS_AHEAD);
}

/** 성별 칸 → 'M' | 'F' | '' */
function genderCode_(v) {
  const g = String(v == null ? '' : v).trim();
  return /^(여|f|w)/i.test(g) ? 'F' : /^(남|m)/i.test(g) ? 'M' : '';
}

/**
 * 참가 현황: 오늘 이후 금요일 열(가까운 날부터 WEEKS_AHEAD 개)과 날짜별 참가자 이름, 고를 수 있는 이름 목록.
 * 이름과 성별(이름 칩 색용)만 내보낸다. 실력·시작년월 등 다른 열은 내보내지 않는다.
 * guests: 받는 날짜 중 하루라도 체크된 게스트 [{name, gender, dates}]
 */
function joinState_() {
  const roster = readRoster_();
  const now = nowKey_(), today = Math.floor(now / 100);
  const nameOf = (r) => String(r[roster.nameCol]).trim();
  const members = [], genders = {};
  roster.values.forEach((r, i) => {
    if (!roster.isMember(r, i)) return;
    const name = nameOf(r);
    const g = roster.genderCol >= 0 ? genderCode_(r[roster.genderCol]) : '';
    if (g && !genders[name]) genders[name] = g;
    if (!roster.isGuest(r) && members.indexOf(name) < 0) members.push(name);
  });
  const cols = joinDates_(roster, today);
  const dates = cols.map((d) => {
    const names = [];
    roster.values.forEach((r, i) => {
      const name = nameOf(r);
      if (roster.isMember(r, i) && isChecked_(r[d.col]) && names.indexOf(name) < 0) names.push(name);
    });
    return {
      date: dateStr_(d), names: names,
      closed: now >= d.key * 100 + CONFIG.CLOSE_HOUR,
      guestClosed: now >= d.key * 100 + CONFIG.GUEST_CLOSE_HOUR,
    };
  });
  const guests = [];
  roster.values.forEach((r, i) => {
    if (!roster.isMember(r, i) || !roster.isGuest(r)) return;
    const on = cols.filter((d) => isChecked_(r[d.col])).map(dateStr_);
    if (on.length) guests.push({ name: nameOf(r), gender: genders[nameOf(r)] || '', dates: on });
  });
  return { ok: true, closeHour: CONFIG.CLOSE_HOUR, guestCloseHour: CONFIG.GUEST_CLOSE_HOUR, members: members, genders: genders, guests: guests, dates: dates };
}

/**
 * 게스트를 추가하거나(빈 게스트 줄에 이름·성별을 적고 날짜 체크), 같은 이름의 게스트가 있으면 날짜를 바꾼다.
 * 게스트 마감(GUEST_CLOSE_HOUR) 전 날짜만 바꾼다(dates 에 든 날짜는 체크, 빠진 날짜는 해제). 마감된 날짜의 체크는 건드리지 않는다.
 * 빈 줄이 없으면, 앞으로의 날짜에 체크가 하나도 없는(지난 주에 왔던) 게스트 줄을 덮어쓴다.
 */
function setGuest_(name, gender, dates) {
  const roster = readRoster_();
  if (!name) throw new Error('게스트 이름을 적어 주세요.');
  if (name.length > 12) throw new Error('이름은 12자까지 적을 수 있어요.');
  if (gender !== '남' && gender !== '여') throw new Error('성별을 골라 주세요.');
  const now = nowKey_(), today = Math.floor(now / 100);
  const open = joinDates_(roster, today).filter((d) => now < d.key * 100 + CONFIG.GUEST_CLOSE_HOUR);
  const want = open.filter((d) => dates.indexOf(dateStr_(d)) >= 0);
  if (want.length !== dates.length) throw new Error('마감됐거나 신청을 받지 않는 날짜가 있어요. 새로고침해 주세요.');
  const v = roster.values, nameOf = (r) => String(r[roster.nameCol]).trim();
  if (v.some((r, i) => roster.isMember(r, i) && !roster.isGuest(r) && nameOf(r) === name)) {
    throw new Error('회원과 같은 이름이에요. 다른 이름으로 적어 주세요.');
  }
  const rows = [];
  v.forEach((r, i) => { if (i > roster.head && roster.isGuest(r)) rows.push(i); });
  if (!rows.length) throw new Error('시트에 게스트 줄이 없어요. 운영자에게 알려 주세요.');
  const upcoming = dateColumns_(roster).filter((d) => d.key >= today);
  let row = rows.filter((i) => nameOf(v[i]) === name)[0];
  if (row === undefined) {
    if (!want.length) throw new Error('참가할 날짜를 골라 주세요.');
    row = rows.filter((i) => nameOf(v[i]) === '')[0];
    if (row === undefined) row = rows.filter((i) => !upcoming.some((d) => isChecked_(v[i][d.col])))[0];
    if (row === undefined) throw new Error('게스트 자리가 꽉 찼어요. 운영자에게 알려 주세요.');
  }
  roster.sheet.getRange(row + 1, roster.nameCol + 1).setValue(name);
  if (roster.genderCol >= 0) roster.sheet.getRange(row + 1, roster.genderCol + 1).setValue(gender);
  open.forEach((d) => roster.sheet.getRange(row + 1, d.col + 1).setValue(want.indexOf(d) >= 0));
  SpreadsheetApp.flush();
  return joinState_();
}

/** 한 사람의 한 날짜 참가를 켜거나 끈다. 마감 뒤에는 바꿀 수 없다. 바뀐 뒤의 참가 현황을 돌려준다. */
function setAttend_(name, date, attend) {
  const roster = readRoster_();
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error('날짜를 읽지 못했어요.');
  const key = Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  const col = dateColumns_(roster).filter((d) => d.key === key)[0];
  if (!col) throw new Error('그 날짜는 아직 참가 신청을 받지 않아요.');
  if (nowKey_() >= key * 100 + CONFIG.CLOSE_HOUR) throw new Error('참가 신청이 마감됐어요. 운영자에게 알려 주세요.');
  const row = roster.values.findIndex((r, i) => roster.isMember(r, i) && !roster.isGuest(r) && String(r[roster.nameCol]).trim() === name);
  if (!name || row < 0) throw new Error('명단에 없는 이름이에요.');
  roster.sheet.getRange(row + 1, col.col + 1).setValue(attend);
  SpreadsheetApp.flush();
  return joinState_();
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
  const find = function () {
    const want = Array.prototype.slice.call(arguments);
    return values[head].findIndex((c) => want.indexOf(String(c).replace(/\s+/g, '')) >= 0);
  };
  const nameCol = find('이름');
  const label = (r) => String(r[nameCol]).replace(/\s+/g, '');
  const isCourtRow = (r) => label(r) === '코트수';
  const isCountRow = (r) => ['참여인원', '참여자수', '참가인원', '참가자수'].indexOf(label(r)) >= 0;
  return {
    sheet: sheet, values: values, head: head, tz: ss.getSpreadsheetTimeZone(),
    courtRow: values.findIndex((r, i) => i > head && isCourtRow(r)), // 없으면 -1
    countRow: values.findIndex((r, i) => i > head && isCountRow(r)), // 없으면 -1
    // 이름이 있는 줄은 회원이든 게스트든 모두 참가 대상. 코트수·참여인원 줄만 뺀다.
    isMember: (r, i) => i > head && label(r) !== '' && !isCourtRow(r) && !isCountRow(r),
    // 게스트 줄: 이름 왼쪽 칸(No.)이 "게스트"로 시작. 대진에는 들어가지만 참가 신청의 이름 목록에는 안 나온다.
    isGuest: (r) => r.slice(0, nameCol).some((c) => /^게스트/.test(String(c).trim())),
    nameCol: nameCol, genderCol: find('성별'), startCol: find('시작년월', '구력'),
    skillCol: find('실력', '레벨'), teamCol: find('대회팀', '대회파트너'),
    teamGamesCol: find('대회팀게임수', '같은편게임수', '팀게임수'),
  };
}

/** 시작년월 칸 → 구력(년). 날짜 서식, "2023-03", "2023.3", "23년 3월", "2023" 모두 인식. 못 읽으면 null. */
function yearsFrom_(v, now) {
  let y, m = 1;
  if (v instanceof Date) { y = v.getFullYear(); m = v.getMonth() + 1; }
  else {
    const t = String(v).match(/(\d{4}|\d{2})\s*[년.\-\/]?\s*(\d{1,2})?/);
    if (!t) return null;
    y = Number(t[1]); if (y < 100) y += 2000;
    if (t[2]) m = Number(t[2]);
  }
  if (!(y > 1950) || m < 1 || m > 12) return null;
  return Math.max(0, (now.getFullYear() - y) + (now.getMonth() + 1 - m) / 12);
}

/** 실력 점수 1~5. 실력 칸이 있으면 그 값, 없으면 구력으로 어림, 둘 다 없으면 3. */
function levelOf_(skill, start, now) {
  const t = String(skill).trim();
  const word = {
    '상': 5, '중상': 4, '중': 3, '중하': 2, '하': 1,
    '상급': 5, '중상급': 4, '중급': 3, '중금': 3, '초중급': 2, '초급': 1, '입문': 1,
  }[t.replace(/\s+/g, '')];
  if (word) return word;
  const n = Number(t);
  if (t && n >= 1 && n <= 5) return n;
  const yrs = yearsFrom_(start, now);
  if (yrs == null) return 3;
  return yrs < 1 ? 1 : yrs < 2 ? 2 : yrs < 4 ? 3 : yrs < 7 ? 4 : 5;
}

/** 제목 줄에서 그 날짜 열을 찾는다. 날짜 서식 칸과 "26.12.11", "12/11", "12월 11일" 글자 모두 인식. */
function dateColumn_(roster, date) {
  const want = ymd_(date);
  return roster.values[roster.head].findIndex((c) => {
    const p = c instanceof Date
      ? Utilities.formatDate(c, roster.tz, 'yyyy-M-d').split('-').map(Number)
      : headerDate(c);
    return !!p && p[1] === want[1] && p[2] === want[2] && (!p[0] || p[0] % 100 === want[0] % 100);
  });
}

/** 대회팀 칸 → 팀 이름. "해당 없음", "없음", "-", "x" 는 팀 없음. */
/** 제목 줄의 날짜 열들: [{col(0부터), key(yyyymmdd), ymd:[y,m,d]}], 왼쪽부터. 연도가 없으면 올해로 본다. */
function dateColumns_(roster) {
  const thisYear = Number(Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy'));
  const out = [];
  roster.values[roster.head].forEach((c, col) => {
    const p = c instanceof Date
      ? Utilities.formatDate(c, roster.tz, 'yyyy-M-d').split('-').map(Number)
      : headerDate(c);
    if (!p) return;
    const y = p[0] ? (p[0] < 100 ? 2000 + p[0] : p[0]) : thisYear;
    out.push({ col: col, key: y * 10000 + p[1] * 100 + p[2], ymd: [y, p[1], p[2]] });
  });
  return out;
}

/** 대회팀 게임수 칸 → 숫자. "전체", "매 게임", "모두" 는 제한 없음(Infinity). 비었거나 못 읽으면 null(기본값 사용). */
function teamGamesOf_(v) {
  const t = String(v).replace(/\s+/g, '');
  if (/^(전체|전부|모두|매게임|매번|항상|all)$/i.test(t)) return Infinity;
  const m = t.match(/^(\d+)(게임|회|번)?$/);
  return m ? Number(m[1]) : null;
}

function teamOf_(v) {
  const t = String(v).trim();
  return /^(해당\s*없음|없음|무|x|-|–)?$/i.test(t) ? '' : t;
}

function isChecked_(v) {
  if (v === true) return true;
  return ['true', 'o', 'ㅇ', 'v', 'y', '1', '참', '참석', '✓', '✔'].indexOf(String(v).trim().toLowerCase()) >= 0;
}

/** 제목 줄 바로 아래에 "코트수" 줄이 없으면 만든다(이름 칸에 '코트수'). */
function ensureCourtRow_() {
  const roster = readRoster_();
  if (roster.courtRow >= 0) return;
  const sheet = roster.sheet, row = roster.head + 2; // 새 줄의 줄 번호(1부터)
  sheet.insertRowAfter(roster.head + 1);
  sheet.getRange(row, 1, 1, sheet.getMaxColumns()).clearContent().clearDataValidations();
  sheet.getRange(row, roster.nameCol + 1).setValue('코트수');
}

/** 참가 열을 정보 열(이름·성별·시작년월·실력·대회팀) 바로 오른쪽에 끼워 넣는다 → 가장 가까운 금요일이 항상 정보 열 옆. */
function addColumnFor_(date) {
  ensureCourtRow_();
  const roster = readRoster_();
  if (dateColumn_(roster, date) >= 0) return false;
  const after = Math.max(roster.nameCol, roster.genderCol, roster.startCol, roster.skillCol, roster.teamCol, roster.teamGamesCol) + 1; // 정보 열의 끝(1부터 세는 열 번호)
  const sheet = roster.sheet;
  // 날짜 열 순서는 시트에 있는 대로 따른다(오래된 날짜가 왼쪽이면 오름차순, 최신이 왼쪽이면 내림차순).
  const p = ymd_(date), key = p[0] * 10000 + p[1] * 100 + p[2];
  const dates = dateColumns_(roster);
  const col = newDateColumn(dates, key, after);
  if (col > sheet.getMaxColumns()) sheet.insertColumnAfter(sheet.getMaxColumns()); // 시트 맨 끝이면 뒤에 붙인다
  else sheet.insertColumnBefore(col);
  const two = (n) => ('0' + n).slice(-2);
  sheet.getRange(roster.head + 1, col).setNumberFormat('@').setValue(two(p[0] % 100) + '.' + two(p[1]) + '.' + two(p[2])); // 26.12.18
  // 첫 회원 줄부터, 정보 열에 뭔가 적힌 마지막 줄까지 체크박스.
  // 이름이 아직 빈 게스트 자리(No. 칸에 "게스트2" 등)도 포함된다. 코트수·참여인원 줄은 뺀다.
  let first = -1, last = -1;
  roster.values.forEach((r, i) => {
    if (roster.isMember(r, i) && first < 0) first = i;
    if (i > roster.head && r.slice(0, after).some((c) => String(c).trim() !== '')) last = i;
  });
  if (first >= 0) {
    for (let i = first; i <= last; i++) {
      if (i !== roster.courtRow && i !== roster.countRow) sheet.getRange(i + 1, col).clearContent().insertCheckboxes();
    }
    if (roster.countRow >= 0) {
      // 게스트를 아래에 더 적어도 세어지도록 넉넉히 30줄 아래까지
      const a = sheet.getRange(first + 1, col).getA1Notation(), b = sheet.getRange(last + 31, col).getA1Notation();
      sheet.getRange(roster.countRow + 1, col).clearDataValidations().setNumberFormat('0').setFormula('=COUNTIF(' + a + ':' + b + ',TRUE)');
    }
  }
  sheet.getRange(roster.courtRow + 1, col).clearDataValidations().clearContent().setNumberFormat('0');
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

/**
 * 대진표 탭에서 새 덩어리가 들어갈 줄 번호를 정하고 자리를 만든다. 날짜가 최신인 덩어리가 위로 오게 한다.
 * (이번 주는 맨 위, 지난 날짜를 나중에 만들면 그보다 최신인 덩어리들 아래)
 */
function makeRoom_(sheet, date, count) {
  const last = sheet.getLastRow();
  if (!last) return 1;
  const p = ymd_(date), key = p[0] * 10000 + p[1] * 100 + p[2];
  const col = sheet.getRange(1, 1, last, 1).getDisplayValues().map((r) => r[0].trim());
  const older = col.findIndex((v) => {
    const m = v.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*대진표$/);
    return !!m && Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) < key;
  });
  if (older >= 0) { sheet.insertRowsBefore(older + 1, count); return older + 1; }
  const top = last + 3; // 맨 아래에 빈 줄 2개 띄우고
  const short = top + count - 1 - sheet.getMaxRows();
  if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
  return top;
}

/** 그 날짜 참가자를 읽어 대진표를 만들고 대진표 탭에 날짜순(최신이 위)으로 쓴다. 결과 문장을 돌려준다. */
function build_(date) {
  ensureCourtRow_();
  const roster = readRoster_();
  const col = dateColumn_(roster, date);
  if (col < 0) return label_(date) + ' 참가 열이 없어요. 제목 줄에 날짜 열을 먼저 만들어 주세요.';

  const players = [];
  const now = new Date();
  const at = (r, c) => (c >= 0 ? r[c] : '');
  const used = {};
  roster.values.forEach((r, i) => {
    if (roster.isMember(r, i) && isChecked_(r[col])) {
      // 같은 이름(예: "게스트" 두 줄)은 2, 3 … 을 붙여 구분
      const base = String(r[roster.nameCol]).trim();
      used[base] = (used[base] || 0) + 1;
      players.push({
        name: used[base] > 1 ? base + used[base] : base,
        gender: String(at(r, roster.genderCol)).trim(),
        level: CONFIG.USE_SKILL ? levelOf_(at(r, roster.skillCol), at(r, roster.startCol), now) : 3,
        team: teamOf_(at(r, roster.teamCol)),
        teamGames: teamGamesOf_(at(r, roster.teamGamesCol)),
      });
    }
  });
  if (players.length < 4) return label_(date) + ' 참가 체크가 ' + players.length + '명이라 대진표를 만들지 않았어요(4명부터).';

  const courts = courtCount(players.length, roster.values[roster.courtRow][col]);
  const plan = courtsByRound(courts, CONFIG.ROUNDS);
  const rounds = generateBracket(players, plan, CONFIG.ROUNDS, Math.random, CONFIG.TEAM_GAMES);
  const rows = toRows(title_(date), rounds, courts);

  const sheet = bracketSheet_();
  const top = makeRoom_(sheet, date, rows.length);
  if (sheet.getMaxColumns() < rows[0].length) sheet.insertColumnsAfter(sheet.getMaxColumns(), rows[0].length - sheet.getMaxColumns());
  sheet.getRange(top, 1, rows.length, rows[0].length).clearFormat().setValues(rows);
  sheet.getRange(top, 1).setFontWeight('bold').setFontSize(12);
  sheet.getRange(top + 2, 1, 1, rows[0].length).setFontWeight('bold').setBackground('#D2E9FC');
  const late = plan[0] < courts ? '(' + (plan[0] + 1) + '코트는 ' + CONFIG.LATE_FROM_ROUND + '라운드부터)' : '';
  return title_(date) + '를 만들었어요. 참가 ' + players.length + '명 · 코트 ' + courts + '면' + late + ' · ' + rounds.length + '라운드';
}

// ───────────────────────── 대진 짜기 (시트와 무관한 순수 함수) ─────────────────────────

/**
 * 새 날짜 열이 들어갈 자리(1부터 세는 열 번호. 그 자리에 열을 끼워 넣는다).
 * dates: 지금 있는 날짜 열 [{col(0부터), key}] 왼쪽부터. after: 정보 열의 끝(1부터).
 * 날짜 열이 2개 이상이고 왼쪽이 더 이른 날짜면 오름차순, 아니면 내림차순(최신이 왼쪽)을 유지한다.
 */
function newDateColumn(dates, key, after) {
  if (!dates.length) return after + 1;
  const asc = dates.length >= 2 && dates[0].key < dates[dates.length - 1].key;
  const hit = dates.filter((d) => (asc ? d.key > key : d.key < key))[0]; // 새 날짜가 그 앞에 와야 하는 첫 열
  return hit ? hit.col + 1 : dates[dates.length - 1].col + 2;
}

/** 제목 줄의 날짜 글자 → [년(없으면 0), 월, 일]. "26.12.11", "2026-12-11", "12/11", "12월 11일". 날짜가 아니면 null. */
function headerDate(text) {
  const t = String(text).trim();
  let m = t.match(/^(\d{4}|\d{2})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?$/);
  let p = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  if (!p) {
    m = t.match(/^(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?$/);
    p = m ? [0, Number(m[1]), Number(m[2])] : null;
  }
  return p && p[1] >= 1 && p[1] <= 12 && p[2] >= 1 && p[2] <= 31 ? p : null;
}

/**
 * 그 주 코트 수. 코트수 칸에 숫자가 있으면 그 값, 비었으면 인원에 맞춰 MIN~MAX 사이(4명당 1면).
 * 어느 쪽이든 4명이 안 되는 코트는 만들지 않는다.
 */
function courtCount(people, typed) {
  const fit = Math.floor(people / 4);
  const n = Math.floor(Number(typed));
  if (String(typed).trim() !== '' && n >= 1) return Math.min(n, fit);
  return Math.min(Math.max(fit, CONFIG.MIN_COURTS), CONFIG.MAX_COURTS, fit);
}

/**
 * 라운드별로 쓸 수 있는 코트 수. 3면 이상인 날은 일부 코트가 늦게(9시부터) 열려서,
 * LATE_FROM_ROUND 전 라운드는 EARLY_COURTS 면만 쓴다. 2면 이하인 날은 처음부터 전부 쓴다.
 */
function courtsByRound(courts, rounds) {
  const plan = [];
  for (let r = 1; r <= rounds; r++) {
    plan.push(courts > CONFIG.EARLY_COURTS && r < CONFIG.LATE_FROM_ROUND ? CONFIG.EARLY_COURTS : courts);
  }
  return plan;
}

/**
 * courts: 코트 수, 또는 라운드별 코트 수 배열(courtsByRound).
 * players: [{name, gender, level(1~5), team}] → [{matches: [{court, teams: [[a,b],[c,d]]}], waiting: [name]}]
 * 우선순위(위가 먼저):
 *  1. 인당 게임 수를 고르게 — 게임 수가 적은 사람부터 코트에 넣는다(차이 1 이내).
 *     게임 수가 같다면 직전 라운드에 쉰 사람이 또 쉬지 않게 한다(연속 대기 피하기).
 *  2. 대회팀은 teamGames 게임까지 같은 편으로.
 *  3. 남복은 남복끼리, 여복은 여복끼리. 안 되면 혼복 대 혼복.
 *     남복·여복 횟수가 한 사람에게 몰리지 않게, 남녀가 섞인 코트에 많이 들어간 사람은 다음엔 덜 들어가게 한다.
 *  4. 같은 파트너·같은 상대가 되풀이되지 않게. 여러 번 만날수록 감점이 커져서, 같은 상대를 계속 만나느니
 *     남복·여복을 한 번 양보하고 섞는다.
 *  5. 두 팀 실력 합이 비슷하게, 한 코트 안 실력 차가 크지 않게. (CONFIG.USE_SKILL 이 켜져 있을 때만. 꺼져 있으면 모두 같은 실력으로 봄)
 */
function generateBracket(players, courts, rounds, rng, teamGames) {
  const rand = rng || Math.random;
  const fallback = teamGames == null ? Infinity : teamGames;
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  };
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const names = players.map((p) => p.name);
  const games = {}, partner = {}, opponent = {}, woman = {}, level = {}, team = {}, want = {};
  players.forEach((p) => {
    games[p.name] = 0;
    woman[p.name] = /^(여|f|w)/i.test(p.gender || '') ? 1 : 0;
    level[p.name] = p.level >= 1 ? Number(p.level) : 3;
    team[p.name] = p.team || '';
    want[p.name] = p.teamGames == null ? null : p.teamGames;
  });
  const mates = (a, b) => team[a] !== '' && team[a] === team[b];
  // 두 사람 중 한 쪽에만 적혀 있어도 그 값을 쓴다. 둘 다 적혀 있으면 큰 값.
  const quota = (a, b) => (want[a] == null && want[b] == null ? fallback : Math.max(want[a] == null ? 0 : want[a], want[b] == null ? 0 : want[b]));
  const n = names.length;
  const pairs = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (mates(names[i], names[j])) pairs.push([names[i], names[j]]);
  const plan = Array.isArray(courts) ? courts : new Array(rounds).fill(courts);
  let seats = 0; // 이번 라운드에 코트에 들어가는 인원
  let rested = {}; // 직전 라운드에 쉰 사람
  const mixed = {}; // 남녀가 섞인 코트(혼복·믹스)에서 뛴 횟수
  let least = [0, 0]; // 그 횟수의 성별 최솟값 [남, 여]
  const over = (p) => (mixed[p] || 0) - least[woman[p]]; // 같은 성별에서 가장 적게 섞인 사람보다 몇 번 더 섞였나

  const pairCost = (a, b) => {
    const k = partner[key(a, b)] || 0;
    if (!mates(a, b)) return 30 * k * k; // 같은 파트너: 한 번만 되풀이돼도 크게 감점
    return k < quota(a, b) ? -200 : 12 * k + 15; // 목표를 채우기 전엔 강하게 묶고, 채운 뒤엔 다른 사람과 섞는다
  };
  // 같은 상대: 두 번까지는 가볍게, 세 번째부터 급격히
  const oppCost = (a, b) => { const k = opponent[key(a, b)] || 0; return 2 * k * k * k + (mates(a, b) ? 6 : 0); };
  const courtCost = (a, b, x, y) => {
    let c = pairCost(a, b) + pairCost(x, y) + oppCost(a, x) + oppCost(a, y) + oppCost(b, x) + oppCost(b, y);
    const w1 = woman[a] + woman[b], w2 = woman[x] + woman[y], w = w1 + w2;
    if (w === 2) c += w1 === 1 ? 20 : 50;      // 혼복 대 혼복 / 여복 대 남복
    else if (w === 1 || w === 3) c += 35;      // 한 명만 다른 성별
    if (w > 0 && w < 4) c += 20 * (over(a) + over(b) + over(x) + over(y)); // 섞인 코트는 덜 들어간 사람부터
    const la = level[a], lb = level[b], lx = level[x], ly = level[y];
    c += 5 * Math.abs(la + lb - lx - ly) + 2 * (Math.max(la, lb, lx, ly) - Math.min(la, lb, lx, ly));
    return c;
  };
  // 앞 seats명이 코트(4명씩), 나머지가 대기. 게임 수 합이 작을수록(=덜 뛴 사람이 뛸수록) 무조건 유리.
  const cost = (o) => {
    let c = 0;
    for (let k = 0; k < seats; k += 4) c += courtCost(o[k], o[k + 1], o[k + 2], o[k + 3]);
    for (let k = 0; k < seats; k++) c += 1000 * games[o[k]];
    for (let k = seats; k < n; k++) if (rested[o[k]]) c += 600; // 연달아 쉬면 감점(게임 수 고르게보다는 약하고 나머지보다는 강하게)
    // 목표를 못 채운 대회팀: 갈라지면(한 명만 뛰거나, 둘 다 뛰는데 다른 편) 큰 감점, 둘이 함께 쉬면 가점.
    for (let t = 0; t < pairs.length; t++) {
      const a = pairs[t][0], b = pairs[t][1];
      if ((partner[key(a, b)] || 0) >= quota(a, b)) continue;
      const ia = o.indexOf(a), ib = o.indexOf(b);
      const together = ia < seats && ib < seats && (ia >> 1) === (ib >> 1);
      if (ia >= seats && ib >= seats) c -= 250;            // 쉴 때도 둘이 같이 쉰다(나중에 한 명만 쉬어 갈라지는 걸 막는다)
      else if (!together) c += 150;
    }
    return c;
  };

  const out = [];
  for (let r = 0; r < rounds; r++) {
    seats = Math.min(plan[r], Math.floor(n / 4)) * 4;
    let best = null, bestCost = Infinity;
    for (let t = 0; t < 24; t++) {
      const o = shuffle(names);
      let cur = cost(o), improved = true;
      while (improved) {
        improved = false;
        for (let i = 0; i < seats; i++) {
          for (let j = i + 1; j < n; j++) {
            const tmp = o[i]; o[i] = o[j]; o[j] = tmp;
            const c = cost(o);
            if (c < cur) { cur = c; improved = true; } else { o[j] = o[i]; o[i] = tmp; }
          }
        }
      }
      if (cur < bestCost) { best = o.slice(); bestCost = cur; }
    }

    const matches = [];
    for (let k = 0; k < seats; k += 4) {
      const a = best[k], b = best[k + 1], x = best[k + 2], y = best[k + 3];
      partner[key(a, b)] = (partner[key(a, b)] || 0) + 1;
      partner[key(x, y)] = (partner[key(x, y)] || 0) + 1;
      [[a, x], [a, y], [b, x], [b, y]].forEach((q) => { opponent[key(q[0], q[1])] = (opponent[key(q[0], q[1])] || 0) + 1; });
      [a, b, x, y].forEach((p) => { games[p]++; });
      const w = woman[a] + woman[b] + woman[x] + woman[y];
      if (w > 0 && w < 4) [a, b, x, y].forEach((p) => { mixed[p] = (mixed[p] || 0) + 1; });
      matches.push({ court: k / 4 + 1, teams: [[a, b], [x, y]], kind: kindOf(woman[a] + woman[b], woman[x] + woman[y]) });
    }
    least = [Infinity, Infinity];
    names.forEach((p) => { least[woman[p]] = Math.min(least[woman[p]], mixed[p] || 0); });
    out.push({ matches: matches, waiting: best.slice(seats) });
    rested = {};
    best.slice(seats).forEach((p) => { rested[p] = 1; });
  }
  return out;
}

/** 한 경기의 구분. 두 팀의 여자 수로 정한다: 남자 넷=남복, 여자 넷=여복, 두 팀 모두 남녀 한 명씩=혼복, 그 밖=믹스. */
function kindOf(w1, w2) {
  if (w1 + w2 === 0) return '남복';
  if (w1 + w2 === 4) return '여복';
  if (w1 === 1 && w2 === 1) return '혼복';
  return '믹스';
}

/** 대진표 탭에 쓸 줄들. 코트마다 2열+라벨 열 1(남복·여복·혼복·믹스), 왼쪽 열 두 명이 한 팀·오른쪽 열 두 명이 한 팀. 끝에 빈 줄 2개. */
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
      top[c + 2] = m.kind || ''; // 코트 칸 오른쪽 빈 열에 남복·여복·혼복 라벨
    });
    r.waiting.forEach((n, i) => { top[waitCol + i] = n; });
    rows.push(top, bottom, blank());
  });
  rows.push(blank());
  return rows;
}

if (typeof module !== 'undefined') module.exports = { newDateColumn: newDateColumn, kindOf: kindOf, teamGamesOf_: teamGamesOf_, courtsByRound: courtsByRound, headerDate: headerDate, teamOf_: teamOf_, courtCount: courtCount, generateBracket: generateBracket, toRows: toRows, levelOf_: levelOf_, yearsFrom_: yearsFrom_ };
