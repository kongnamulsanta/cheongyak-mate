/**
 * app.js — 청약 메이트 메인 로직
 * 순수 JS. 해시 라우팅 + localStorage(Store).
 */
(function () {
  'use strict';

  // ====== 상수/도우미 ======

  // 청약 결과 상태 정의 (색상 배지와 연동)
  const STATUS = {
    applied:   { label: '접수완료',       badge: 'blue'  },
    waiting:   { label: '발표대기',       badge: 'amber' },
    won:       { label: '당첨',           badge: 'green' },
    docs:      { label: '서류제출 대상',  badge: 'green' },
    reserve:   { label: '예비당첨',       badge: 'amber' },
    lost:      { label: '낙첨',           badge: 'red'   },
    cancelled: { label: '취소/포기',      badge: 'gray'  },
  };

  // 청약 유형
  const APPLY_TYPES = ['일반공급', '특별공급(생애최초)', '특별공급(신혼부부)', '특별공급(다자녀)', '특별공급(노부모)', '특별공급(기관추천)', '무순위/줍줍', '기타'];

  // 일정 종류
  const EVENT_KINDS = {
    notice:    { label: '모집공고',   color: 'blue'  },
    special:   { label: '특별공급',   color: 'amber' },
    general:   { label: '일반공급',   color: 'blue'  },
    announce:  { label: '당첨발표',   color: 'green' },
    docs:      { label: '서류제출',   color: 'green' },
    contract:  { label: '계약',       color: 'red'   },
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
    notices: renderNotices,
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
    const notices = Store.getNotices();
    const settings = Store.getSettings();

    const won = apps.filter((a) => a.status === 'won' || a.status === 'docs').length;
    const waiting = apps.filter((a) => a.status === 'applied' || a.status === 'waiting' || a.status === 'reserve').length;
    const lost = apps.filter((a) => a.status === 'lost').length;

    const greeting = settings.nickname ? `${settings.nickname}님, 안녕하세요 👋` : '안녕하세요 👋';
    root.appendChild(el('div', { class: 'page-title' }, [greeting]));
    root.appendChild(el('div', { class: 'page-sub' }, ['오늘도 당첨을 응원해요!']));

    // 통계
    const grid = el('div', { class: 'stat-grid' });
    grid.appendChild(statCard(apps.length, '총 청약', true));
    grid.appendChild(statCard(won, '당첨/서류대상'));
    grid.appendChild(statCard(waiting, '대기중'));
    grid.appendChild(statCard(lost, '낙첨'));
    root.appendChild(grid);

    // 다가오는 일정
    root.appendChild(sectionHead('다가오는 일정', '전체 보기', () => navigate('calendar')));
    const events = collectEvents().filter((e) => daysUntil(e.date) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
    if (events.length === 0) {
      root.appendChild(emptyState('📭', '예정된 일정이 없어요', '공고를 등록하면 일정이 여기 모여요'));
    } else {
      const card = el('div', { class: 'card' });
      events.forEach((e) => card.appendChild(eventRow(e)));
      root.appendChild(card);
    }

    // 청약통장 요약
    if (settings.paymentCount || settings.depositAmount) {
      root.appendChild(sectionHead('내 청약통장', '관리', () => navigate('settings')));
      const c = el('div', { class: 'card' });
      c.innerHTML = `
        <div class="detail-row"><span class="k">납입 횟수</span><span class="v">${Number(settings.paymentCount||0).toLocaleString()}회</span></div>
        <div class="detail-row"><span class="k">총 납입액</span><span class="v">${Number(settings.depositAmount||0).toLocaleString()}원</span></div>
        ${settings.accountOpenDate ? `<div class="detail-row"><span class="k">가입일</span><span class="v">${fmtDate(settings.accountOpenDate)}</span></div>` : ''}
      `;
      root.appendChild(c);
    }

    // 최근 청약
    root.appendChild(sectionHead('최근 청약', '전체 보기', () => navigate('applications')));
    const recent = apps.slice().sort((a, b) => (b.applyDate||'').localeCompare(a.applyDate||'')).slice(0, 3);
    if (recent.length === 0) {
      root.appendChild(emptyState('🏠', '아직 등록한 청약이 없어요', '하단 청약이력 탭에서 추가해보세요'));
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

  // ====== 페이지: 청약 이력 ======
  function renderApplications(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['청약 이력']));
    root.appendChild(el('div', { class: 'page-sub' }, ['내가 넣은 청약을 한눈에 관리해요']));

    const apps = Store.getApplications().slice().sort((a, b) => (b.applyDate||'').localeCompare(a.applyDate||''));

    if (apps.length === 0) {
      root.appendChild(emptyState('📋', '등록된 청약이 없어요', '아래 + 버튼으로 첫 청약을 기록해보세요'));
    } else {
      const list = el('div', { class: 'list' });
      apps.forEach((a) => list.appendChild(appItem(a)));
      root.appendChild(list);
    }

    root.appendChild(fab(() => openApplicationForm()));
  }

  function appItem(a) {
    const item = el('div', { class: 'item', onclick: () => openApplicationDetail(a.id) });
    const dd = a.announceDate ? ddayLabel(a.announceDate) : null;
    item.innerHTML = `
      <div class="item-top">
        <div>
          <div class="item-name">${esc(a.name || '이름 없음')}</div>
          <div class="item-meta">${esc(a.region || '')}${a.applyType ? ' · ' + esc(a.applyType) : ''}</div>
        </div>
        ${dd && (a.status === 'applied' || a.status === 'waiting') ? `<span class="dday ${dd.cls}">${dd.text}</span>` : ''}
      </div>
      <div class="item-tags">
        ${badge(a.status)}
        ${a.applyDate ? `<span class="badge gray">접수 ${esc(fmtDate(a.applyDate))}</span>` : ''}
      </div>
    `;
    return item;
  }

  function openApplicationDetail(id) {
    const a = Store.getApplications().find((x) => x.id === id);
    if (!a) return;
    const body = el('div', {});
    const rows = [
      ['단지명', a.name],
      ['지역', a.region],
      ['주택형/평형', a.houseType],
      ['청약 유형', a.applyType],
      ['접수일', a.applyDate ? fmtDate(a.applyDate) : null],
      ['발표일', a.announceDate ? fmtDate(a.announceDate) : null],
      ['서류제출일', a.docsDate ? fmtDate(a.docsDate) : null],
      ['계약일', a.contractDate ? fmtDate(a.contractDate) : null],
      ['공급금액', a.price ? Number(a.price).toLocaleString() + '원' : null],
      ['청약 가점', a.score ? a.score + '점' : null],
      ['경쟁률', a.competition],
    ];
    let html = `<div style="margin-bottom:14px">${badge(a.status)}</div>`;
    rows.forEach(([k, v]) => { if (v) html += `<div class="detail-row"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`; });
    if (a.memo) html += `<div class="divider"></div><div class="item-meta" style="white-space:pre-wrap;line-height:1.5">${esc(a.memo)}</div>`;
    body.innerHTML = html;

    const btns = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); openApplicationForm(a); } }, ['수정']),
      el('button', { class: 'btn danger', onclick: () => {
        if (confirm('이 청약 기록을 삭제할까요?')) { Store.deleteApplication(id); closeModal(); render(); toast('삭제했어요'); }
      } }, ['삭제']),
    ]);
    body.appendChild(btns);
    openModal(a.name || '청약 상세', body);
  }

  function openApplicationForm(existing) {
    const a = existing || {};
    const form = el('form', {});
    form.innerHTML = `
      <div class="form-group">
        <label>단지명 *</label>
        <input name="name" required placeholder="예: OO자이 3단지" value="${esc(a.name)}" />
      </div>
      <div class="form-row">
        <div class="form-group"><label>지역</label><input name="region" placeholder="예: 서울 강동구" value="${esc(a.region)}" /></div>
        <div class="form-group"><label>주택형</label><input name="houseType" placeholder="예: 84A" value="${esc(a.houseType)}" /></div>
      </div>
      <div class="form-group">
        <label>청약 유형</label>
        <select name="applyType">
          <option value="">선택 안 함</option>
          ${APPLY_TYPES.map((t) => `<option ${a.applyType===t?'selected':''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>진행 상태 *</label>
        <select name="status" required>
          ${Object.keys(STATUS).map((k) => `<option value="${k}" ${a.status===k?'selected':''}>${STATUS[k].label}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group"><label>접수일</label><input type="date" name="applyDate" value="${esc(a.applyDate)}" /></div>
        <div class="form-group"><label>당첨발표일</label><input type="date" name="announceDate" value="${esc(a.announceDate)}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>서류제출일</label><input type="date" name="docsDate" value="${esc(a.docsDate)}" /></div>
        <div class="form-group"><label>계약일</label><input type="date" name="contractDate" value="${esc(a.contractDate)}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>공급금액(원)</label><input type="number" name="price" placeholder="예: 650000000" value="${esc(a.price)}" /></div>
        <div class="form-group"><label>청약 가점</label><input type="number" name="score" placeholder="예: 54" value="${esc(a.score)}" /></div>
      </div>
      <div class="form-group"><label>경쟁률</label><input name="competition" placeholder="예: 12.3 : 1" value="${esc(a.competition)}" /></div>
      <div class="form-group"><label>메모</label><textarea name="memo" placeholder="자유롭게 기록하세요">${esc(a.memo)}</textarea></div>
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
      if (!data.name.trim()) { toast('단지명을 입력해주세요'); return; }
      if (existing && existing.id) Store.updateApplication(existing.id, data);
      else Store.addApplication(data);
      closeModal(); render(); toast(existing ? '수정했어요' : '청약을 등록했어요');
    });
    openModal(existing ? '청약 수정' : '청약 등록', form);
  }

  // ====== 페이지: 공고(관심 단지) ======
  function renderNotices(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['관심 공고']));
    root.appendChild(el('div', { class: 'page-sub' }, ['넣고 싶은 단지와 접수 일정을 미리 챙겨요']));

    const notices = Store.getNotices().slice().sort((a, b) => (a.noticeDate||'z').localeCompare(b.noticeDate||'z'));
    if (notices.length === 0) {
      root.appendChild(emptyState('📢', '관심 공고가 없어요', '청약 공고를 보고 관심 단지를 등록해보세요'));
    } else {
      const list = el('div', { class: 'list' });
      notices.forEach((n) => list.appendChild(noticeItem(n)));
      root.appendChild(list);
    }
    root.appendChild(fab(() => openNoticeForm()));
  }

  function noticeItem(n) {
    const item = el('div', { class: 'item', onclick: () => openNoticeDetail(n.id) });
    const dd = n.generalDate ? ddayLabel(n.generalDate) : (n.noticeDate ? ddayLabel(n.noticeDate) : null);
    item.innerHTML = `
      <div class="item-top">
        <div>
          <div class="item-name">${esc(n.name || '이름 없음')}</div>
          <div class="item-meta">${esc(n.region || '')}${n.supplyType ? ' · ' + esc(n.supplyType) : ''}</div>
        </div>
        ${dd ? `<span class="dday ${dd.cls}">${dd.text}</span>` : ''}
      </div>
      <div class="item-tags">
        ${n.interest ? `<span class="badge amber">⭐ 관심</span>` : ''}
        ${n.generalDate ? `<span class="badge blue">일반 ${esc(fmtDate(n.generalDate))}</span>` : ''}
      </div>
    `;
    return item;
  }

  function openNoticeDetail(id) {
    const n = Store.getNotices().find((x) => x.id === id);
    if (!n) return;
    const body = el('div', {});
    const rows = [
      ['단지명', n.name],
      ['지역', n.region],
      ['공급 유형', n.supplyType],
      ['모집공고일', n.noticeDate ? fmtDate(n.noticeDate) : null],
      ['특별공급 접수', n.specialDate ? fmtDate(n.specialDate) : null],
      ['일반공급 접수', n.generalDate ? fmtDate(n.generalDate) : null],
      ['당첨발표일', n.announceDate ? fmtDate(n.announceDate) : null],
      ['세대수', n.units],
    ];
    let html = '';
    rows.forEach(([k, v]) => { if (v) html += `<div class="detail-row"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`; });
    if (n.link) html += `<div class="detail-row"><span class="k">링크</span><span class="v"><a href="${esc(n.link)}" target="_blank" style="color:var(--blue)">열기 ↗</a></span></div>`;
    if (n.memo) html += `<div class="divider"></div><div class="item-meta" style="white-space:pre-wrap;line-height:1.5">${esc(n.memo)}</div>`;
    body.innerHTML = html;
    const btns = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn', onclick: () => {
        // 공고 → 청약 이력으로 전환
        closeModal();
        openApplicationForm({ name: n.name, region: n.region, applyType: '', status: 'applied',
          applyDate: n.generalDate || n.specialDate || '', announceDate: n.announceDate || '' });
      } }, ['청약 접수했어요']),
    ]);
    const btns2 = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); openNoticeForm(n); } }, ['수정']),
      el('button', { class: 'btn danger', onclick: () => {
        if (confirm('이 공고를 삭제할까요?')) { Store.deleteNotice(id); closeModal(); render(); toast('삭제했어요'); }
      } }, ['삭제']),
    ]);
    body.appendChild(btns); body.appendChild(btns2);
    openModal(n.name || '공고 상세', body);
  }

  function openNoticeForm(existing) {
    const n = existing || { interest: true };
    const form = el('form', {});
    form.innerHTML = `
      <div class="form-group"><label>단지명 *</label><input name="name" required placeholder="예: OO힐스테이트" value="${esc(n.name)}" /></div>
      <div class="form-row">
        <div class="form-group"><label>지역</label><input name="region" placeholder="예: 경기 하남" value="${esc(n.region)}" /></div>
        <div class="form-group"><label>공급 유형</label><input name="supplyType" placeholder="예: 민영/공공" value="${esc(n.supplyType)}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>모집공고일</label><input type="date" name="noticeDate" value="${esc(n.noticeDate)}" /></div>
        <div class="form-group"><label>세대수</label><input name="units" placeholder="예: 1,200세대" value="${esc(n.units)}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>특별공급 접수</label><input type="date" name="specialDate" value="${esc(n.specialDate)}" /></div>
        <div class="form-group"><label>일반공급 접수</label><input type="date" name="generalDate" value="${esc(n.generalDate)}" /></div>
      </div>
      <div class="form-group"><label>당첨발표일</label><input type="date" name="announceDate" value="${esc(n.announceDate)}" /></div>
      <div class="form-group"><label>공고 링크</label><input name="link" placeholder="https://..." value="${esc(n.link)}" /></div>
      <div class="form-group">
        <label><input type="checkbox" name="interest" ${n.interest ? 'checked' : ''} style="width:auto;margin-right:6px;vertical-align:middle"> 관심 단지로 표시</label>
      </div>
      <div class="form-group"><label>메모</label><textarea name="memo" placeholder="자유 메모">${esc(n.memo)}</textarea></div>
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
      if (!data.name.trim()) { toast('단지명을 입력해주세요'); return; }
      if (existing && existing.id) Store.updateNotice(existing.id, data);
      else Store.addNotice(data);
      closeModal(); render(); toast(existing ? '수정했어요' : '공고를 등록했어요');
    });
    openModal(existing ? '공고 수정' : '공고 등록', form);
  }

  // ====== 일정 수집 (청약이력 + 공고의 모든 날짜를 이벤트로) ======
  function collectEvents() {
    const events = [];
    Store.getApplications().forEach((a) => {
      if (a.applyDate) events.push({ date: a.applyDate, title: a.name, kind: 'general', sub: '접수' });
      if (a.announceDate) events.push({ date: a.announceDate, title: a.name, kind: 'announce', sub: '당첨발표' });
      if (a.docsDate) events.push({ date: a.docsDate, title: a.name, kind: 'docs', sub: '서류제출' });
      if (a.contractDate) events.push({ date: a.contractDate, title: a.name, kind: 'contract', sub: '계약' });
    });
    Store.getNotices().forEach((n) => {
      if (n.noticeDate) events.push({ date: n.noticeDate, title: n.name, kind: 'notice', sub: '모집공고' });
      if (n.specialDate) events.push({ date: n.specialDate, title: n.name, kind: 'special', sub: '특별공급' });
      if (n.generalDate) events.push({ date: n.generalDate, title: n.name, kind: 'general', sub: '일반공급' });
      if (n.announceDate) events.push({ date: n.announceDate, title: n.name, kind: 'announce', sub: '당첨발표' });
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
    root.appendChild(el('div', { class: 'page-sub' }, ['청약 접수·발표·계약 일정을 달력으로 확인해요']));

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
    body.innerHTML = `<p class="muted" style="line-height:1.6">일정은 <b>청약이력</b>과 <b>관심공고</b>에 입력한 날짜에서 자동으로 모여요.<br><br>새 일정을 추가하려면 공고나 청약을 등록하면서 날짜를 입력해주세요.</p>`;
    const btns = el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); navigate('notices'); } }, ['공고 등록']),
      el('button', { class: 'btn', onclick: () => { closeModal(); navigate('applications'); } }, ['청약 등록']),
    ]);
    body.appendChild(btns);
    openModal('일정 추가 안내', body);
  }

  // ====== 페이지: 설정 ======
  function renderSettings(root) {
    root.appendChild(el('div', { class: 'page-title' }, ['설정']));
    root.appendChild(el('div', { class: 'page-sub' }, ['내 정보와 청약통장을 관리해요']));

    const s = Store.getSettings();
    const form = el('form', { class: 'card' });
    form.innerHTML = `
      <div class="form-group"><label>닉네임</label><input name="nickname" placeholder="홈 화면 인사에 쓰여요" value="${esc(s.nickname)}" /></div>
      <div class="form-group"><label>거주 지역</label><input name="region" placeholder="예: 서울특별시" value="${esc(s.region)}" /></div>
      <div class="form-group">
        <label>세대 유형</label>
        <select name="householdType">
          <option value="">선택 안 함</option>
          ${['일반','생애최초','신혼부부','다자녀','노부모부양','청년','기타'].map((t)=>`<option ${s.householdType===t?'selected':''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="divider"></div>
      <div style="font-weight:700;margin-bottom:10px">🏦 청약통장</div>
      <div class="form-group"><label>가입일</label><input type="date" name="accountOpenDate" value="${esc(s.accountOpenDate)}" /></div>
      <div class="form-row">
        <div class="form-group"><label>납입 횟수</label><input type="number" name="paymentCount" value="${esc(s.paymentCount)}" /></div>
        <div class="form-group"><label>총 납입액(원)</label><input type="number" name="depositAmount" value="${esc(s.depositAmount)}" /></div>
      </div>
      <button type="submit" class="btn block">저장</button>
    `;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      data.paymentCount = Number(data.paymentCount) || 0;
      data.depositAmount = Number(data.depositAmount) || 0;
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

    root.appendChild(el('p', { class: 'text-c muted', style: 'margin-top:20px' }, ['청약 메이트 v1.0']));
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
    const a = el('a', { href: url, download: `청약메이트_백업_${new Date().toISOString().slice(0,10)}.json` });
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
    if (!location.hash) location.hash = '#/dashboard';
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
