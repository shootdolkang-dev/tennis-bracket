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
      b.className = 'chip';
      b.setAttribute('aria-pressed', String(p === me));
      b.textContent = p;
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
      $('pick-hint').textContent = '내 이름을 골라서 대진을 확인할 수 있어요.';
      return;
    }
    sec.hidden = false;
    $('pick-hint').textContent = '다시 누르면 선택이 풀려요.';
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

  function renderCounts() {
    const g = current.players.map((p) => current.games[p] || 0);
    const lo = Math.min(...g), hi = Math.max(...g);
    $('counts-note').textContent = lo === hi ? `모두 ${hi}게임씩 뛰어요.` : `${lo}~${hi}게임으로 고르게 나눴어요.`;
    $('counts').innerHTML = current.players.map((p) => `
      <div class="count${p === me ? ' mine' : ''}">
        <span class="name">${esc(p)}</span>
        <span class="n">${current.games[p] || 0}<small>게임</small></span>
      </div>`).join('');
  }

  function render() {
    renderDates();
    renderSummary();
    renderNames();
    renderMine();
    renderAll();
    renderCounts();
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
      if (me && !list.some((b) => b.players.includes(me))) { me = ''; save(''); }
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

  function showTab(name) {
    for (const t of ['bracket', 'rules']) {
      $('tab-' + t).setAttribute('aria-selected', String(t === name));
      $('view-' + t).hidden = t !== name;
    }
  }
  $('tab-bracket').addEventListener('click', () => { history.replaceState(null, '', location.pathname + location.search); showTab('bracket'); });
  $('tab-rules').addEventListener('click', () => { history.replaceState(null, '', '#rules'); showTab('rules'); });
  if (location.hash === '#rules') showTab('rules');

  $('reload').addEventListener('click', start);
  start();
})();
