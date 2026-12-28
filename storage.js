/**
 * storage.js — 데이터 저장 계층 (취준 메이트)
 *
 * 지금은 브라우저 localStorage에 저장한다.
 * 나중에 서버/클라우드로 바꾸려면 이 파일의 Store 메서드 내부만
 * fetch() 호출 등으로 교체하면 된다. 나머지 앱 코드는 이 인터페이스만 사용한다.
 *
 * 저장 구조:
 *   jobtrack.applications  : 내가 지원한 이력 배열
 *   jobtrack.postings      : 관심 채용 공고 배열
 *   jobtrack.settings      : 앱 설정 객체
 */
(function (global) {
  'use strict';

  const KEYS = {
    applications: 'jobtrack.applications',
    postings: 'jobtrack.postings',
    settings: 'jobtrack.settings',
  };

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      console.warn('저장소 읽기 실패:', key, e);
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('저장소 쓰기 실패:', key, e);
      return false;
    }
  }

  function uid() {
    return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  const DEFAULT_SETTINGS = {
    nickname: '',
    jobField: '',   // 희망 직무/분야 (예: 백엔드 개발, 마케팅)
    targetCount: 0, // 목표 지원 수
  };

  const Store = {
    KEYS,
    uid,

    // ---- 지원 이력 (applications) ----
    getApplications() {
      return read(KEYS.applications, []);
    },
    saveApplications(list) {
      return write(KEYS.applications, list);
    },
    addApplication(app) {
      const list = this.getApplications();
      const record = Object.assign(
        { id: uid(), createdAt: new Date().toISOString() },
        app
      );
      list.push(record);
      this.saveApplications(list);
      return record;
    },
    updateApplication(id, patch) {
      const list = this.getApplications();
      const idx = list.findIndex((a) => a.id === id);
      if (idx === -1) return null;
      list[idx] = Object.assign({}, list[idx], patch);
      this.saveApplications(list);
      return list[idx];
    },
    deleteApplication(id) {
      const list = this.getApplications().filter((a) => a.id !== id);
      this.saveApplications(list);
    },

    // ---- 관심 공고 (postings) ----
    getPostings() {
      return read(KEYS.postings, []);
    },
    savePostings(list) {
      return write(KEYS.postings, list);
    },
    addPosting(posting) {
      const list = this.getPostings();
      const record = Object.assign(
        { id: uid(), createdAt: new Date().toISOString() },
        posting
      );
      list.push(record);
      this.savePostings(list);
      return record;
    },
    updatePosting(id, patch) {
      const list = this.getPostings();
      const idx = list.findIndex((n) => n.id === id);
      if (idx === -1) return null;
      list[idx] = Object.assign({}, list[idx], patch);
      this.savePostings(list);
      return list[idx];
    },
    deletePosting(id) {
      const list = this.getPostings().filter((n) => n.id !== id);
      this.savePostings(list);
    },

    // ---- 설정 (settings) ----
    getSettings() {
      return Object.assign({}, DEFAULT_SETTINGS, read(KEYS.settings, {}));
    },
    saveSettings(patch) {
      const merged = Object.assign({}, this.getSettings(), patch);
      write(KEYS.settings, merged);
      return merged;
    },

    // ---- 백업 / 복원 ----
    exportAll() {
      return {
        version: 1,
        app: 'jobtrack-mate',
        exportedAt: new Date().toISOString(),
        applications: this.getApplications(),
        postings: this.getPostings(),
        settings: this.getSettings(),
      };
    },
    importAll(data) {
      if (!data || typeof data !== 'object') throw new Error('잘못된 파일 형식입니다.');
      if (Array.isArray(data.applications)) this.saveApplications(data.applications);
      if (Array.isArray(data.postings)) this.savePostings(data.postings);
      if (data.settings && typeof data.settings === 'object') write(KEYS.settings, data.settings);
    },
    clearAll() {
      localStorage.removeItem(KEYS.applications);
      localStorage.removeItem(KEYS.postings);
      localStorage.removeItem(KEYS.settings);
    },
  };

  global.Store = Store;
})(window);
