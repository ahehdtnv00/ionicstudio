(() => {
  'use strict';

  const OWNER = 'ahehdtnv00';
  const OWNER_ID = 365396564;
  const REPOSITORY_ID = 1495996405;
  const REPOSITORY = 'ahehdtnv00/ionicstudio';
  const BRANCH = 'main';
  const FILE_PATH = 'site/assets/studio-content.json';
  const WORKFLOW_PATH = '.github/workflows/pages.yml';
  const API_ORIGIN = 'https://api.github.com';
  const REPO_API = '/repos/' + REPOSITORY;
  const CONTENT_API = REPO_API + '/contents/' + FILE_PATH;
  const RUNS_API = REPO_API + '/actions/runs';
  const REPO_WEB = 'https://github.com/' + REPOSITORY;
  const MAX_BYTES = 256 * 1024;
  const MAX_PEOPLE = 30;
  const SHA_PATTERN = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const TEXT_UNSAFE = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
  const POLL_INTERVAL = 12000;
  const POLL_DURATION = 120000;

  function byteLength(value) {
    return new TextEncoder().encode(value).byteLength;
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isSafeUrl(value, allowAsset = false) {
    if (typeof value !== 'string' || value.length > 2048 || /[\s\\<>\u0000-\u001f\u007f]/u.test(value)) return false;
    if (allowAsset && value.startsWith('/assets/')) {
      const segments = value.split('/').slice(2);
      return segments.length > 0 && segments.every(segment => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(segment) && segment !== '.' && segment !== '..') && /\.(?:pdf|png|jpe?g|webp|gif|avif)$/i.test(value);
    }
    if (!/^https:\/\//i.test(value)) return false;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
    } catch (_) {
      return false;
    }
  }

  // This validator is also used before importing, previewing, exporting and saving.
  // It builds an explicit content-only object; credentials are never part of it.
  function validateContent(raw) {
    const errors = [];
    const issue = message => { if (errors.length < 30) errors.push(message); };
    let input = raw;
    try {
      const source = typeof raw === 'string' ? raw : JSON.stringify(raw);
      if (typeof source !== 'string' || byteLength(source) > MAX_BYTES) {
        return { ok: false, errors: ['콘텐츠 JSON은 UTF-8 기준 256KB 이하여야 합니다.'], data: null };
      }
      if (typeof raw === 'string') input = JSON.parse(raw);
    } catch (_) {
      return { ok: false, errors: ['올바른 JSON 파일이 아닙니다.'], data: null };
    }
    if (!isObject(input)) return { ok: false, errors: ['콘텐츠의 최상위 값은 객체여야 합니다.'], data: null };

    function object(value, label, keys) {
      if (!isObject(value)) {
        issue(label + ': 올바른 항목 형식이 아닙니다.');
        return {};
      }
      if (Object.keys(value).some(key => !keys.includes(key))) issue(label + ': 지원하지 않는 필드가 있습니다.');
      return value;
    }
    function text(value, label, max, required = false) {
      if (value === undefined && !required) return '';
      if (typeof value !== 'string') { issue(label + ': 텍스트를 입력해 주세요.'); return ''; }
      if (value.length > max) issue(label + ': ' + max + '자 이내로 입력해 주세요.');
      if (TEXT_UNSAFE.test(value)) issue(label + ': 꺾쇠 괄호나 제어 문자를 사용할 수 없습니다.');
      const clean = value.trim();
      if (required && !clean) issue(label + ': 필수 항목입니다.');
      return clean;
    }
    function array(value, label, max) {
      if (value === undefined) return [];
      if (!Array.isArray(value)) { issue(label + ': 목록 형식이어야 합니다.'); return []; }
      if (value.length > max) issue(label + ': 최대 ' + max + '개까지 등록할 수 있습니다.');
      return value.slice(0, max);
    }
    function flag(value, label, fallback) {
      if (value === undefined) return fallback;
      if (typeof value !== 'boolean') { issue(label + ': 공개 여부 형식이 올바르지 않습니다.'); return fallback; }
      return value;
    }
    function url(value, label, allowAsset = false, required = false) {
      if (value === undefined && !required) return '';
      if (typeof value !== 'string') { issue(label + ': 주소를 텍스트로 입력해 주세요.'); return ''; }
      if (!value && !required) return '';
      if (!isSafeUrl(value, allowAsset)) issue(label + ': ' + (allowAsset ? 'HTTPS 주소 또는 안전한 /assets/ 공개 이미지·PDF 경로만 사용할 수 있습니다.' : '사용자 정보나 공백이 없는 HTTPS 주소만 사용할 수 있습니다.'));
      return value;
    }
    function links(value, label, allowAsset) {
      return array(value, label, 10).map((rawLink, index) => {
        const prefix = label + ' ' + (index + 1);
        const link = object(rawLink, prefix, ['label', 'url']);
        return { label: text(link.label, prefix + ' · 이름', 120, true), url: url(link.url, prefix + ' · 주소', allowAsset, true) };
      });
    }
    object(input, '콘텐츠', ['schemaVersion', 'updatedAt', 'people']);
    if (input.schemaVersion !== 1) issue('지원하는 콘텐츠 형식은 schemaVersion 1입니다.');
    const validDate = typeof input.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(input.updatedAt) && Number.isFinite(Date.parse(input.updatedAt));
    if (!validDate || new Date(input.updatedAt.slice(0, 10) + 'T00:00:00Z').toISOString().slice(0, 10) !== input.updatedAt.slice(0, 10)) issue('updatedAt은 올바른 ISO 날짜여야 합니다.');
    if (!Array.isArray(input.people) || input.people.length < 1) issue('팀원 목록이 필요합니다.');
    const ids = new Set();
    const people = array(input.people, '팀원', MAX_PEOPLE).map((rawPerson, index) => {
      const prefix = '팀원 ' + (index + 1);
      const person = object(rawPerson, prefix, ['id', 'name', 'englishName', 'aliases', 'role', 'tagline', 'bio', 'published', 'researchCount', 'showResearch', 'researchFocus', 'links', 'careers', 'awards', 'qualifications']);
      const id = text(person.id, prefix + ' · ID', 64, true);
      if (person.id !== id || !ID_PATTERN.test(id)) issue(prefix + ' · ID: 영문 소문자, 숫자, 단어 사이의 하이픈만 사용할 수 있습니다.');
      if (ids.has(id)) issue(prefix + ' · ID: 같은 ID가 이미 있습니다.');
      ids.add(id);
      const researchCount = person.researchCount === undefined ? 0 : person.researchCount;
      if (!Number.isInteger(researchCount) || researchCount < 0 || researchCount > 10000) issue(prefix + ' · 연구 편수: 0부터 10000까지의 정수를 입력해 주세요.');
      return {
        id,
        name: text(person.name, prefix + ' · 이름', 120, true),
        englishName: text(person.englishName, prefix + ' · 영문 이름', 120),
        aliases: array(person.aliases, prefix + ' · 다른 이름', 10).map((item, n) => text(item, prefix + ' · 다른 이름 ' + (n + 1), 120, true)),
        role: text(person.role, prefix + ' · 역할', 120, true),
        tagline: text(person.tagline, prefix + ' · 한 줄 소개', 300),
        bio: text(person.bio, prefix + ' · 소개', 5000, true),
        published: flag(person.published, prefix, true),
        researchCount,
        showResearch: flag(person.showResearch, prefix + ' · 연구 표시', false),
        researchFocus: array(person.researchFocus, prefix + ' · 연구 분야', 20).map((item, n) => text(item, prefix + ' · 연구 분야 ' + (n + 1), 120, true)),
        links: links(person.links, prefix + ' · 프로필 링크', false),
        careers: array(person.careers, prefix + ' · 경력', 50).map((rawCareer, n) => {
          const label = prefix + ' · 경력 ' + (n + 1);
          const career = object(rawCareer, label, ['period', 'title', 'organization', 'description', 'url']);
          return { period: text(career.period, label + ' · 기간', 100), title: text(career.title, label + ' · 직책 또는 활동', 200, true), organization: text(career.organization, label + ' · 기관', 200), description: text(career.description, label + ' · 설명', 2000), url: url(career.url, label + ' · 링크') };
        }),
        awards: array(person.awards, prefix + ' · 수상', 50).map((rawAward, n) => {
          const label = prefix + ' · 수상 ' + (n + 1);
          const award = object(rawAward, label, ['year', 'title', 'detail', 'result', 'url']);
          return { year: text(award.year, label + ' · 연도', 100), title: text(award.title, label + ' · 수상명', 200, true), detail: text(award.detail, label + ' · 설명', 2000), result: text(award.result, label + ' · 결과', 100), url: url(award.url, label + ' · 링크') };
        }),
        qualifications: array(person.qualifications, prefix + ' · 자격', 50).map((rawQualification, n) => {
          const label = prefix + ' · 자격 ' + (n + 1);
          const qualification = object(rawQualification, label, ['name', 'date', 'detail', 'score', 'links']);
          return { name: text(qualification.name, label + ' · 자격명', 200, true), date: text(qualification.date, label + ' · 날짜', 100), detail: text(qualification.detail, label + ' · 설명', 2000), score: text(qualification.score, label + ' · 등급 또는 점수', 100), links: links(qualification.links, label + ' · 증빙 링크', true) };
        })
      };
    });
    const seojun = people.find(person => person.id === 'seojun');
    if (!seojun) issue('기본 프로필 seojun은 반드시 포함되어야 합니다.');
    else if (!seojun.published) issue('기본 프로필 seojun은 항상 사이트에 공개되어야 합니다.');
    const data = { schemaVersion: 1, updatedAt: input.updatedAt, people };
    if (byteLength(JSON.stringify(data, null, 2) + '\n') > MAX_BYTES) issue('저장할 JSON이 256KB를 넘습니다. 내용을 줄여 주세요.');
    return { ok: errors.length === 0, errors, data: errors.length ? null : data };
  }

  class ApiError extends Error {
    constructor(code, status = 0, retryAt = 0) {
      super('GitHub request could not be completed.');
      this.name = 'ApiError';
      this.code = code;
      this.status = status;
      this.retryAt = retryAt;
    }
  }

  function createGitHubClient({ getToken, fetchImpl = globalThis.fetch, timeoutMs = 20000 }) {
    const pending = new Set();
    const allowedPaths = new Set(['/user', REPO_API, CONTENT_API, RUNS_API]);
    async function request(path, options = {}) {
      const url = new URL(path, API_ORIGIN);
      const method = options.method || 'GET';
      if (url.origin !== API_ORIGIN || url.username || url.password || !allowedPaths.has(url.pathname) || !['GET', 'PUT'].includes(method) || (method === 'PUT' && url.pathname !== CONTENT_API)) throw new ApiError('endpoint');
      const authenticated = options.authenticated !== false && url.pathname !== RUNS_API;
      const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      if (authenticated) {
        const credential = getToken();
        if (!credential) throw new ApiError('auth', 401);
        headers.Authorization = 'Bearer ' + credential;
      }
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      const controller = new AbortController();
      let timedOut = false;
      pending.add(controller);
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1, options.timeoutMs || timeoutMs));
      try {
        const response = await fetchImpl(url.href, {
          method,
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          signal: controller.signal
        });
        let payload = null;
        try { payload = await response.json(); } catch (_) { /* Error bodies are never echoed. */ }
        if (!response.ok) {
          const limited = response.status === 429 || (response.status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.get('retry-after') || /rate limit|secondary rate|abuse/i.test(String(payload && payload.message || ''))));
          const retry = response.headers.get('retry-after');
          const retryAt = retry ? (Number.isFinite(Number(retry)) ? Date.now() + Number(retry) * 1000 : Date.parse(retry)) : Number(response.headers.get('x-ratelimit-reset') || 0) * 1000;
          throw new ApiError(limited ? 'rate' : 'http', response.status, Number.isFinite(retryAt) ? retryAt : 0);
        }
        if (!isObject(payload)) throw new ApiError('response', response.status);
        return payload;
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(timedOut ? 'timeout' : (controller.signal.aborted ? 'aborted' : 'network'));
      } finally {
        clearTimeout(timer);
        pending.delete(controller);
      }
    }
    return { request, abortAll() { pending.forEach(controller => controller.abort()); pending.clear(); } };
  }

  function encodeBase64(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    return btoa(binary);
  }

  function decodeContentResponse(response) {
    if (!isObject(response) || response.type !== 'file' || response.path !== FILE_PATH || response.encoding !== 'base64' || !SHA_PATTERN.test(response.sha || '') || !Number.isInteger(response.size) || response.size > MAX_BYTES || response.size < 0 || typeof response.content !== 'string' || response.content.length > MAX_BYTES * 1.5) throw new ApiError('content');
    let source;
    try {
      const binary = atob(response.content.replace(/\s/g, ''));
      if (binary.length > MAX_BYTES) throw new Error('size');
      source = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
    } catch (_) { throw new ApiError('content'); }
    const result = validateContent(source);
    if (!result.ok) {
      const error = new ApiError('schema');
      error.validationErrors = result.errors;
      throw error;
    }
    return { content: result.data, sha: response.sha };
  }

  function selectDeploymentRun(runs, sha) {
    if (!Array.isArray(runs) || !SHA_PATTERN.test(sha || '')) return null;
    const matches = runs.filter(run => isObject(run) && run.head_sha === sha && run.head_branch === BRANCH && typeof run.path === 'string' && run.path.split('@')[0] === WORKFLOW_PATH && Number.isSafeInteger(run.id) && run.id > 0);
    matches.sort((a, b) => (Number(b.run_number || 0) - Number(a.run_number || 0)) || (Number(b.run_attempt || 0) - Number(a.run_attempt || 0)) || b.id - a.id);
    return matches[0] || null;
  }

  // Pure helpers are available to local Node tests; no browser session state is exported.
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = { validateContent, isSafeUrl, encodeBase64, decodeContentResponse, selectDeploymentRun, createGitHubClient, ApiError, MAX_BYTES };
    return;
  }

  const byId = id => document.getElementById(id);
  const ui = {};
  [
    'auth-panel', 'auth-form', 'github-token', 'connect-button', 'auth-message', 'session-bar', 'session-identity', 'logout-button',
    'environment-error', 'load-panel', 'load-error-panel', 'load-error-message', 'retry-load-button', 'notice-panel', 'notice-message', 'undo-button',
    'conflict-panel', 'conflict-title', 'conflict-message', 'conflict-export-button', 'conflict-reload-button',
    'deployment-panel', 'deployment-title', 'deployment-message', 'commit-link', 'run-link', 'check-deployment-button',
    'workspace', 'member-count', 'member-search', 'member-list', 'add-member-button', 'export-button', 'import-button', 'reload-button', 'draft-import',
    'editor-person-name', 'editor-person-route', 'person-visibility', 'toggle-person-button', 'visibility-note', 'person-form', 'editor-fields',
    'save-bar', 'draft-status', 'save-detail', 'preview-button', 'review-save-button',
    'add-member-dialog', 'close-add-dialog', 'add-member-form', 'new-member-id', 'new-member-name', 'new-member-role', 'new-member-bio', 'new-member-error',
    'review-dialog', 'close-review-dialog', 'review-title', 'review-description', 'review-content', 'review-json', 'review-save-controls', 'review-confirm', 'confirm-save-button'
  ].forEach(id => { ui[id] = byId(id); });

  let sessionToken = '';
  let sessionGeneration = 0;
  let undoAction = null;
  let reviewRevision = -1;
  let pollingTimer = null;
  let deploymentGeneration = 0;
  let deploymentBusy = false;
  const state = {
    authenticated: false,
    phase: 'signed-out',
    content: null,
    baseSha: '',
    baseline: '',
    selectedId: '',
    dirty: false,
    revision: 0,
    conflict: false,
    uncertain: false,
    deployment: null,
    retryAfter: 0
  };
  const client = createGitHubClient({ getToken: () => sessionToken });

  function element(tag, className = '', textValue) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (textValue !== undefined) item.textContent = String(textValue);
    return item;
  }
  function button(label, className, action) {
    const item = element('button', className, label);
    item.type = 'button';
    item.addEventListener('click', action);
    return item;
  }
  function currentPerson() { return state.content && state.content.people.find(person => person.id === state.selectedId); }
  function canEdit() { return state.authenticated && state.phase === 'ready'; }
  function isBusy() { return ['authenticating', 'loading', 'saving'].includes(state.phase); }
  function friendlyTime(value) {
    if (!Number.isFinite(value) || !value) return '';
    return new Date(value).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  }
  function errorMessage(error, context = 'read') {
    if (error.code === 'rate') return 'GitHub API 요청 한도에 도달했습니다.' + (error.retryAt > Date.now() ? ' ' + friendlyTime(error.retryAt) + ' 이후 다시 시도해 주세요.' : ' 잠시 뒤 다시 시도해 주세요.');
    if (error.status === 401) return 'GitHub 인증이 만료되었거나 토큰이 올바르지 않습니다. 토큰을 다시 입력해 주세요.';
    if (error.status === 403) return 'GitHub가 요청을 허용하지 않았습니다. 토큰의 ionicstudio 저장소 선택, Contents의 Read and write 권한, 유효기간과 브랜치 규칙을 확인해 주세요.';
    if (error.status === 404) return '저장소 또는 콘텐츠 파일을 찾을 수 없습니다. 토큰이 ionicstudio 저장소에 접근할 수 있는지 확인해 주세요.';
    if (error.status === 409) return 'GitHub의 내용이 다른 곳에서 변경되었습니다. 현재 초안을 보관한 뒤 최신 내용을 다시 불러와 주세요.';
    if (error.status === 422) return 'GitHub가 저장 요청을 받아들이지 않았습니다. 콘텐츠 형식과 저장소의 브랜치 규칙을 확인해 주세요. 초안은 유지됩니다.';
    if (error.code === 'schema') return 'GitHub 콘텐츠 형식을 확인해 주세요. ' + (error.validationErrors || []).slice(0, 3).join(' ');
    if (error.code === 'content') return '콘텐츠 파일이나 저장 버전의 형식이 올바르지 않습니다. 편집을 시작하지 않았습니다.';
    if (error.code === 'owner') return 'ahehdtnv00 소유자 계정의 토큰으로만 이 편집기를 사용할 수 있습니다.';
    if (error.code === 'repository') return '지정된 공개 저장소의 소유자·저장소 정보가 일치하지 않습니다. 연결을 중단했습니다.';
    if (error.code === 'permissions') return '저장소의 쓰기 권한과 관리자 또는 유지관리 권한을 확인할 수 없습니다.';
    if (error.code === 'timeout') return context === 'write' ? 'GitHub 응답이 늦어 저장 결과를 확인할 수 없습니다.' : 'GitHub 응답이 늦어 요청을 중단했습니다. 잠시 뒤 다시 시도해 주세요.';
    if (error.code === 'network') return context === 'write' ? '연결이 끊겨 GitHub 저장 결과를 확인할 수 없습니다.' : 'GitHub에 연결할 수 없습니다. 네트워크 상태를 확인하고 다시 시도해 주세요.';
    return context === 'write' ? '저장 결과를 확인하지 못했습니다. 현재 초안은 유지됩니다.' : 'GitHub에서 정상적인 응답을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  }
  function showNotice(message, action = null) {
    ui['notice-message'].textContent = message;
    ui['notice-panel'].hidden = false;
    undoAction = action;
    ui['undo-button'].hidden = !action;
  }
  function showConflict(message, uncertain = false) {
    state.conflict = !uncertain;
    state.uncertain = uncertain;
    ui['conflict-title'].textContent = uncertain ? '저장 결과 확인이 필요합니다.' : '다른 곳에서 내용이 변경되었습니다.';
    ui['conflict-message'].textContent = message;
    ui['conflict-panel'].hidden = false;
    updateControls();
  }
  function invalidateSession() {
    sessionGeneration += 1;
    sessionToken = '';
    ui['github-token'].value = '';
    client.abortAll();
    stopPolling();
    state.authenticated = false;
  }
  function expireSession() {
    invalidateSession();
    state.phase = 'signed-out';
    ui['auth-message'].textContent = '인증이 만료되었습니다. 초안은 이 탭에 유지되어 있습니다. 다시 연결해 주세요.';
    ui['auth-message'].classList.add('is-error');
    updateControls();
  }
  function markDirty() {
    state.revision += 1;
    reviewRevision = -1;
    state.dirty = Boolean(state.content && JSON.stringify(state.content) !== state.baseline);
    updateControls();
  }
  function updateControls() {
    const editable = canEdit();
    const busy = isBusy();
    ui['auth-panel'].hidden = state.authenticated;
    ui['session-bar'].hidden = !state.authenticated;
    ui['session-identity'].textContent = OWNER + ' · 연결됨';
    ui['connect-button'].disabled = busy;
    ui['github-token'].disabled = busy;
    ui['connect-button'].textContent = state.phase === 'authenticating' ? '권한 확인 중' : '편집기 연결';
    ui['logout-button'].disabled = state.phase === 'saving';
    ui['load-panel'].hidden = state.phase !== 'loading';
    ui['workspace'].hidden = !state.content;
    ui['save-bar'].hidden = !state.content;
    ui['editor-fields'].disabled = !editable;
    ui['add-member-button'].disabled = !editable || Boolean(state.content && state.content.people.length >= MAX_PEOPLE);
    ui['toggle-person-button'].disabled = !editable || !currentPerson() || state.selectedId === 'seojun';
    ui['reload-button'].disabled = !editable;
    ui['retry-load-button'].disabled = !state.authenticated || busy;
    ui['import-button'].disabled = !editable;
    ui['export-button'].disabled = !state.content;
    ui['conflict-export-button'].disabled = !state.content;
    ui['conflict-reload-button'].disabled = !state.authenticated || busy;
    ui['preview-button'].disabled = !state.content || state.phase === 'saving';
    ui['review-save-button'].disabled = !editable || !state.dirty || state.conflict || state.uncertain;
    ui['member-search'].disabled = state.phase === 'saving';
    ui['member-list'].querySelectorAll('button').forEach(item => { item.disabled = state.phase === 'saving'; });
    ui['undo-button'].disabled = !editable;
    if (state.phase === 'saving') {
      ui['draft-status'].textContent = 'GitHub에 저장하고 있습니다';
      ui['save-detail'].textContent = '응답이 올 때까지 이 탭을 열어 두세요.';
    } else if (state.uncertain) {
      ui['draft-status'].textContent = '저장 결과 확인 필요';
      ui['save-detail'].textContent = '중복 저장을 막기 위해 최신 내용을 확인할 때까지 저장을 잠갔습니다.';
    } else if (state.conflict) {
      ui['draft-status'].textContent = '초안 유지됨 · 충돌 확인 필요';
      ui['save-detail'].textContent = '초안을 백업하고 GitHub의 최신 버전을 확인해 주세요.';
    } else if (state.dirty) {
      ui['draft-status'].textContent = '저장하지 않은 변경사항';
      ui['save-detail'].textContent = state.authenticated ? '미리보기에서 확인한 뒤 GitHub에 저장하세요.' : '초안은 유지됩니다. 다시 연결하거나 JSON으로 백업할 수 있습니다.';
    } else {
      ui['draft-status'].textContent = state.deployment ? 'GitHub에 저장됨' : '변경사항 없음';
      ui['save-detail'].textContent = state.deployment ? '사이트 반영 여부는 배포 상태에서 확인하세요.' : 'GitHub에서 불러온 내용입니다.';
    }
  }

  function renderMemberList() {
    if (!state.content) return;
    ui['member-list'].replaceChildren();
    ui['member-count'].textContent = String(state.content.people.length).padStart(2, '0');
    const query = ui['member-search'].value.trim().toLocaleLowerCase('ko-KR');
    const people = state.content.people.filter(person => !query || (person.name + ' ' + person.role + ' ' + person.englishName).toLocaleLowerCase('ko-KR').includes(query));
    people.forEach(person => {
      const item = button('', 'member-item' + (person.published ? '' : ' is-hidden'), () => {
        if (state.phase === 'saving') return;
        state.selectedId = person.id;
        renderMemberList();
        renderEditor();
      });
      item.setAttribute('aria-pressed', person.id === state.selectedId ? 'true' : 'false');
      item.setAttribute('aria-label', (person.name || '이름 없음') + ', ' + (person.published ? '공개' : '사이트에서 숨김') + ', 편집');
      item.append(element('strong', '', person.name || '이름 없음'), element('span', 'member-state', person.published ? '공개' : '숨김'), element('span', 'member-role', person.role || '역할 미입력'));
      item.disabled = state.phase === 'saving';
      ui['member-list'].append(item);
    });
    if (!people.length) ui['member-list'].append(element('p', 'member-empty', '검색 결과가 없습니다.'));
  }

  function formField(label, id, value, options, onChange) {
    const wrapper = element('div', 'admin-field' + (options.full ? ' field-full' : ''));
    const caption = element('label', '', label);
    caption.htmlFor = id;
    if (options.required) caption.append(element('span', 'field-required', '필수'));
    const input = element(options.multiline ? 'textarea' : 'input');
    input.id = id;
    if (!options.multiline) input.type = options.type || 'text';
    else input.rows = options.rows || 3;
    input.value = value === undefined || value === null ? '' : String(value);
    if (options.max) input.maxLength = options.max;
    if (options.required) input.required = true;
    if (options.readonly) input.readOnly = true;
    if (options.placeholder) input.placeholder = options.placeholder;
    if (options.type === 'number') { input.min = '0'; input.max = '10000'; input.step = '1'; }
    if (options.type === 'url' || options.readonly) { input.spellcheck = false; input.autocapitalize = 'none'; }
    input.addEventListener('input', () => { if (canEdit() && onChange) onChange(input.value); });
    wrapper.append(caption, input);
    if (options.help) {
      const help = element('p', 'admin-help', options.help);
      help.id = id + '-help';
      input.setAttribute('aria-describedby', help.id);
      wrapper.append(help);
    }
    return wrapper;
  }
  function section(title, count, open = false) {
    const details = element('details', 'editor-section');
    details.open = open;
    const summary = element('summary');
    const label = element('span', '', title);
    if (count !== undefined) label.append(element('span', 'section-count', String(count).padStart(2, '0')));
    summary.append(label);
    const content = element('div', 'section-content');
    details.append(summary, content);
    return { details, content };
  }
  function refreshAfterStructure(focusId) {
    markDirty();
    renderMemberList();
    renderEditor();
    if (focusId) {
      const input = byId(focusId);
      if (input) {
        let parent = input.parentElement;
        while (parent) { if (parent.tagName === 'DETAILS') parent.open = true; parent = parent.parentElement; }
        input.focus();
      }
    }
  }
  function recordControls(list, index, label, refresh, focusId, limit = 50) {
    const controls = element('div', 'record-controls');
    const up = button('위로', '', () => {
      if (!canEdit() || index < 1) return;
      [list[index - 1], list[index]] = [list[index], list[index - 1]];
      refresh(focusId(index - 1));
    });
    up.disabled = index === 0;
    up.setAttribute('aria-label', label + ' 위로 이동');
    const down = button('아래로', '', () => {
      if (!canEdit() || index >= list.length - 1) return;
      [list[index + 1], list[index]] = [list[index], list[index + 1]];
      refresh(focusId(index + 1));
    });
    down.disabled = index === list.length - 1;
    down.setAttribute('aria-label', label + ' 아래로 이동');
    const remove = button('삭제', 'delete-entry', () => {
      if (!canEdit()) return;
      const removed = list.splice(index, 1)[0];
      const personId = state.selectedId;
      refresh();
      showNotice(label + ' 항목을 초안에서 삭제했습니다.', () => {
        if (!canEdit()) return;
        if (list.length >= limit) { showNotice('항목 수가 최대치에 도달해 되돌릴 수 없습니다. 먼저 다른 항목을 정리해 주세요.'); return; }
        list.splice(Math.min(index, list.length), 0, removed);
        state.selectedId = personId;
        refreshAfterStructure(focusId(index));
        showNotice('삭제한 항목을 되돌렸습니다.');
      });
    });
    remove.setAttribute('aria-label', label + ' 삭제');
    controls.append(up, down, remove);
    return controls;
  }
  function linksEditor(links, prefix, allowAsset) {
    const area = element('div', 'nested-links');
    if (allowAsset) area.append(element('h5', '', '공개 증빙 링크'));
    if (!links.length) area.append(element('p', 'section-empty', allowAsset ? '공개용 자격증이나 성적표 링크를 추가할 수 있습니다.' : 'GitHub, 포트폴리오 등 프로필 링크를 추가할 수 있습니다.'));
    links.forEach((link, index) => {
      const row = element('div', 'link-editor');
      const heading = element('div', 'record-editor-heading');
      heading.append(element('h4', '', '링크 ' + (index + 1)), recordControls(links, index, '링크 ' + (index + 1), refreshAfterStructure, n => prefix + '-' + n + '-label', 10));
      const grid = element('div', 'field-grid');
      grid.append(formField('링크 이름', prefix + '-' + index + '-label', link.label, { max: 120, required: true, placeholder: allowAsset ? '예: 자격확인서 PDF' : '예: GitHub' }, value => { link.label = value; markDirty(); }));
      grid.append(formField('주소', prefix + '-' + index + '-url', link.url, { max: 2048, required: true, type: allowAsset ? 'text' : 'url', placeholder: allowAsset ? '/assets/credentials/public-certificate.pdf' : 'https://', help: allowAsset ? 'HTTPS 주소 또는 이미 업로드된 /assets/ 공개 PDF·이미지. 내부 경로에는 영문·숫자를 사용하며, 개인정보를 가린 파일만 연결하세요.' : 'HTTPS 주소만 사용할 수 있습니다.' }, value => { link.url = value; markDirty(); }));
      row.append(heading, grid);
      area.append(row);
    });
    const add = button('링크 추가', 'button compact section-add-button', () => {
      if (!canEdit() || links.length >= 10) return;
      links.push({ label: '', url: '' });
      refreshAfterStructure(prefix + '-' + (links.length - 1) + '-label');
    });
    add.disabled = links.length >= 10;
    area.append(add);
    return area;
  }

  function renderEditor() {
    const person = currentPerson();
    if (!person) return;
    const openSections = new Set(Array.from(ui['editor-fields'].querySelectorAll('details[open]')).map(item => item.dataset.section));
    const samePerson = ui['editor-fields'].dataset.person === person.id;
    ui['editor-fields'].dataset.person = person.id;
    ui['editor-fields'].replaceChildren();
    ui['editor-person-name'].textContent = person.name || '이름 없음';
    ui['editor-person-route'].textContent = '/people/' + person.id + '/';
    ui['person-visibility'].textContent = person.published ? '사이트에 공개' : '사이트에서 숨김';
    ui['toggle-person-button'].textContent = person.published ? '사이트에서 숨기기' : '사이트에 공개하기';
    ui['visibility-note'].textContent = person.id === 'seojun' ? '기본 프로필 seojun은 항상 공개됩니다. 프로필의 내용은 자유롭게 수정할 수 있습니다.' : '숨긴 항목도 공개 JSON과 GitHub 기록에는 남습니다.';

    const basic = section('기본 정보', undefined, true);
    basic.details.dataset.section = 'basic';
    const grid = element('div', 'field-grid');
    const editText = (key, updateTitle = false) => value => {
      person[key] = value;
      markDirty();
      if (updateTitle) { ui['editor-person-name'].textContent = person.name || '이름 없음'; renderMemberList(); }
    };
    grid.append(
      formField('이름', 'person-name', person.name, { max: 120, required: true }, editText('name', true)),
      formField('영문 이름', 'person-english-name', person.englishName, { max: 120 }, editText('englishName')),
      formField('역할', 'person-role', person.role, { max: 120, required: true }, value => { person.role = value; markDirty(); renderMemberList(); }),
      formField('프로필 ID', 'person-id', person.id, { readonly: true, help: '프로필 주소에 사용되며 생성 후에는 변경할 수 없습니다.' }),
      formField('한 줄 소개', 'person-tagline', person.tagline, { max: 300, full: true, help: '팀 목록에 함께 표시할 짧은 소개입니다.' }, editText('tagline')),
      formField('소개', 'person-bio', person.bio, { max: 5000, multiline: true, rows: 5, required: true, full: true }, editText('bio')),
      formField('다른 이름', 'person-aliases', person.aliases.join('\n'), { multiline: true, max: 1220, rows: 2, full: true, help: '한 줄에 하나씩, 최대 10개. 예: Joy K' }, value => { person.aliases = value.split(/\r?\n/).map(item => item.trim()).filter(Boolean); markDirty(); })
    );
    basic.content.append(grid);
    const order = element('div', 'member-order');
    order.append(element('p', '', '팀 목록 표시 순서'));
    const personIndex = state.content.people.indexOf(person);
    const earlier = button('앞으로 이동', 'text-button', () => {
      if (!canEdit() || personIndex === 0) return;
      [state.content.people[personIndex - 1], state.content.people[personIndex]] = [state.content.people[personIndex], state.content.people[personIndex - 1]];
      refreshAfterStructure('person-name');
    });
    const later = button('뒤로 이동', 'text-button', () => {
      if (!canEdit() || personIndex === state.content.people.length - 1) return;
      [state.content.people[personIndex + 1], state.content.people[personIndex]] = [state.content.people[personIndex], state.content.people[personIndex + 1]];
      refreshAfterStructure('person-name');
    });
    earlier.disabled = personIndex === 0;
    later.disabled = personIndex === state.content.people.length - 1;
    order.append(earlier, later);
    basic.content.append(order);
    ui['editor-fields'].append(basic.details);

    const configurations = [
      { key: 'careers', title: '경력', singular: '경력', first: 'title', blank: () => ({ period: '', title: '', organization: '', description: '', url: '' }), fields: [
        ['title', '직책 또는 활동', 200, true], ['organization', '기관·소속', 200], ['period', '기간', 100], ['url', '관련 링크', 2048, false, 'url'], ['description', '설명', 2000, false, 'textarea']
      ] },
      { key: 'awards', title: '수상', singular: '수상', first: 'title', blank: () => ({ year: '', title: '', detail: '', result: '', url: '' }), fields: [
        ['title', '수상명·대회명', 200, true], ['year', '연도·시기', 100], ['result', '수상 결과', 100], ['url', '공식 결과 링크', 2048, false, 'url'], ['detail', '설명', 2000, false, 'textarea']
      ] },
      { key: 'qualifications', title: '자격', singular: '자격', first: 'name', blank: () => ({ name: '', date: '', detail: '', score: '', links: [] }), fields: [
        ['name', '자격명', 200, true], ['date', '취득일·발급일', 100], ['score', '등급·점수', 100], ['detail', '설명', 2000, false, 'textarea']
      ] }
    ];
    configurations.forEach(configuration => {
      const list = person[configuration.key];
      const group = section(configuration.title, list.length, samePerson && openSections.has(configuration.key));
      group.details.dataset.section = configuration.key;
      group.content.append(element('p', 'section-description', '위에서 아래 순서로 표시됩니다. 최대 50개까지 등록할 수 있습니다.'));
      if (!list.length) group.content.append(element('p', 'section-empty', '등록된 ' + configuration.singular + ' 항목이 없습니다.'));
      list.forEach((record, index) => {
        const row = element('div', 'record-editor');
        const heading = element('div', 'record-editor-heading');
        heading.append(element('h4', '', configuration.singular + ' ' + String(index + 1).padStart(2, '0')), recordControls(list, index, configuration.singular + ' ' + (index + 1), refreshAfterStructure, n => configuration.key + '-' + n + '-' + configuration.first));
        const fields = element('div', 'field-grid');
        configuration.fields.forEach(([key, label, max, required, type]) => {
          fields.append(formField(label, configuration.key + '-' + index + '-' + key, record[key], { max, required, type: type === 'url' ? 'url' : 'text', multiline: type === 'textarea', full: type === 'textarea', placeholder: type === 'url' ? 'https://' : '', help: type === 'url' ? '선택 입력. HTTPS 주소만 사용할 수 있습니다.' : '' }, value => { record[key] = value; markDirty(); }));
        });
        if (configuration.key === 'qualifications') fields.append(linksEditor(record.links, 'qualification-' + index + '-link', true));
        row.append(heading, fields);
        group.content.append(row);
      });
      const add = button(configuration.singular + ' 추가', 'button compact section-add-button', () => {
        if (!canEdit() || list.length >= 50) return;
        list.push(configuration.blank());
        refreshAfterStructure(configuration.key + '-' + (list.length - 1) + '-' + configuration.first);
      });
      add.disabled = list.length >= 50;
      group.content.append(add);
      ui['editor-fields'].append(group.details);
    });

    const profileLinks = section('프로필 링크', person.links.length, samePerson && openSections.has('links'));
    profileLinks.details.dataset.section = 'links';
    profileLinks.content.append(linksEditor(person.links, 'profile-link', false));
    ui['editor-fields'].append(profileLinks.details);
    const research = section('연구 표시', undefined, samePerson && openSections.has('research'));
    research.details.dataset.section = 'research';
    const checkLabel = element('label', 'admin-checkbox');
    const check = element('input');
    check.type = 'checkbox';
    check.id = 'person-show-research';
    check.checked = person.showResearch;
    check.addEventListener('change', () => { if (canEdit()) { person.showResearch = check.checked; markDirty(); } });
    checkLabel.append(check, element('span', '', '프로필에 연구 정보 표시'));
    research.content.append(checkLabel);
    const researchGrid = element('div', 'field-grid');
    researchGrid.classList.add('research-fields');
    researchGrid.append(
      formField('공개 프리프린트 수', 'person-research-count', person.researchCount, { type: 'number', help: '프로필에 표시할 연구 편수입니다.' }, value => { person.researchCount = value === '' ? NaN : Number(value); markDirty(); }),
      formField('연구 분야', 'person-research-focus', person.researchFocus.join('\n'), { multiline: true, max: 2440, rows: 3, help: '한 줄에 하나씩, 최대 20개.' }, value => { person.researchFocus = value.split(/\r?\n/).map(item => item.trim()).filter(Boolean); markDirty(); })
    );
    research.content.append(researchGrid);
    ui['editor-fields'].append(research.details);
    updateControls();
  }

  function applyLoadedContent(loaded) {
    if (state.deployment && loaded.sha !== state.baseSha) {
      stopPolling();
      state.deployment = null;
      ui['deployment-panel'].hidden = true;
    }
    state.content = loaded.content;
    state.baseSha = loaded.sha;
    state.baseline = JSON.stringify(loaded.content);
    state.dirty = false;
    state.conflict = false;
    state.uncertain = false;
    state.revision += 1;
    reviewRevision = -1;
    undoAction = null;
    ui['undo-button'].hidden = true;
    ui['conflict-panel'].hidden = true;
    ui['load-error-panel'].hidden = true;
    if (!state.content.people.some(person => person.id === state.selectedId)) state.selectedId = state.content.people[0].id;
    renderMemberList();
    renderEditor();
  }

  async function readCurrent({ preserveDraft = false } = {}) {
    if (!state.authenticated) return;
    const generation = sessionGeneration;
    state.phase = 'loading';
    ui['load-error-panel'].hidden = true;
    updateControls();
    try {
      const response = await client.request(CONTENT_API + '?ref=' + BRANCH);
      const loaded = decodeContentResponse(response);
      if (generation !== sessionGeneration) return;
      state.phase = 'ready';
      if (preserveDraft && state.content && state.dirty) {
        if (loaded.sha !== state.baseSha) showConflict('연결을 다시 확인하는 동안 GitHub의 저장 버전이 달라졌습니다. 현재 초안은 덮어쓰지 않았습니다.');
        else {
          state.conflict = false;
          state.uncertain = false;
          ui['conflict-panel'].hidden = true;
          showNotice('다시 연결했습니다. 저장하지 않은 초안은 그대로 유지됩니다.');
        }
      } else {
        applyLoadedContent(loaded);
      }
      updateControls();
    } catch (error) {
      if (generation !== sessionGeneration || error.code === 'aborted') return;
      if (error.status === 401) { expireSession(); return; }
      state.phase = state.content ? 'ready' : 'load-error';
      ui['load-error-message'].textContent = errorMessage(error);
      ui['load-error-panel'].hidden = false;
      if (state.content) showConflict('GitHub의 최신 버전을 확인하지 못했습니다. 현재 초안은 유지했으며, 다시 불러오기에 성공할 때까지 저장할 수 없습니다.');
      updateControls();
    }
  }

  async function authenticate(event) {
    event.preventDefault();
    if (isBusy()) return;
    const entered = ui['github-token'].value.trim();
    ui['github-token'].value = '';
    if (!/^github_pat_[A-Za-z0-9_]{15,500}$/.test(entered)) {
      ui['auth-message'].textContent = 'github_pat_로 시작하는 fine-grained 토큰을 입력해 주세요.';
      ui['auth-message'].classList.add('is-error');
      ui['github-token'].focus();
      return;
    }
    invalidateSession();
    const generation = sessionGeneration;
    sessionToken = entered;
    state.phase = 'authenticating';
    ui['auth-message'].textContent = 'GitHub 계정과 저장소 권한을 확인하고 있습니다.';
    ui['auth-message'].classList.remove('is-error');
    ui['load-error-panel'].hidden = true;
    updateControls();
    try {
      const user = await client.request('/user');
      if (generation !== sessionGeneration) return;
      if (user.login !== OWNER || user.id !== OWNER_ID) throw new ApiError('owner');
      const repository = await client.request(REPO_API);
      if (generation !== sessionGeneration) return;
      if (repository.id !== REPOSITORY_ID || repository.full_name !== REPOSITORY || repository.private !== false || !repository.owner || repository.owner.login !== OWNER || repository.owner.id !== OWNER_ID) throw new ApiError('repository');
      const permissions = repository.permissions || {};
      if (permissions.push !== true || (permissions.admin !== true && permissions.maintain !== true)) throw new ApiError('permissions');
      state.authenticated = true;
      state.phase = 'ready';
      ui['auth-message'].textContent = '';
      await readCurrent({ preserveDraft: true });
    } catch (error) {
      if (generation !== sessionGeneration || error.code === 'aborted') return;
      invalidateSession();
      state.phase = 'signed-out';
      ui['auth-message'].textContent = errorMessage(error);
      ui['auth-message'].classList.add('is-error');
      updateControls();
    }
  }

  async function reloadContent() {
    if (!state.authenticated || isBusy()) return;
    if (state.dirty && !window.confirm('저장하지 않은 현재 초안을 GitHub의 최신 내용으로 바꿀까요? 필요한 내용은 먼저 JSON으로 백업해 주세요.')) return;
    await readCurrent();
    if (state.phase === 'ready' && !state.conflict && !state.uncertain) showNotice('GitHub의 최신 내용을 불러왔습니다.');
  }

  function exportDraft() {
    if (!state.content) return;
    const checked = validateContent(state.content);
    // Invalid in-progress fields can still be backed up, without any session data.
    const source = JSON.stringify(checked.ok ? checked.data : state.content, null, 2) + '\n';
    const blob = new Blob([source], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = element('a');
    link.href = objectUrl;
    link.download = 'ionic-studio-draft-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.json';
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    showNotice(checked.ok ? '초안 JSON을 내려받았습니다. 백업 파일에는 GitHub 토큰이 포함되지 않습니다.' : '작성 중인 초안을 내려받았습니다. 미완성 항목은 수정해야 다시 가져오거나 저장할 수 있습니다.');
  }

  async function importDraft(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file || !canEdit()) return;
    if (file.size > MAX_BYTES) { showNotice('백업 파일은 256KB 이하여야 합니다.'); return; }
    const generation = sessionGeneration;
    const revision = state.revision;
    let source;
    try { source = await file.text(); } catch (_) { showNotice('백업 파일을 읽을 수 없습니다.'); return; }
    if (generation !== sessionGeneration || revision !== state.revision || !canEdit()) { showNotice('편집 상태가 바뀌었습니다. 백업 파일을 다시 선택해 주세요.'); return; }
    const checked = validateContent(source);
    if (!checked.ok) { showNotice('가져오지 않았습니다. ' + checked.errors.slice(0, 5).join(' ')); return; }
    const incomingIds = new Set(checked.data.people.map(person => person.id));
    if (state.content.people.some(person => !incomingIds.has(person.id))) {
      showNotice('기존 팀원 ID를 삭제하거나 변경하는 백업은 가져올 수 없습니다. 팀원을 없애려면 사이트에서 숨기기를 사용하세요.');
      return;
    }
    if (!window.confirm('백업 파일의 내용으로 현재 초안을 바꿀까요? GitHub에는 미리보기를 확인한 뒤 별도로 저장합니다.')) return;
    checked.data.updatedAt = state.content.updatedAt;
    state.content = checked.data;
    undoAction = null;
    ui['undo-button'].hidden = true;
    markDirty();
    renderMemberList();
    renderEditor();
    showNotice('백업을 초안으로 가져왔습니다. 전체 내용을 확인한 뒤 GitHub에 저장하세요.');
  }

  function addMember(event) {
    event.preventDefault();
    if (!canEdit() || state.content.people.length >= MAX_PEOPLE) return;
    const id = ui['new-member-id'].value.trim();
    const person = {
      id, name: ui['new-member-name'].value.trim(), englishName: '', aliases: [], role: ui['new-member-role'].value.trim(), tagline: '', bio: ui['new-member-bio'].value.trim(), published: false,
      researchCount: 0, showResearch: false, researchFocus: [], links: [], careers: [], awards: [], qualifications: []
    };
    const checked = validateContent({ ...state.content, people: [...state.content.people, person] });
    if (!checked.ok) { ui['new-member-error'].textContent = checked.errors.slice(0, 5).join('\n'); return; }
    state.content.people.push(person);
    state.selectedId = id;
    ui['member-search'].value = '';
    ui['add-member-dialog'].close();
    refreshAfterStructure('person-name');
    showNotice('새 팀원을 숨김 상태로 추가했습니다. 공개 여부를 바꾼 뒤 GitHub에 저장하면 사이트에 표시됩니다.');
  }

  function appendPreviewLink(parent, link) {
    const line = element('p', 'preview-link');
    line.append(element('span', 'preview-link-label', link.label + ' — '), document.createTextNode(link.url));
    parent.append(line);
  }
  function renderPreview(content) {
    ui['review-content'].replaceChildren();
    content.people.forEach(person => {
      const article = element('article', 'preview-person');
      const heading = element('div', 'preview-person-heading');
      const name = element('div');
      name.append(element('h3', '', person.name), element('p', 'preview-meta', [person.englishName, ...person.aliases].filter(Boolean).join(' · ')), element('p', 'preview-meta', person.role + ' / /people/' + person.id + '/'));
      heading.append(name, element('span', 'visibility-label', person.published ? '사이트에 공개' : '사이트에서 숨김'));
      article.append(heading);
      if (person.tagline) article.append(element('p', '', person.tagline));
      article.append(element('p', 'preview-bio', person.bio));
      if (!person.published) article.append(element('p', 'preview-meta', '사이트의 팀 목록과 프로필에서 숨깁니다. 공개 JSON과 GitHub 기록에는 남습니다.'));
      const groups = [
        ['경력', person.careers, entry => [entry.title, entry.organization, entry.period].filter(Boolean).join(' · '), entry => entry.description],
        ['수상', person.awards, entry => [entry.title, entry.year, entry.result].filter(Boolean).join(' · '), entry => entry.detail],
        ['자격', person.qualifications, entry => [entry.name, entry.date, entry.score].filter(Boolean).join(' · '), entry => entry.detail]
      ];
      groups.forEach(([title, entries, titleFor, detailFor]) => {
        if (!entries.length) return;
        article.append(element('h4', '', title));
        const list = element('ul', 'preview-list');
        entries.forEach(entry => {
          const item = element('li');
          item.append(element('strong', '', titleFor(entry)));
          if (detailFor(entry)) item.append(element('p', '', detailFor(entry)));
          if (entry.url) appendPreviewLink(item, { label: '관련 링크', url: entry.url });
          if (entry.links) entry.links.forEach(link => appendPreviewLink(item, link));
          list.append(item);
        });
        article.append(list);
      });
      if (person.links.length) { article.append(element('h4', '', '프로필 링크')); person.links.forEach(link => appendPreviewLink(article, link)); }
      if (person.showResearch) article.append(element('h4', '', '연구'), element('p', '', '공개 프리프린트 ' + person.researchCount + '편'));
      if (person.researchFocus.length) article.append(element('h4', '', '연구 분야'), element('p', '', person.researchFocus.join(', ')));
      ui['review-content'].append(article);
    });
    ui['review-json'].textContent = JSON.stringify(content, null, 2) + '\n';
  }

  function openPreview(forSave) {
    if (!state.content || state.phase === 'saving') return;
    const checked = validateContent(state.content);
    if (!checked.ok) { showNotice('내용을 확인해 주세요. ' + checked.errors.slice(0, 8).join(' ')); ui['notice-panel'].scrollIntoView({ block: 'center' }); return; }
    if (forSave && (!canEdit() || !state.dirty || state.conflict || state.uncertain)) return;
    const published = checked.data.people.filter(person => person.published).length;
    ui['review-title'].textContent = forSave ? '사이트에 반영할 내용 확인' : '내용 미리보기';
    ui['review-description'].textContent = '공개 ' + published + '명 · 사이트에서 숨김 ' + (checked.data.people.length - published) + '명. 아래 내용은 읽기 전용 미리보기입니다.';
    ui['review-save-controls'].hidden = !forSave;
    ui['review-confirm'].checked = false;
    ui['confirm-save-button'].disabled = true;
    reviewRevision = state.revision;
    renderPreview(checked.data);
    ui['review-dialog'].showModal();
    ui['review-dialog'].scrollTop = 0;
  }

  async function saveContent() {
    if (!canEdit() || !state.dirty || state.conflict || state.uncertain || !ui['review-confirm'].checked || reviewRevision !== state.revision || !SHA_PATTERN.test(state.baseSha)) return;
    const checked = validateContent({ ...state.content, updatedAt: new Date().toISOString() });
    if (!checked.ok) { ui['review-dialog'].close(); showNotice(checked.errors.slice(0, 5).join(' ')); return; }
    const generation = sessionGeneration;
    const savedContent = checked.data;
    const source = JSON.stringify(savedContent, null, 2) + '\n';
    const expectedSha = state.baseSha;
    state.phase = 'saving';
    ui['review-dialog'].close();
    ui['notice-panel'].hidden = true;
    updateControls();
    try {
      const response = await client.request(CONTENT_API, {
        method: 'PUT',
        body: { message: 'Update studio content from owner editor', content: encodeBase64(source), sha: expectedSha, branch: BRANCH }
      });
      if (generation !== sessionGeneration) return;
      if (!response.content || response.content.path !== FILE_PATH || !SHA_PATTERN.test(response.content.sha || '') || !response.commit || !SHA_PATTERN.test(response.commit.sha || '')) throw new ApiError('response');
      state.phase = 'ready';
      applyLoadedContent({ content: savedContent, sha: response.content.sha });
      showNotice('GitHub에 저장했습니다. 사이트 반영은 아래 배포 상태에서 별도로 확인합니다.');
      startDeploymentCheck(response.commit.sha);
      updateControls();
    } catch (error) {
      if (generation !== sessionGeneration || error.code === 'aborted') return;
      state.phase = 'ready';
      if (error.status === 409) {
        showConflict('다른 곳에서 이 콘텐츠를 수정해 저장 버전이 달라졌습니다. 이번 요청으로 덮어쓰지 않았으며 현재 초안은 그대로 유지됩니다.');
      } else if (error.code === 'network' || error.code === 'timeout' || error.code === 'response' || error.status >= 500) {
        showConflict(errorMessage(error, 'write') + ' GitHub가 이미 저장했을 수 있으므로, 최신 내용을 확인하기 전에는 다시 저장하지 않습니다.', true);
      } else {
        showNotice(errorMessage(error, 'write'));
        if (error.status === 401) expireSession();
      }
      updateControls();
    }
  }

  function stopPolling() {
    deploymentGeneration += 1;
    if (pollingTimer !== null) clearTimeout(pollingTimer);
    pollingTimer = null;
    deploymentBusy = false;
  }
  function deploymentMessage(title, message, status) {
    if (!state.deployment) return;
    state.deployment.status = status;
    ui['deployment-title'].textContent = title;
    ui['deployment-message'].textContent = message;
    ui['deployment-panel'].hidden = false;
    ui['check-deployment-button'].disabled = deploymentBusy;
  }
  function startDeploymentCheck(sha) {
    stopPolling();
    state.retryAfter = 0;
    state.deployment = { sha, deadline: Date.now() + POLL_DURATION, status: 'pending' };
    ui['commit-link'].href = REPO_WEB + '/commit/' + sha;
    ui['run-link'].href = REPO_WEB + '/actions/workflows/pages.yml';
    deploymentMessage('GitHub 저장됨 · 배포 중', '저장한 버전의 사이트 배포를 확인합니다. 자동 확인은 최대 2분 동안 진행합니다.', 'pending');
    const generation = deploymentGeneration;
    pollingTimer = setTimeout(() => checkDeployment(false, generation), 2500);
  }
  async function checkDeployment(manual = false, generation = deploymentGeneration) {
    if (!state.deployment || deploymentBusy || generation !== deploymentGeneration) return;
    if (state.retryAfter > Date.now()) {
      deploymentMessage('GitHub 저장됨 · 배포 확인 대기', 'GitHub 요청 한도 때문에 ' + friendlyTime(state.retryAfter) + ' 이후 다시 확인할 수 있습니다.', 'paused');
      return;
    }
    const deployment = state.deployment;
    if (!manual && Date.now() >= deployment.deadline) {
      deploymentMessage('GitHub 저장됨 · 배포 확인 필요', '2분 동안 배포 완료를 확인하지 못했습니다. 저장은 완료되었으며, 상태 다시 확인 또는 배포 과정 보기로 확인할 수 있습니다.', 'paused');
      return;
    }
    deploymentBusy = true;
    ui['check-deployment-button'].disabled = true;
    let continuePolling = !manual;
    try {
      const response = await client.request(RUNS_API + '?head_sha=' + deployment.sha + '&branch=' + BRANCH + '&per_page=20', { authenticated: false, timeoutMs: manual ? 15000 : Math.min(15000, Math.max(1, deployment.deadline - Date.now())) });
      if (generation !== deploymentGeneration || state.deployment !== deployment) return;
      const run = selectDeploymentRun(response.workflow_runs, deployment.sha);
      if (run) ui['run-link'].href = REPO_WEB + '/actions/runs/' + run.id;
      if (run && run.status === 'completed') {
        continuePolling = false;
        if (run.conclusion === 'success') deploymentMessage('사이트 배포 완료', '저장한 버전의 Pages 배포가 완료되었습니다. 사이트 보기에서 반영된 내용을 확인할 수 있습니다.', 'success');
        else {
          const result = { failure: '실패', cancelled: '취소', timed_out: '시간 초과', action_required: '승인 필요', skipped: '건너뜀', neutral: '미완료', stale: '만료' }[run.conclusion] || '미완료';
          deploymentMessage('GitHub 저장됨 · 사이트 배포 ' + result, 'GitHub 저장은 완료됐지만 사이트 반영을 확인하지 못했습니다. 배포 과정 보기에서 원인을 확인하세요.', 'failed');
        }
      } else if (manual) {
        continuePolling = false;
        deploymentMessage('GitHub 저장됨 · 배포 중', run ? '현재 배포가 진행 중입니다. 잠시 뒤 상태 다시 확인으로 확인할 수 있습니다.' : '이 저장 버전의 배포가 아직 목록에 없습니다. 잠시 뒤 다시 확인하거나 배포 과정을 확인하세요.', 'pending');
      } else {
        deploymentMessage('GitHub 저장됨 · 배포 중', run ? '저장한 버전의 배포가 진행 중입니다. 완료 여부를 계속 확인합니다.' : 'GitHub 저장은 완료되었습니다. 이 버전의 배포 시작을 기다리고 있습니다.', 'pending');
      }
    } catch (error) {
      if (generation !== deploymentGeneration || error.code === 'aborted') return;
      continuePolling = false;
      if (error.code === 'rate') state.retryAfter = Math.max(Date.now() + 60000, error.retryAt || 0);
      deploymentMessage('GitHub 저장됨 · 배포 확인 필요', error.code === 'rate' ? errorMessage(error) + ' 저장된 내용은 유지됩니다.' : '배포 상태를 읽지 못했습니다. GitHub 저장은 완료되어 있습니다. 상태 다시 확인 또는 배포 과정 보기로 확인해 주세요.', 'paused');
    } finally {
      if (generation === deploymentGeneration) {
        deploymentBusy = false;
        ui['check-deployment-button'].disabled = false;
        if (continuePolling && state.deployment === deployment) {
          const remaining = deployment.deadline - Date.now();
          if (remaining > 0) pollingTimer = setTimeout(() => checkDeployment(false, generation), Math.min(POLL_INTERVAL, remaining));
          else deploymentMessage('GitHub 저장됨 · 배포 확인 필요', '2분 동안 배포 완료를 확인하지 못했습니다. 저장은 완료됐으며 상태 다시 확인으로 이어서 확인할 수 있습니다.', 'paused');
        }
      }
    }
  }

  function logout() {
    if (state.phase === 'saving') return;
    if (state.dirty && !window.confirm('저장하지 않은 초안이 있습니다. 로그아웃하면 이 탭의 초안과 토큰을 지웁니다. 먼저 백업하려면 취소해 주세요.')) return;
    invalidateSession();
    state.phase = 'signed-out';
    state.content = null;
    state.baseSha = '';
    state.baseline = '';
    state.selectedId = '';
    state.dirty = false;
    state.conflict = false;
    state.uncertain = false;
    state.deployment = null;
    state.revision += 1;
    undoAction = null;
    reviewRevision = -1;
    ui['auth-message'].textContent = '로그아웃했습니다. 토큰과 초안을 이 탭에서 지웠습니다.';
    ui['auth-message'].classList.remove('is-error');
    ['notice-panel', 'conflict-panel', 'deployment-panel', 'load-error-panel'].forEach(id => { ui[id].hidden = true; });
    ui['editor-fields'].replaceChildren();
    ui['member-list'].replaceChildren();
    ui['review-content'].replaceChildren();
    ui['review-json'].textContent = '';
    ui['member-search'].value = '';
    ui['add-member-form'].reset();
    if (ui['review-dialog'].open) ui['review-dialog'].close();
    if (ui['add-member-dialog'].open) ui['add-member-dialog'].close();
    updateControls();
    ui['github-token'].focus();
  }

  function environmentAllowed() {
    const script = document.currentScript;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
    return window.top === window.self && (window.location.protocol === 'https:' || (local && window.location.protocol === 'http:')) && script && new URL(script.src, window.location.href).origin === window.location.origin;
  }
  if (!environmentAllowed()) {
    ui['environment-error'].textContent = '편집기를 직접 HTTPS 주소로 열어 주세요. 다른 페이지 안의 프레임에서는 연결할 수 없습니다.';
    ui['environment-error'].hidden = false;
    ui['auth-panel'].hidden = true;
    return;
  }

  ui['auth-form'].addEventListener('submit', authenticate);
  ui['logout-button'].addEventListener('click', logout);
  ui['retry-load-button'].addEventListener('click', () => readCurrent({ preserveDraft: true }));
  ui['reload-button'].addEventListener('click', reloadContent);
  ui['conflict-reload-button'].addEventListener('click', reloadContent);
  ui['member-search'].addEventListener('input', renderMemberList);
  ui['person-form'].addEventListener('submit', event => event.preventDefault());
  ui['toggle-person-button'].addEventListener('click', () => {
    const person = currentPerson();
    if (!canEdit() || !person || person.id === 'seojun') return;
    person.published = !person.published;
    refreshAfterStructure();
    showNotice(person.published ? '공개 상태로 바꿨습니다. GitHub에 저장하면 사이트에 표시됩니다.' : '사이트에서 숨김으로 바꿨습니다. 공개 JSON과 GitHub 기록에는 남으며, 다시 공개할 수 있습니다.');
  });
  ui['add-member-button'].addEventListener('click', () => {
    if (!canEdit() || state.content.people.length >= MAX_PEOPLE) return;
    ui['add-member-form'].reset();
    ui['new-member-error'].textContent = '';
    ui['add-member-dialog'].showModal();
    ui['new-member-id'].focus();
  });
  ui['add-member-form'].addEventListener('submit', addMember);
  ui['close-add-dialog'].addEventListener('click', () => ui['add-member-dialog'].close());
  ui['export-button'].addEventListener('click', exportDraft);
  ui['conflict-export-button'].addEventListener('click', exportDraft);
  ui['import-button'].addEventListener('click', () => { if (canEdit()) ui['draft-import'].click(); });
  ui['draft-import'].addEventListener('change', importDraft);
  ui['undo-button'].addEventListener('click', () => { if (canEdit() && undoAction) { const restore = undoAction; undoAction = null; restore(); } });
  ui['preview-button'].addEventListener('click', () => openPreview(false));
  ui['review-save-button'].addEventListener('click', () => openPreview(true));
  ui['close-review-dialog'].addEventListener('click', () => ui['review-dialog'].close());
  ui['review-confirm'].addEventListener('change', () => { ui['confirm-save-button'].disabled = !ui['review-confirm'].checked || reviewRevision !== state.revision || !canEdit(); });
  ui['confirm-save-button'].addEventListener('click', saveContent);
  ui['check-deployment-button'].addEventListener('click', () => {
    if (pollingTimer !== null) clearTimeout(pollingTimer);
    pollingTimer = null;
    checkDeployment(true);
  });
  window.addEventListener('beforeunload', event => {
    if (state.dirty || state.phase === 'saving') { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener('pagehide', () => {
    invalidateSession();
    state.phase = 'signed-out';
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      ui['auth-message'].textContent = '페이지를 다시 열어 토큰이 지워졌습니다. 편집을 계속하려면 다시 연결해 주세요.';
      updateControls();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && pollingTimer !== null) { clearTimeout(pollingTimer); pollingTimer = null; }
    else if (!document.hidden && state.deployment && state.deployment.status === 'pending' && !deploymentBusy) checkDeployment(false);
  });
  updateControls();
})();
