/**
 * app.js — 취준 메이트 메인 로직
 * 순수 JS. 해시 라우팅 + localStorage(Store).
 */
(function () {
  'use strict';

  // ====== 상수/도우미 ======

  // 지원 진행/합불 상태 정의 (색상 배지와 연동)
  const STATUS = {
    applied:    { label: '지원완료',     badge: 'blue'  },
    doc_pass:   { label: '서류합격',     badge: 'green' },
    doc_fail:   { label: '서류불합격',   badge: 'red'   },
    test:       { label: '코테/필기',    badge: 'amber' },
    interview:  { label: '면접 진행',    badge: 'amber' },
    final_pass: { label: '최종합격',     badge: 'green' },
    final_fail: { label: '최종불합격',   badge: 'red'   },
    waiting:    { label: '발표대기',     badge: 'amber' },
    cancelled:  { label: '지원취소/포기', badge: 'gray'  },
  };

  // 합격으로 치는 상태 / 진행중으로 치는 상태 / 불합격 상태
  const PASS_STATUSES = ['final_pass'];
  const FAIL_STATUSES = ['doc_fail', 'final_fail'];
  const ONGOING_STATUSES = ['applied', 'doc_pass', 'test', 'interview', 'waiting'];

  // 고용 형태
  const JOB_TYPES = ['정규직', '계약직', '인턴', '체험형 인턴', '신입 공채', '수시채용', '아르바이트', '기타'];

  // 일정 종류 (지원·공고의 날짜들을 이벤트로 모음)
  const EVENT_KINDS = {
    deadline:  { label: '지원마감',   color: 'red'   },
    apply:     { label: '지원',       color: 'blue'  },
    test:      { label: '코테/필기',  color: 'amber' },
    interview: { label: '면접',       color: 'amber' },
    result:    { label: '결과발표',   color: 'green' },
    custom:    { label: '기타',       color: 'gray'  },
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.startsWith('on') && typeof attrs[k] === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else if (attrs[k] != null) node.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach((c) => {
      if (c == null) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 날짜 도우미
  function today0() { const d = new Date(); d.setHours(0,0,0,0); return d; }
  function parseDate(s) { if (!s) return null; const d = new Date(s + 'T00:00:00'); return isNaN(d) ? null : d; }
  function fmtDate(s) {
    const d = parseDate(s); if (!d) return '-';
    const dow = ['일','월','화','수','목','금','토'][d.getDay()];
    return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} (${dow})`;
  }
  function daysUntil(s) {
    const d = parseDate(s); if (!d) return null;
    return Math.round((d - today0()) / 86400000);
  }
  function ddayLabel(s) {
    const n = daysUntil(s); if (n == null) return null;
    if (n === 0) return { text: 'D-DAY', cls: 'urgent' };
    if (n > 0) return { text: 'D-' + n, cls: n <= 3 ? 'urgent' : '' };
    return { text: 'D+' + (-n), cls: 'past' };
  }

  function badge(status) {
    const s = STATUS[status] || { label: status || '미정', badge: 'gray' };
    return `<span class="badge ${s.badge}">${esc(s.label)}</span>`;
  }

  function toast(msg) {
    const t = el('div', { class: 'toast' }, [msg]);
    Object.assign(t.style, {
      position: 'fixed', bottom: 'calc(var(--tab-h) + 24px)', left: '50%',
      transform: 'translateX(-50%)', background: 'var(--gray-900)', color: '#fff',
      padding: '10px 18px', borderRadius: '10px', fontSize: '14px', fontWeight: '600',
      zIndex: 200, boxShadow: 'var(--shadow-lg)', opacity: '0', transition: 'opacity .2s',
    });
    document.body.appendChild(t);
    requestAnimationFrame(() => (t.style.opacity = '1'));
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 250); }, 1800);
  }

  // ====== 모달 ======
  function openModal(title, bodyNode) {
    const root = $('#modal-root');
    const overlay = el('div', { class: 'modal-overlay', onclick: (e) => { if (e.target === overlay) closeModal(); } });
    const modal = el('div', { class: 'modal' });
    const head = el('div', { class: 'modal-head' }, [
      el('h3', {}, [title]),
      el('button', { class: 'modal-close', onclick: closeModal }, ['✕']),
    ]);
    modal.appendChild(head);
    modal.appendChild(bodyNode);
    overlay.appendChild(modal);
    root.innerHTML = '';
    root.appendChild(overlay);
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }

  // ====== 라우팅 ======
  const routes = {
    dashboard: renderDashboard,
    applications: renderApplications,
    calendar: renderCalendar,
    postings: renderPostings,
    settings: renderSettings,
  };

  function currentRoute() {
    const h = location.hash.replace('#/', '').split('/')[0];
    return routes[h] ? h : 'dashboard';
  }

  function navigate(route) {
    location.hash = '#/' + route;
  }

  function render() {
    const route = currentRoute();
    const root = $('#view-root');
    root.innerHTML = '';
    closeModal();
    routes[route](root);
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.route === route));
    root.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  // ====== 페이지: 대시보드 ======
  function renderDashboard(root) {
    const apps = Store.getApplications();
    const settings = Store.getSettings();

    const passed = apps.filter((a) => PASS_STATUSES.includes(a.status)).length;
    const ongoing = apps.filter((a) => ONGOING_STATUSES.includes(a.status)).length;
    const failed = apps.filter((a) => FAIL_STATUSES.includes(a.status)).length;

    const greeting = settings.nickname ? `${settings.nickname}님, 오늘도 화이팅 💪` : '오늘도 화이팅 💪';
    root.appendChild(el('div', { class: 'page-title' }, [greeting]));
    root.appendChild(el('div', { class: 'page-sub' }, ['좋은 결과가 기다리고 있어요!']));

    // 통계
    const grid = el('div', { class: 'stat-grid' });
    grid.appendChild(statCard(apps.length, '총 지원', true));
    grid.appendChild(statCard(ongoing, '진행중'));
    grid.appendChild(statCard(passed, '최종합격'));
    grid.appendChild(statCard(failed, '불합격'));
    root.appendChild(grid);

    // 목표 대비 진행
    if (settings.targetCount > 0) {
      const pct = Math.min(100, Math.round((apps.length / settings.targetCount) * 100));
      root.appendChild(sectionHead('목표 지원', '관리', () => navigate('settings')));
      const c = el('div', { class: 'card' });
      c.innerHTML = `
        <div class="detail-row"><span class="k">목표</span><span class="v">${settings.targetCount}곳 중 ${apps.length}곳 지원</span></div>
        <div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div>
        <div class="item-meta" style="text-align:right;margin-top:6px">${pct}% 달성</div>
      `;
      root.appendChild(c);
    }

    // 다가오는 일정
    root.appendChild(sectionHead('다가오는 일정', '전체 보기', () => navigate('calendar')));
    const events = collectEvents().filter((e) => daysUntil(e.date) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
    if (events.length === 0) {
      root.appendChild(emptyState('📭', '예정된 일정이 없어요', '공고나 지원에 날짜를 넣으면 여기 모여요'));
    } else {
      const card = el('div', { class: 'card' });
      events.forEach((e) => card.appendChild(eventRow(e)));
      root.appendChild(card);
    }

    // 최근 지원
    root.appendChild(sectionHead('최근 지원', '전체 보기', () => navigate('applications')));
    const recent = apps.slice().sort((a, b) => (b.applyDate||'').localeCompare(a.applyDate||'')).slice(0, 3);
    if (recent.length === 0) {
      root.appendChild(emptyState('💼', '아직 등록한 지원이 없어요', '하단 지원현황 탭에서 추가해보세요'));
    } else {
      const list = el('div', { class: 'list' });
      recent.forEach((a) => list.appendChild(appItem(a)));
      root.appendChild(list);
    }
  }

  function statCard(num, label, accent) {
    return el('div', { class: 'stat' + (accent ? ' accent' : '') }, [
      el('div', { class: 'num' }, [String(num)]),
      el('div', { class: 'label' }, [label]),
    ]);
  }
  function sectionHead(title, actionLabel, onAction) {
    const h = el('div', { class: 'section-head' }, [el('h2', {}, [title])]);
    if (actionLabel) h.appendChild(el('button', { class: 'btn ghost sm', onclick: onAction }, [actionLabel]));
    return h;
  }
  function emptyState(emoji, msg, sub) {
    return el('div', { class: 'empty' }, [
      el('span', { class: 'emoji' }, [emoji]),
      el('div', { class: 'msg' }, [msg]),
      sub ? el('div', { class: 'sub' }, [sub]) : null,
    ]);
  }

  // ====== 페이지: 지원 현황 ======
  let appFilter = 'all';

  function renderApplications(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['지원 현황']));
    root.appendChild(el('div', { class: 'page-sub' }, ['내가 지원한 곳을 한눈에 관리해요']));

    let apps = Store.getApplications().slice().sort((a, b) => (b.applyDate||'').localeCompare(a.applyDate||''));

    // 필터 칩
    const filters = [
      ['all', '전체'],
      ['ongoing', '진행중'],
      ['pass', '합격'],
      ['fail', '불합격'],
    ];
    const chips = el('div', { class: 'chips' });
    filters.forEach(([key, label]) => {
      chips.appendChild(el('button', {
        class: 'chip' + (appFilter === key ? ' active' : ''),
        onclick: () => { appFilter = key; render(); },
      }, [label]));
    });
    root.appendChild(chips);

    if (appFilter === 'ongoing') apps = apps.filter((a) => ONGOING_STATUSES.includes(a.status));
    else if (appFilter === 'pass') apps = apps.filter((a) => PASS_STATUSES.includes(a.status));
    else if (appFilter === 'fail') apps = apps.filter((a) => FAIL_STATUSES.includes(a.status));

    if (apps.length === 0) {
      root.appendChild(emptyState('📋', '해당하는 지원이 없어요', '아래 + 버튼으로 지원을 기록해보세요'));
    } else {
      const list = el('div', { class: 'list' });
      apps.forEach((a) => list.appendChild(appItem(a)));
      root.appendChild(list);
    }

    root.appendChild(fab(() => openApplicationForm()));
  }

  function appItem(a) {
    const item = el('div', { class: 'item', onclick: () => openApplicationDetail(a.id) });
    // 다가오는 전형 날짜로 D-day (코테/면접/결과 중 가장 가까운 미래)
    const nextDate = nextDeadlineOf(a);
    const dd = nextDate ? ddayLabel(nextDate) : null;
    item.innerHTML = `
      <div class="item-top">
        <div>
          <div class="item-name">${esc(a.company || '회사 없음')}</div>
          <div class="item-meta">${esc(a.position || '')}${a.jobType ? ' · ' + esc(a.jobType) : ''}</div>
        </div>
        ${dd && ONGOING_STATUSES.includes(a.status) ? `<span class="dday ${dd.cls}">${dd.text}</span>` : ''}
      </div>
      <div class="item-tags">
        ${badge(a.status)}
        ${a.applyDate ? `<span class="badge gray">지원 ${esc(fmtDate(a.applyDate))}</span>` : ''}
      </div>
    `;
    return item;
  }

  // 지원 건의 다음 다가오는 전형 날짜
  function nextDeadlineOf(a) {
    const cands = [a.testDate, a.interviewDate, a.resultDate].filter(Boolean);
    const future = cands.filter((d) => daysUntil(d) >= 0).sort();
    if (future.length) return future[0];
    // 미래 일정 없으면 가장 가까운 과거라도 표시 안 함
    return null;
  }

  function openApplicationDetail(id) {
    const a = Store.getApplications().find((x) => x.id === id);
    if (!a) return;
    const body = el('div', {});
    const rows = [
      ['회사명', a.company],
      ['직무/포지션', a.position],
      ['고용 형태', a.jobType],
      ['지원일', a.applyDate ? fmtDate(a.applyDate) : null],
      ['코테/필기일', a.testDate ? fmtDate(a.testDate) : null],
      ['면접일', a.interviewDate ? fmtDate(a.interviewDate) : null],
      ['결과발표일', a.resultDate ? fmtDate(a.resultDate) : null],
      ['지원 경로', a.channel],
    ];
    let html = `<div style="margin-bottom:14px">${badge(a.status)}</div>`;
    rows.forEach(([k, v]) => { if (v) html += `<div class="detail-row"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`; });
    if (a.link) html += `<div class="detail-row"><span class="k">공고 링크</span><span class="v"><a href="${esc(a.link)}" target="_blank" style="color:var(--blue)">열기 ↗</a></span></div>`;
    if (a.memo) html += `<div class="divider"></div><div class="item-meta" style="white-space:pre-wrap;line-height:1.5">${esc(a.memo)}</div>`;
    body.innerHTML = html;

    const btns = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); openApplicationForm(a); } }, ['수정']),
      el('button', { class: 'btn danger', onclick: () => {
        if (confirm('이 지원 기록을 삭제할까요?')) { Store.deleteApplication(id); closeModal(); render(); toast('삭제했어요'); }
      } }, ['삭제']),
    ]);
    body.appendChild(btns);
    openModal(a.company || '지원 상세', body);
  }

  function openApplicationForm(existing) {
    const a = existing || {};
    const form = el('form', {});
    form.innerHTML = `
      <div class="form-group">
        <label>회사명 *</label>
        <input name="company" required placeholder="예: OO테크" value="${esc(a.company)}" />
      </div>
      <div class="form-row">
        <div class="form-group"><label>직무/포지션</label><input name="position" placeholder="예: 백엔드 개발자" value="${esc(a.position)}" /></div>
        <div class="form-group">
          <label>고용 형태</label>
          <select name="jobType">
            <option value="">선택 안 함</option>
            ${JOB_TYPES.map((t) => `<option ${a.jobType===t?'selected':''}>${t}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>진행 상태 *</label>
        <select name="status" required>
          ${Object.keys(STATUS).map((k) => `<option value="${k}" ${a.status===k?'selected':''}>${STATUS[k].label}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group"><label>지원일</label><input type="date" name="applyDate" value="${esc(a.applyDate)}" /></div>
        <div class="form-group"><label>코테/필기일</label><input type="date" name="testDate" value="${esc(a.testDate)}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>면접일</label><input type="date" name="interviewDate" value="${esc(a.interviewDate)}" /></div>
        <div class="form-group"><label>결과발표일</label><input type="date" name="resultDate" value="${esc(a.resultDate)}" /></div>
      </div>
      <div class="form-group"><label>지원 경로</label><input name="channel" placeholder="예: 사람인 / 회사 홈페이지 / 추천" value="${esc(a.channel)}" /></div>
      <div class="form-group"><label>공고 링크</label><input name="link" placeholder="https://..." value="${esc(a.link)}" /></div>
      <div class="form-group"><label>메모</label><textarea name="memo" placeholder="자기소개서 요약, 면접 후기 등 자유롭게">${esc(a.memo)}</textarea></div>
      <div class="btn-row">
        <button type="button" class="btn ghost" id="cancel">취소</button>
        <button type="submit" class="btn">저장</button>
      </div>
    `;
    $('#cancel', form).addEventListener('click', closeModal);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const data = Object.fromEntries(fd.entries());
      if (!data.company.trim()) { toast('회사명을 입력해주세요'); return; }
      if (existing && existing.id) Store.updateApplication(existing.id, data);
      else Store.addApplication(data);
      closeModal(); render(); toast(existing ? '수정했어요' : '지원을 등록했어요');
    });
    openModal(existing ? '지원 수정' : '지원 등록', form);
  }

  // ====== 페이지: 공고(관심 채용) ======
  function renderPostings(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['관심 공고']));
    root.appendChild(el('div', { class: 'page-sub' }, ['지원하고 싶은 공고와 마감일을 미리 챙겨요']));

    const postings = Store.getPostings().slice().sort((a, b) => (a.deadline||'z').localeCompare(b.deadline||'z'));
    if (postings.length === 0) {
      root.appendChild(emptyState('📢', '관심 공고가 없어요', '채용 공고를 보고 관심 목록에 담아보세요'));
    } else {
      const list = el('div', { class: 'list' });
      postings.forEach((n) => list.appendChild(postingItem(n)));
      root.appendChild(list);
    }
    root.appendChild(fab(() => openPostingForm()));
  }

  function postingItem(n) {
    const item = el('div', { class: 'item', onclick: () => openPostingDetail(n.id) });
    const dd = n.deadline ? ddayLabel(n.deadline) : null;
    item.innerHTML = `
      <div class="item-top">
        <div>
          <div class="item-name">${esc(n.company || '회사 없음')}</div>
          <div class="item-meta">${esc(n.position || '')}${n.jobType ? ' · ' + esc(n.jobType) : ''}</div>
        </div>
        ${dd ? `<span class="dday ${dd.cls}">${dd.text}</span>` : ''}
      </div>
      <div class="item-tags">
        ${n.interest ? `<span class="badge amber">⭐ 관심</span>` : ''}
        ${n.deadline ? `<span class="badge red">마감 ${esc(fmtDate(n.deadline))}</span>` : `<span class="badge gray">상시</span>`}
      </div>
    `;
    return item;
  }

  function openPostingDetail(id) {
    const n = Store.getPostings().find((x) => x.id === id);
    if (!n) return;
    const body = el('div', {});
    const rows = [
      ['회사명', n.company],
      ['직무/포지션', n.position],
      ['고용 형태', n.jobType],
      ['접수 시작일', n.openDate ? fmtDate(n.openDate) : null],
      ['지원 마감일', n.deadline ? fmtDate(n.deadline) : null],
      ['근무지', n.location],
    ];
    let html = '';
    rows.forEach(([k, v]) => { if (v) html += `<div class="detail-row"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`; });
    if (n.link) html += `<div class="detail-row"><span class="k">공고 링크</span><span class="v"><a href="${esc(n.link)}" target="_blank" style="color:var(--blue)">열기 ↗</a></span></div>`;
    if (n.memo) html += `<div class="divider"></div><div class="item-meta" style="white-space:pre-wrap;line-height:1.5">${esc(n.memo)}</div>`;
    body.innerHTML = html;
    const btns = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn', onclick: () => {
        // 공고 → 지원 현황으로 전환
        closeModal();
        openApplicationForm({
          company: n.company, position: n.position, jobType: n.jobType || '',
          status: 'applied', applyDate: new Date().toISOString().slice(0,10),
          channel: '', link: n.link || '',
        });
      } }, ['여기 지원했어요']),
    ]);
    const btns2 = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); openPostingForm(n); } }, ['수정']),
      el('button', { class: 'btn danger', onclick: () => {
        if (confirm('이 공고를 삭제할까요?')) { Store.deletePosting(id); closeModal(); render(); toast('삭제했어요'); }
      } }, ['삭제']),
    ]);
    body.appendChild(btns); body.appendChild(btns2);
    openModal(n.company || '공고 상세', body);
  }

  function openPostingForm(existing) {
    const n = existing || { interest: true };
    const form = el('form', {});
    form.innerHTML = `
      <div class="form-group"><label>회사명 *</label><input name="company" required placeholder="예: OO그룹" value="${esc(n.company)}" /></div>
      <div class="form-row">
        <div class="form-group"><label>직무/포지션</label><input name="position" placeholder="예: 데이터 분석가" value="${esc(n.position)}" /></div>
        <div class="form-group">
          <label>고용 형태</label>
          <select name="jobType">
            <option value="">선택 안 함</option>
            ${JOB_TYPES.map((t) => `<option ${n.jobType===t?'selected':''}>${t}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>접수 시작일</label><input type="date" name="openDate" value="${esc(n.openDate)}" /></div>
        <div class="form-group"><label>지원 마감일</label><input type="date" name="deadline" value="${esc(n.deadline)}" /></div>
      </div>
      <div class="form-group"><label>근무지</label><input name="location" placeholder="예: 서울 강남 / 재택" value="${esc(n.location)}" /></div>
      <div class="form-group"><label>공고 링크</label><input name="link" placeholder="https://..." value="${esc(n.link)}" /></div>
      <div class="form-group">
        <label><input type="checkbox" name="interest" ${n.interest ? 'checked' : ''} style="width:auto;margin-right:6px;vertical-align:middle"> 관심 공고로 표시</label>
      </div>
      <div class="form-group"><label>메모</label><textarea name="memo" placeholder="자격요건, 우대사항 등 자유 메모">${esc(n.memo)}</textarea></div>
      <div class="btn-row">
        <button type="button" class="btn ghost" id="cancel">취소</button>
        <button type="submit" class="btn">저장</button>
      </div>
    `;
    $('#cancel', form).addEventListener('click', closeModal);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const data = Object.fromEntries(fd.entries());
      data.interest = fd.get('interest') === 'on';
      if (!data.company.trim()) { toast('회사명을 입력해주세요'); return; }
      if (existing && existing.id) Store.updatePosting(existing.id, data);
      else Store.addPosting(data);
      closeModal(); render(); toast(existing ? '수정했어요' : '공고를 등록했어요');
    });
    openModal(existing ? '공고 수정' : '공고 등록', form);
  }

  // ====== 일정 수집 (지원현황 + 공고의 모든 날짜를 이벤트로) ======
  function collectEvents() {
    const events = [];
    Store.getApplications().forEach((a) => {
      const who = a.company || '';
      if (a.applyDate) events.push({ date: a.applyDate, title: who, kind: 'apply', sub: '지원' });
      if (a.testDate) events.push({ date: a.testDate, title: who, kind: 'test', sub: '코테/필기' });
      if (a.interviewDate) events.push({ date: a.interviewDate, title: who, kind: 'interview', sub: '면접' });
      if (a.resultDate) events.push({ date: a.resultDate, title: who, kind: 'result', sub: '결과발표' });
    });
    Store.getPostings().forEach((n) => {
      const who = n.company || '';
      if (n.openDate) events.push({ date: n.openDate, title: who, kind: 'apply', sub: '접수시작' });
      if (n.deadline) events.push({ date: n.deadline, title: who, kind: 'deadline', sub: '지원마감' });
    });
    return events;
  }

  function eventRow(e) {
    const kind = EVENT_KINDS[e.kind] || EVENT_KINDS.custom;
    const dd = ddayLabel(e.date);
    const row = el('div', { class: 'evt' });
    row.innerHTML = `
      <div class="evt-bar ${kind.color}"></div>
      <div class="evt-body">
        <div class="evt-date">${esc(fmtDate(e.date))} · ${esc(e.sub || kind.label)}</div>
        <div class="evt-title">${esc(e.title || '-')}</div>
      </div>
      ${dd ? `<span class="dday ${dd.cls}">${dd.text}</span>` : ''}
    `;
    return row;
  }

  // ====== 페이지: 캘린더 ======
  let calState = { y: new Date().getFullYear(), m: new Date().getMonth() };

  function renderCalendar(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['일정']));
    root.appendChild(el('div', { class: 'page-sub' }, ['마감·코테·면접·발표 일정을 달력으로 확인해요']));

    const events = collectEvents();
    const byDate = {};
    events.forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });

    const card = el('div', { class: 'card' });
    const head = el('div', { class: 'cal-head' }, [
      el('button', { class: 'cal-nav', onclick: () => { shiftMonth(-1); render(); } }, ['‹']),
      el('div', { class: 'mon' }, [`${calState.y}년 ${calState.m + 1}월`]),
      el('button', { class: 'cal-nav', onclick: () => { shiftMonth(1); render(); } }, ['›']),
    ]);
    card.appendChild(head);

    const grid = el('div', { class: 'cal-grid' });
    ['일','월','화','수','목','금','토'].forEach((d, i) => {
      grid.appendChild(el('div', { class: 'cal-dow' + (i===0?' sun':i===6?' sat':'') }, [d]));
    });

    const first = new Date(calState.y, calState.m, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(calState.y, calState.m + 1, 0).getDate();
    const t0 = today0();

    for (let i = 0; i < startDow; i++) grid.appendChild(el('div', { class: 'cal-cell empty' }));
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${calState.y}-${String(calState.m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const isToday = t0.getFullYear()===calState.y && t0.getMonth()===calState.m && t0.getDate()===d;
      const dayEvents = byDate[dateStr] || [];
      const cell = el('div', { class: 'cal-cell' + (isToday ? ' today' : '') });
      cell.appendChild(el('div', {}, [String(d)]));
      if (dayEvents.length) {
        const dots = el('div', { class: 'cal-dots' });
        const colors = [...new Set(dayEvents.map((e) => (EVENT_KINDS[e.kind]||EVENT_KINDS.custom).color))].slice(0, 3);
        colors.forEach((c) => dots.appendChild(el('div', { class: 'cal-dot ' + c })));
        cell.appendChild(dots);
        cell.style.cursor = 'pointer';
        cell.addEventListener('click', () => showDayEvents(dateStr, dayEvents));
      }
      grid.appendChild(cell);
    }
    card.appendChild(grid);
    root.appendChild(card);

    // 이번 달 일정 리스트
    const monthEvents = events.filter((e) => e.date.startsWith(`${calState.y}-${String(calState.m+1).padStart(2,'0')}`))
      .sort((a, b) => a.date.localeCompare(b.date));
    root.appendChild(sectionHead('이번 달 일정', null));
    if (monthEvents.length === 0) {
      root.appendChild(emptyState('🗓️', '이번 달 일정이 없어요'));
    } else {
      const list = el('div', { class: 'card' });
      monthEvents.forEach((e) => list.appendChild(eventRow(e)));
      root.appendChild(list);
    }

    root.appendChild(fab(() => openCustomEventHint()));
  }

  function shiftMonth(delta) {
    let m = calState.m + delta, y = calState.y;
    if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
    calState = { y, m };
  }
  function showDayEvents(dateStr, events) {
    const body = el('div', {});
    events.forEach((e) => body.appendChild(eventRow(e)));
    openModal(fmtDate(dateStr), body);
  }
  function openCustomEventHint() {
    const body = el('div', {});
    body.innerHTML = `<p class="muted" style="line-height:1.6">일정은 <b>지원현황</b>과 <b>관심공고</b>에 입력한 날짜에서 자동으로 모여요.<br><br>새 일정을 추가하려면 공고나 지원을 등록하면서 날짜를 입력해주세요.</p>`;
    const btns = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); navigate('postings'); } }, ['공고 등록']),
      el('button', { class: 'btn', onclick: () => { closeModal(); navigate('applications'); } }, ['지원 등록']),
    ]);
    body.appendChild(btns);
    openModal('일정 추가 안내', body);
  }

  // ====== 페이지: 설정 ======
  function renderSettings(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['설정']));
    root.appendChild(el('div', { class: 'page-sub' }, ['내 정보와 데이터를 관리해요']));

    const s = Store.getSettings();
    const form = el('form', { class: 'card' });
    form.innerHTML = `
      <div class="form-group"><label>닉네임</label><input name="nickname" placeholder="홈 화면 인사에 쓰여요" value="${esc(s.nickname)}" /></div>
      <div class="form-group"><label>희망 직무/분야</label><input name="jobField" placeholder="예: 백엔드 개발, 마케팅" value="${esc(s.jobField)}" /></div>
      <div class="form-group"><label>목표 지원 수</label><input type="number" name="targetCount" placeholder="예: 30" value="${esc(s.targetCount)}" /></div>
      <button type="submit" class="btn block">저장</button>
    `;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      data.targetCount = Number(data.targetCount) || 0;
      Store.saveSettings(data);
      toast('저장했어요'); render();
    });
    root.appendChild(form);

    // 데이터 관리
    root.appendChild(sectionHead('데이터 관리', null));
    const dataCard = el('div', { class: 'card' });
    dataCard.appendChild(el('p', { class: 'muted', style: 'line-height:1.6;margin-bottom:14px' },
      ['모든 데이터는 이 기기의 브라우저에만 저장돼요. 기기를 바꾸거나 백업하려면 파일로 내보낼 수 있어요.']));
    const b1 = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: exportData }, ['⬇ 백업 파일로 내보내기']),
    ]);
    const b2 = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => $('#import-file').click() }, ['⬆ 백업 파일 불러오기']),
    ]);
    const b3 = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn danger', onclick: () => {
        if (confirm('정말 모든 데이터를 삭제할까요? 되돌릴 수 없어요.')) { Store.clearAll(); render(); toast('전체 삭제했어요'); }
      } }, ['전체 데이터 삭제']),
    ]);
    dataCard.appendChild(b1); dataCard.appendChild(b2); dataCard.appendChild(b3);
    root.appendChild(dataCard);

    root.appendChild(el('p', { class: 'text-c muted', style: 'margin-top:20px' }, ['취준 메이트 v1.0']));
  }

  // ====== FAB ======
  function fab(onClick) {
    return el('button', { class: 'fab', onclick: onClick, title: '추가' }, ['+']);
  }

  // ====== 백업/복원 ======
  function exportData() {
    const data = Store.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `취준메이트_백업_${new Date().toISOString().slice(0,10)}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast('백업 파일을 내보냈어요');
  }
  function handleImportFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        Store.importAll(JSON.parse(reader.result));
        render(); toast('데이터를 불러왔어요');
      } catch (err) { alert('불러오기 실패: ' + err.message); }
    };
    reader.readAsText(file);
  }

  // ====== 초기화 ======
  function init() {
    $$('.tab').forEach((t) => t.addEventListener('click', () => navigate(t.dataset.route)));
    $('#btn-export').addEventListener('click', exportData);
    $('#btn-import').addEventListener('click', () => $('#import-file').click());
    $('#import-file').addEventListener('change', (e) => {
      if (e.target.files[0]) handleImportFile(e.target.files[0]);
      e.target.value = '';
    });
    window.addEventListener('hashchange', render);
    render();
  }

  init();
})();
