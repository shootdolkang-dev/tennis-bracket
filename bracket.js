// 대진표 시트(CSV)를 읽어 라운드·코트·팀·대기자로 바꾼다.
// 시트 양식: "1코트 2코트 3코트 ... 대기자" 제목 줄 아래로, 라운드마다 2줄.
// 코트 칸은 2열 x 2줄. 왼쪽 열 두 명이 한 팀, 오른쪽 열 두 명이 한 팀.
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

  function parseBracket(rawRows) {
    const rows = rawRows.map((r) => r.map((c) => (c || '').trim()));
    const cell = (r, c) => (rows[r] && rows[r][c]) || '';

    let header = -1, courts = [], waitCol = -1;
    for (let i = 0; i < rows.length && header < 0; i++) {
      const found = [];
      rows[i].forEach((c, j) => {
        const m = squash(c).match(/^(\d+)코트$/);
        if (m) found.push({ court: Number(m[1]), col: j });
      });
      if (found.length) {
        header = i;
        courts = found;
        waitCol = rows[i].findIndex((c) => squash(c) === '대기자');
      }
    }
    if (header < 0) throw new Error('시트에서 "1코트" 같은 코트 제목 줄을 찾지 못했어요.');

    let date = '';
    for (let i = 0; i < header && !date; i++) {
      for (const c of rows[i]) {
        const m = c.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
        if (m) { date = `${Number(m[1])}월 ${Number(m[2])}일`; break; }
      }
    }

    const waitingIn = (r) => (waitCol >= 0 ? (rows[r] || []).slice(waitCol).filter(Boolean) : []);
    const hasContent = (r) =>
      courts.some(({ col }) => cell(r, col) || cell(r, col + 1)) || waitingIn(r).length > 0;

    const rounds = [];
    for (let i = header + 1; i < rows.length; ) {
      if (!hasContent(i)) { i++; continue; }
      const matches = [];
      for (const { court, col } of courts) {
        const tl = cell(i, col), tr = cell(i, col + 1), bl = cell(i + 1, col), br = cell(i + 1, col + 1);
        if (tl || tr || bl || br) {
          matches.push({ court, teams: [[tl, bl].filter(Boolean), [tr, br].filter(Boolean)] });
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

    return { date, rounds, players, games, waits };
  }

  // 한 사람의 라운드별 일정
  function scheduleFor(bracket, name) {
    return bracket.rounds.map((r) => {
      for (const m of r.matches) {
        const idx = m.teams.findIndex((t) => t.includes(name));
        if (idx >= 0) {
          return {
            round: r.no, type: 'play', court: m.court,
            partner: m.teams[idx].filter((p) => p !== name),
            opponents: m.teams[1 - idx],
          };
        }
      }
      if (r.waiting.includes(name)) return { round: r.no, type: 'wait' };
      return { round: r.no, type: 'none' };
    });
  }

  const api = { parseCSV, parseBracket, scheduleFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Bracket = api;
})(typeof window !== 'undefined' ? window : globalThis);
