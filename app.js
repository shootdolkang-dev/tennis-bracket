(function () {
  const cfg = window.BRACKET_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const useSample = params.has('sample') || !cfg.SHEET_CSV_URL;
  const STORE_KEY = 'tennis-bracket-me';

  let list = [];        // 날짜별 대진표, 최신이 앞
  let current = null;   // 지금 보고 있는 날짜의 대진표
  let friday = '';      // 이번 주 금요일 (YYYY-MM-DD)
  let me = params.get('me') || load();
  const joinUrl = cfg.JOIN_API_URL || '';
  let join = null;      // 참가 현황 {members, dates:[{date, closed, names}], closeHour}
  let joinBusy = false;
  let guestOpen = false; // 게스트 추가 칸이 열려 있는지
  let guest = { name: '', gender: '', dates: [] };
  let guestNote = '';
  // 성별에 따른 칩 테두리 색(참가 신청 웹 앱이 알려 준 이름만)
  const gClass = (p) => { const g = join && join.genders && join.genders[p]; return g === 'M' ? ' g-m' : g === 'F' ? ' g-f' : ''; };

  function load() { try { return localStorage.getItem(STORE_KEY) || ''; } catch (e) { return ''; } }
  function save(v) { try { localStorage.setItem(STORE_KEY, v); } catch (e) { /* 저장 불가 환경 */ } }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nameHtml = (p) => `<span class="name${p === me ? ' me' : ''}">${esc(p)}</span>`;
  const KIND = { '남복': 'm', '여복': 'w', '혼복': 'x' };
  const kindName = (k) => (k === '잡복' ? '믹스' : k); // 예전에 만든 대진표의 옛 라벨
  const kindTag = (k) => (k ? `<span class="tag kind kind-${KIND[k] || 'etc'}">${esc(kindName(k))}</span>` : '');
  const names = (arr) => arr.map(nameHtml).join('');

  async function fetchAll() {
    const url = useSample ? 'sample.csv' : cfg.SHEET_CSV_URL + (cfg.SHEET_CSV_URL.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('시트를 불러오지 못했어요 (' + res.status + ')');
    return Bracket.parseAll(Bracket.parseCSV(await res.text()));
  }

  function renderDates() {
    const box = $('dates');
    box.innerHTML = '';
    for (const b of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'date-chip';
      btn.setAttribute('aria-pressed', String(b === current));
      btn.innerHTML = `<span class="d">${esc(b.label)}</span><span class="w">${b.date === friday ? '이번 주' : esc(b.day) + '요일'}</span>`;
      btn.addEventListener('click', () => { current = b; render(); });
      box.appendChild(btn);
    }
    $('dates-wrap').hidden = list.length < 2;
  }

  function renderSummary() {
    $('day-title').textContent = `${current.label}${current.day ? ` (${current.day})` : ''}`;
    $('day-badge').hidden = current.date !== friday;
    $('stats').innerHTML = [
      ['참가', `${current.players.length}명`],
      ['라운드', `${current.rounds.length}`],
      ['코트', `${current.courtCount}면`],
    ].map(([k, v]) => `<div class="stat"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');
  }

  function renderNames() {
    const box = $('names');
    box.innerHTML = '';
    for (const p of current.players) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + gClass(p);
      b.setAttribute('aria-pressed', String(p === me));
      const n = current.games[p] || 0;
      b.innerHTML = `${esc(p)}<span class="chip-n">${n}</span>`;
      b.setAttribute('aria-label', `${p}, ${n}게임`);
      b.addEventListener('click', () => {
        me = p === me ? '' : p;
        save(me);
        render();
        if (me) $('mine').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      box.appendChild(b);
    }
  }

  function renderMine() {
    const sec = $('mine');
    if (!me || !current.players.includes(me)) {
      sec.hidden = true;
      $('pick-hint').textContent = '내 이름을 골라서 대진을 확인할 수 있어요. 숫자는 게임 수예요.';
      return;
    }
    sec.hidden = false;
    $('pick-hint').textContent = '다시 누르면 선택이 풀려요. 숫자는 게임 수예요.';
    $('mine-title').textContent = `${me}님 일정`;
    $('mine-summary').textContent = `게임 ${current.games[me] || 0} · 대기 ${current.waits[me] || 0}`;
    $('mine-list').innerHTML = Bracket.scheduleFor(current, me).map((s) => {
      const head = `<div class="round-no">${s.round}R</div>`;
      if (s.type === 'play') {
        return `<li>${head}<div class="mine-body">
          <div class="court-line"><span class="tag tag-accent">${s.court}코트</span>${kindTag(s.kind)}</div>
          <dl>
            <div><dt>파트너</dt><dd>${s.partner.length ? names(s.partner) : '—'}</dd></div>
            <div><dt>상대</dt><dd>${names(s.opponents)}</dd></div>
          </dl>
        </div></li>`;
      }
      if (s.type === 'wait') return `<li class="is-wait">${head}<div class="mine-body"><span class="tag">대기</span></div></li>`;
      return `<li class="is-wait">${head}<div class="mine-body muted">—</div></li>`;
    }).join('');
  }

  function renderAll() {
    $('all').innerHTML = current.rounds.map((r) => `
      <section class="round">
        <h3>${r.no}라운드</h3>
        <div class="matches">${r.matches.map((m) => `
          <div class="match${m.teams.some((t) => t.includes(me)) ? ' mine' : ''}">
            <div class="court"><span>${m.court}코트</span>${kindTag(m.kind)}</div>
            <div class="team">${names(m.teams[0])}</div>
            <div class="vs"><span>vs</span></div>
            <div class="team">${names(m.teams[1])}</div>
          </div>`).join('')}
        </div>
        ${r.waiting.length ? `<div class="waiting"><span class="tag">대기</span><div class="team">${names(r.waiting)}</div></div>` : ''}
      </section>`).join('');
  }

  function render() {
    renderDates();
    renderSummary();
    renderNames();
    renderMine();
    renderAll();
  }

  function notice(text) {
    $('notice').hidden = !text;
    $('notice').textContent = text || '';
  }

  async function start() {
    $('title').textContent = cfg.TITLE || '테니스';
    $('meta').innerHTML = [['일시', cfg.WHEN], ['장소', cfg.WHERE], ['안내', useSample ? '예시 데이터예요' : '']]
      .filter(([, v]) => v)
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    notice('');
    friday = Bracket.upcomingFriday();
    const [, fm, fd] = friday.split('-').map(Number);
    const pending = `${fm}월 ${fd}일 대진표는 금요일 오후 5시쯤 올라와요.`;
    try {
      const keep = current && current.date;
      list = await fetchAll();
      // 어느 날짜에도 없는 이름(예전에 고른 예시 이름 등)은 기억에서 지운다
      // (참가 신청을 쓰는 경우에는 회원 명단까지 보고 판단한다 → forgetUnknown)
      if (!joinUrl && me && !list.some((b) => b.players.includes(me))) { me = ''; save(''); }
      forgetUnknown();
      const thisWeek = list.find((b) => b.date === friday);
      current = list.find((b) => b.date === (keep || params.get('d'))) || thisWeek || list[0] || null;
      $('content').hidden = !current;
      if (!current) { notice(pending); return; }
      if (!thisWeek) notice(pending + ' 아래는 지난 대진표예요.');
      render();
    } catch (e) {
      $('content').hidden = true;
      notice(e.message + ' 잠시 후 새로고침해 주세요.');
    }
  }

  // ───────── 참가 신청 ─────────
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const hourText = (h) => (h === 12 ? '낮 12시' : h < 12 ? `오전 ${h}시` : `오후 ${h - 12}시`);

  // 대진표에도 회원 명단에도 없는 이름(예전에 고른 예시 이름 등)은 기억에서 지운다
  function forgetUnknown() {
    if (!me || !join) return;
    const known = join.members.includes(me) || list.some((b) => b.players.includes(me));
    if (!known) { me = ''; save(''); if (current) render(); }
  }

  function joinMsg(text) {
    $('join-msg').hidden = !text;
    $('join-msg').textContent = text || '';
  }

  async function joinCall(body) {
    const res = await fetch(joinUrl, body
      ? { method: 'POST', body: JSON.stringify(body) }   // 본문을 글자로 보내야 구글 쪽에서 막히지 않는다
      : { cache: 'no-store' });
    if (!res.ok) throw new Error('참가 현황을 불러오지 못했어요 (' + res.status + ')');
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || '요청을 처리하지 못했어요.');
    return data;
  }

  async function loadJoin() {
    if (!joinUrl) return;
    try {
      join = await joinCall();
      joinMsg('');
      forgetUnknown();
    } catch (e) {
      joinMsg(e.message + ' 잠시 후 새로고침해 주세요.');
    }
    renderJoin();
    if (current) render(); // 대진표 탭 이름 칩에도 성별 색
  }

  async function toggleJoin(date, attend) {
    if (joinBusy) return;
    if (!me || !join.members.includes(me)) {
      joinMsg('먼저 위에서 내 이름을 골라 주세요.');
      $('join-names').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    joinBusy = true;
    renderJoin();
    try {
      join = await joinCall({ name: me, date, attend });
      joinMsg('');
    } catch (e) {
      joinMsg(e.message);
      try { join = await joinCall(); } catch (e2) { /* 현황은 그대로 둔다 */ }
    }
    joinBusy = false;
    renderJoin();
  }

  const dateLabel = (date) => { const [, m, d] = date.split('-').map(Number); return `${m}월 ${d}일`; };

  async function submitGuest() {
    if (joinBusy) return;
    const name = guest.name.trim();
    const known = (join.guests || []).some((g) => g.name === name);
    if (!name) { guestNote = '게스트 이름을 적어 주세요.'; return renderJoin(); }
    if (!guest.gender) { guestNote = '성별을 골라 주세요.'; return renderJoin(); }
    if (!guest.dates.length && !known) { guestNote = '참가할 날짜를 골라 주세요.'; return renderJoin(); }
    joinBusy = true;
    guestNote = '';
    renderJoin();
    try {
      join = await joinCall({ action: 'guest', name, gender: guest.gender, dates: guest.dates });
      guestNote = guest.dates.length
        ? `${name}님을 ${guest.dates.map(dateLabel).join(', ')}에 게스트로 넣었어요.`
        : `${name}님의 참가를 취소했어요.`;
      guest = { name: '', gender: '', dates: [] };
    } catch (e) {
      guestNote = e.message;
      try { join = await joinCall(); } catch (e2) { /* 현황은 그대로 둔다 */ }
    }
    joinBusy = false;
    renderJoin();
  }

  // 게스트 추가 칸: 이름·성별·참가할 날짜. 이미 추가된 게스트를 누르면 그 사람의 날짜를 바꿀 수 있다.
  function renderGuest() {
    const box = $('guest-form');
    box.hidden = !guestOpen || !join.guests;
    box.innerHTML = '';
    if (box.hidden) return;
    // 게스트는 회원 마감(낮 12시) 뒤에도 게스트 마감(오후 4시)까지 넣을 수 있다
    const open = join.dates.filter((d) => !(d.guestClosed === undefined ? d.closed : d.guestClosed));
    guest.dates = guest.dates.filter((x) => open.some((d) => d.date === x));
    const chip = (text, cls, pressed, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + cls;
      b.setAttribute('aria-pressed', String(pressed));
      b.textContent = text;
      b.disabled = joinBusy;
      b.addEventListener('click', onClick);
      return b;
    };
    const field = (label) => {
      const f = document.createElement('div');
      f.className = 'field';
      f.innerHTML = `<span class="field-label">${label}</span>`;
      box.appendChild(f);
      return f;
    };
    const row = () => { const r = document.createElement('div'); r.className = 'chips'; return r; };

    if (join.guests.length) {
      const f = field('추가된 게스트 (누르면 날짜를 바꿀 수 있어요)');
      const r = row();
      for (const g of join.guests) {
        r.appendChild(chip(g.name, gClass(g.name), g.name === guest.name.trim(), () => {
          guest = { name: g.name, gender: g.gender === 'F' ? '여' : g.gender === 'M' ? '남' : '', dates: g.dates.slice() };
          guestNote = '';
          renderJoin();
        }));
      }
      f.appendChild(r);
    }

    const fn = field('게스트 이름');
    const input = document.createElement('input');
    input.id = 'guest-name';
    input.className = 'input';
    input.type = 'text';
    input.maxLength = 12;
    input.autocomplete = 'off';
    input.placeholder = '예: 홍길동';
    input.value = guest.name;
    input.disabled = joinBusy;
    input.addEventListener('input', () => { guest.name = input.value; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitGuest(); });
    fn.appendChild(input);

    const fg = field('성별');
    const rg = row();
    for (const [v, cls] of [['남', ' g-m'], ['여', ' g-f']]) {
      rg.appendChild(chip(v, cls, guest.gender === v, () => { guest.gender = v; renderJoin(); }));
    }
    fg.appendChild(rg);

    const fd = field(join.guestCloseHour ? `참가할 날짜 (금요일 ${hourText(join.guestCloseHour)}까지)` : '참가할 날짜');
    if (open.length) {
      const rd = row();
      for (const d of open) {
        rd.appendChild(chip(dateLabel(d.date), '', guest.dates.includes(d.date), () => {
          guest.dates = guest.dates.includes(d.date) ? guest.dates.filter((x) => x !== d.date) : guest.dates.concat(d.date);
          renderJoin();
        }));
      }
      fd.appendChild(rd);
    } else {
      fd.insertAdjacentHTML('beforeend', '<p class="muted small">지금 신청을 받는 날짜가 없어요.</p>');
    }

    const known = join.guests.some((g) => g.name === guest.name.trim());
    const act = document.createElement('div');
    act.className = 'guest-actions';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'join-btn';
    ok.setAttribute('aria-pressed', 'true');
    ok.textContent = joinBusy ? '저장 중…' : known ? '날짜 저장' : '게스트 추가';
    ok.disabled = joinBusy;
    ok.addEventListener('click', submitGuest);
    act.appendChild(ok);
    if (guestNote) act.insertAdjacentHTML('beforeend', `<p class="guest-note" role="status">${esc(guestNote)}</p>`);
    box.appendChild(act);
    if (known) box.insertAdjacentHTML('beforeend', '<p class="join-note">날짜를 모두 빼고 저장하면 참가가 취소돼요.</p>');
  }

  function renderJoin() {
    if (!join) return;
    $('join-rule').textContent = `금요일 ${hourText(join.closeHour)}에 마감돼요. 그 전까지는 언제든 바꿀 수 있어요.`;
    $('join-hint').textContent = me && join.members.includes(me)
      ? `${me}님으로 신청해요. 다른 이름을 누르면 바뀌어요.`
      : '이름을 고른 뒤 아래에서 참가할 날짜를 눌러 주세요.';

    const box = $('join-names');
    box.innerHTML = '';
    for (const p of join.members.slice().sort((a, b) => a.localeCompare(b, 'ko'))) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + gClass(p);
      b.setAttribute('aria-pressed', String(p === me));
      b.textContent = p;
      b.addEventListener('click', () => {
        me = p === me ? '' : p;
        save(me);
        joinMsg('');
        renderJoin();
        if (current) render();
      });
      box.appendChild(b);
    }
    if (join.guests) { // 예전 버전 웹 앱이면 게스트 추가를 숨긴다
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'chip chip-add';
      add.setAttribute('aria-expanded', String(guestOpen));
      add.textContent = '+ 게스트 추가';
      add.addEventListener('click', () => {
        guestOpen = !guestOpen;
        guestNote = '';
        renderJoin();
        if (guestOpen) $('guest-name').focus();
      });
      box.appendChild(add);
    }
    renderGuest();

    const wrap = $('join-dates');
    wrap.innerHTML = '';
    if (!join.dates.length) {
      wrap.innerHTML = '<p class="muted small">지금 신청을 받는 날짜가 없어요.</p>';
      return;
    }
    for (const d of join.dates) {
      const [y, m, dd] = d.date.split('-').map(Number);
      const day = DAYS[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
      const mine = !!me && d.names.includes(me);
      const item = document.createElement('div');
      item.className = 'join-item' + (mine ? ' is-in' : '') + (d.closed ? ' is-closed' : '');
      item.innerHTML = `
        <div class="join-head">
          <div>
            <div class="join-date">${m}월 ${dd}일 (${day})${d.date === friday ? '<span class="tag tag-accent">이번 주</span>' : ''}</div>
            <p class="join-count"><b>${d.names.length}</b>명 참가 중</p>
            <p class="muted small">${d.closed ? '마감됐어요' : `${hourText(join.closeHour)} 마감`}</p>
          </div>
          <button type="button" class="join-btn" aria-pressed="${mine}"${d.closed || joinBusy ? ' disabled' : ''}>
            ${d.closed ? (mine ? '참가 확정' : '마감') : mine ? '참가 중 ✓' : '참가'}
          </button>
        </div>
        ${d.names.length ? `<div class="team join-names">${names(d.names)}</div>` : ''}
        ${mine && !d.closed ? '<p class="join-note">다시 누르면 참가가 취소돼요.</p>' : ''}`;
      item.querySelector('.join-btn').addEventListener('click', () => toggleJoin(d.date, !mine));
      wrap.appendChild(item);
    }
  }

  const TABS = ['bracket', 'join', 'rules'];
  function showTab(name) {
    for (const t of TABS) {
      $('tab-' + t).setAttribute('aria-selected', String(t === name));
      $('view-' + t).hidden = t !== name;
    }
  }
  if (joinUrl) {
    $('tab-join').hidden = false;
    $('tab-join').addEventListener('click', () => { history.replaceState(null, '', '#join'); showTab('join'); });
    if (location.hash === '#join') showTab('join');
    loadJoin();
  }
  $('tab-bracket').addEventListener('click', () => { history.replaceState(null, '', location.pathname + location.search); showTab('bracket'); });
  $('tab-rules').addEventListener('click', () => { history.replaceState(null, '', '#rules'); showTab('rules'); });
  if (location.hash === '#rules') showTab('rules');

  $('reload').addEventListener('click', () => { start(); loadJoin(); });
  start();
})();
