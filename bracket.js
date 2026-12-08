// 대진표 탭(CSV)을 읽어 날짜별 대진표로 바꾼다.
// 탭 양식: 날짜마다 한 덩어리. "2026년 12월 11일 대진표" 제목 줄 → "1코트 2코트 … 대기자" 줄 → 라운드마다 2줄.
// 코트 칸은 2열 x 2줄. 왼쪽 열 두 명이 한 팀, 오른쪽 열 두 명이 한 팀. 그 오른쪽 칸(첫 줄)에 남복·여복·혼복 라벨.
(function (root) {
  function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else { inQuotes = false; }
        } else { cell += ch; }
      } else if (ch === '"') { inQuotes = true; }
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else { cell += ch; }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  const squash = (s) => (s || '').replace(/\s+/g, '');
  const pad = (n) => String(n).padStart(2, '0');
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const DATE_RE = /(?:(\d{4})\s*[년.\-/]\s*)?(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/;

  // 한국 시간 기준 오늘 (UTC 필드에 한국 날짜를 담은 Date)
  function kstToday(now) {
    const k = new Date((now || new Date()).getTime() + 9 * 3600 * 1000);
    return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()));
  }
  const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

  // 오늘이 금요일이면 오늘, 아니면 다가오는 금요일
  function upcomingFriday(now) {
    const t = kstToday(now);
    t.setUTCDate(t.getUTCDate() + ((5 - t.getUTCDay() + 7) % 7));
    return iso(t);
  }

  // 제목 칸에서 날짜를 읽는다. 연도가 없으면 "일주일 뒤보다 늦지 않은 가장 가까운 해"로 본다.
  function readDate(text, now) {
    const m = (text || '').match(DATE_RE);
    if (!m) return null;
    const mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    let y = Number(m[1]);
    if (!y) {
      const limit = kstToday(now);
      limit.setUTCDate(limit.getUTCDate() + 7);
      y = limit.getUTCFullYear();
      if (Date.UTC(y, mo - 1, da) > limit.getTime()) y--;
    }
    const d = new Date(Date.UTC(y, mo - 1, da));
    return { iso: iso(d), label: `${mo}월 ${da}일`, day: DAYS[d.getUTCDay()] };
  }

  function courtsIn(row) {
    const found = [];
    row.forEach((c, j) => {
      const m = squash(c).match(/^(\d+)코트$/);
      if (m) found.push({ court: Number(m[1]), col: j });
    });
    return found;
  }

  function parseBlock(rows, header, end) {
    const cell = (r, c) => (r < end && rows[r] && rows[r][c]) || '';
    const courts = courtsIn(rows[header]);
    const waitCol = rows[header].findIndex((c) => squash(c) === '대기자');
    const waitingIn = (r) => (waitCol >= 0 && r < end ? (rows[r] || []).slice(waitCol).filter(Boolean) : []);
    const hasContent = (r) =>
      courts.some(({ col }) => cell(r, col) || cell(r, col + 1)) || waitingIn(r).length > 0;

    const rounds = [];
    for (let i = header + 1; i < end; ) {
      if (!hasContent(i)) { i++; continue; }
      const matches = [];
      for (const { court, col } of courts) {
        const tl = cell(i, col), tr = cell(i, col + 1), bl = cell(i + 1, col), br = cell(i + 1, col + 1);
        if (tl || tr || bl || br) {
          // 코트 칸 바로 오른쪽 칸에 짧은 글자가 있으면 경기 구분 라벨(남복·여복·혼복 등)
          const free = !courts.some((c) => c.col === col + 2) && col + 2 !== waitCol;
          const kind = free ? cell(i, col + 2) : '';
          matches.push({ court, teams: [[tl, bl].filter(Boolean), [tr, br].filter(Boolean)], kind: kind.length <= 4 ? kind : '' });
        }
      }
      const waiting = [...waitingIn(i), ...waitingIn(i + 1)];
      rounds.push({ no: rounds.length + 1, matches, waiting });
      i += 2;
    }

    const games = {}, waits = {};
    for (const r of rounds) {
      for (const m of r.matches) for (const t of m.teams) for (const p of t) games[p] = (games[p] || 0) + 1;
      for (const p of r.waiting) waits[p] = (waits[p] || 0) + 1;
    }
    const players = [...new Set([...Object.keys(games), ...Object.keys(waits)])]
      .sort((a, b) => a.localeCompare(b, 'ko'));
    const courtCount = rounds.reduce((n, r) => Math.max(n, r.matches.length), 0);
    return { rounds, players, games, waits, courtCount };
  }

  // 탭 전체 → 날짜별 대진표 목록(최신 날짜가 앞)
  function parseAll(rawRows, now) {
    const rows = rawRows.map((r) => r.map((c) => (c || '').trim()));
    const headers = [];
    rows.forEach((r, i) => { if (courtsIn(r).length) headers.push(i); });

    // 각 덩어리의 제목(날짜) 줄: 코트 줄 위로 올라가며 앞 덩어리 전까지 찾는다
    const titles = headers.map((h, k) => {
      const floor = k ? headers[k - 1] : -1;
      for (let i = h - 1; i > floor; i--) {
        for (const c of rows[i]) {
          const d = readDate(c, now);
          if (d) return { row: i, date: d };
        }
      }
      return { row: h, date: null };
    });

    const list = headers.map((h, k) => {
      const end = k + 1 < headers.length ? titles[k + 1].row : rows.length;
      const d = titles[k].date;
      return Object.assign(parseBlock(rows, h, end), {
        date: d ? d.iso : '', label: d ? d.label : '날짜 없음', day: d ? d.day : '',
      });
    }).filter((b) => b.rounds.length);

    const seen = new Set();
    return list
      .filter((b) => (seen.has(b.date) ? false : seen.add(b.date)))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  // 한 사람의 라운드별 일정
  function scheduleFor(bracket, name) {
    return bracket.rounds.map((r) => {
      for (const m of r.matches) {
        const idx = m.teams.findIndex((t) => t.includes(name));
        if (idx >= 0) {
          return {
            round: r.no, type: 'play', court: m.court, kind: m.kind || '',
            partner: m.teams[idx].filter((p) => p !== name),
            opponents: m.teams[1 - idx],
          };
        }
      }
      if (r.waiting.includes(name)) return { round: r.no, type: 'wait' };
      return { round: r.no, type: 'none' };
    });
  }

  const api = { parseCSV, parseAll, scheduleFor, upcomingFriday, readDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Bracket = api;
})(typeof window !== 'undefined' ? window : globalThis);
