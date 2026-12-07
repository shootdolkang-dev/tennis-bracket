(function () {
  const cfg = window.BRACKET_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const useSample = params.has('sample') || !cfg.SHEET_CSV_URL;
  const STORE_KEY = 'tennis-bracket-me';

  let bracket = null;
  let me = params.get('me') || load();

  function load() { try { return localStorage.getItem(STORE_KEY) || ''; } catch (e) { return ''; } }
  function save(v) { try { localStorage.setItem(STORE_KEY, v); } catch (e) { /* 저장 불가 환경 */ } }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nameHtml = (p) => (p === me ? `<span class="me">${esc(p)}</span>` : esc(p));
  const join = (arr) => arr.map(nameHtml).join(' · ');

  async function fetchBracket() {
    const url = useSample ? 'sample.csv' : cfg.SHEET_CSV_URL + (cfg.SHEET_CSV_URL.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('시트를 불러오지 못했어요 (' + res.status + ')');
    return Bracket.parseBracket(Bracket.parseCSV(await res.text()));
  }

  function renderNames() {
    const box = $('names');
    box.innerHTML = '';
    for (const p of bracket.players) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('role', 'listitem');
      b.setAttribute('aria-pressed', String(p === me));
      b.textContent = p;
      b.addEventListener('click', () => {
        me = p === me ? '' : p;
        save(me);
        render();
        if (me) $('mine').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      box.appendChild(b);
    }
  }

  function renderMine() {
    const sec = $('mine');
    if (!me || !bracket.players.includes(me)) { sec.hidden = true; return; }
    sec.hidden = false;
    $('mine-title').textContent = `${me}님 일정`;
    $('mine-summary').textContent = `게임 ${bracket.games[me] || 0} · 대기 ${bracket.waits[me] || 0}`;
    $('mine-list').innerHTML = Bracket.scheduleFor(bracket, me).map((s) => {
      const head = `<div class="round">${s.round}R</div>`;
      if (s.type === 'play') {
        const partner = s.partner.length ? join(s.partner) : '—';
        return `<li class="play">${head}<div>
          <span class="court">${s.court}코트</span>
          <div class="line">파트너 <b>${partner}</b></div>
          <div class="line">상대 ${join(s.opponents)}</div>
        </div></li>`;
      }
      if (s.type === 'wait') return `<li class="wait">${head}<div><span class="court">대기</span></div></li>`;
      return `<li>${head}<div class="muted">—</div></li>`;
    }).join('');
  }

  function renderAll() {
    $('all').innerHTML = `<div class="rounds">${bracket.rounds.map((r) => `
      <div class="round-block">
        <h3>${r.no}라운드</h3>
        <div class="matches">${r.matches.map((m) => `
          <div class="match">
            <div class="label">${m.court}코트</div>
            <div class="team">${join(m.teams[0])}</div>
            <div class="vs">vs</div>
            <div class="team">${join(m.teams[1])}</div>
          </div>`).join('')}
        </div>
        ${r.waiting.length ? `<div class="waiting">대기 ${join(r.waiting)}</div>` : ''}
      </div>`).join('')}</div>`;
  }

  function render() {
    renderNames();
    renderMine();
    renderAll();
  }

  async function start() {
    $('title').textContent = (cfg.TITLE || '테니스') + ' 대진표';
    $('error').hidden = true;
    try {
      bracket = await fetchBracket();
      const when = bracket.date ? `${bracket.date} · ` : '';
      $('meta').textContent = `${when}${cfg.MEETING || ''}${useSample ? ' · 예시 데이터' : ''}`;
      if (!bracket.rounds.length) {
        $('error').hidden = false;
        $('error').textContent = '아직 이번 주 대진표가 없어요. 금요일 오후에 다시 확인해 주세요.';
      }
      render();
    } catch (e) {
      $('meta').textContent = '';
      $('error').hidden = false;
      $('error').textContent = e.message + ' 잠시 후 새로고침해 주세요.';
    }
  }

  $('reload').addEventListener('click', start);
  start();
})();
