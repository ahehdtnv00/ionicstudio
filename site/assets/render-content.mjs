#!/usr/bin/env node
/**
 * Build public staff pages from studio-content.json. No network or dependencies.
 * Run: node site/assets/render-content.mjs --site site
 * The content file is never rewritten; only validated public output is generated.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://ionicstudio.kr';
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BAD_TEXT = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const TEAM_START = '<!-- studio:team:start -->';
const TEAM_END = '<!-- studio:team:end -->';
const CONTENT_PATH = 'assets/studio-content.json';
const TEMPLATE_PATH = 'assets/profile-template.json';
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_CONTENT_BYTES = 256 * 1024;

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

function object(value, label, keys) {
  assert(value !== null && typeof value === 'object' && !Array.isArray(value), `${label}: object required`);
  for (const key of Object.keys(value)) assert(keys.includes(key), `${label}: unknown field ${key}`);
  return value;
}

function text(value, label, max, required = false) {
  if (value === undefined) value = '';
  assert(typeof value === 'string', `${label}: text required`);
  assert(value.length <= max, `${label}: maximum ${max} characters`);
  assert(!BAD_TEXT.test(value), `${label}: HTML and control characters are not allowed`);
  const result = value.trim();
  assert(!required || result.length > 0, `${label}: cannot be empty`);
  return result;
}

function boolean(value, label, fallback) {
  if (value === undefined) return fallback;
  assert(typeof value === 'boolean', `${label}: boolean required`);
  return value;
}

function list(value, label, max, parse) {
  if (value === undefined) return [];
  assert(Array.isArray(value) && value.length <= max, `${label}: maximum ${max} items`);
  return value.map((item, index) => parse(item, `${label}[${index}]`));
}

function slug(value, label) {
  assert(typeof value === 'string' && value.length <= 64 && ID.test(value), `${label}: invalid immutable profile ID`);
  return value;
}

function safeUrl(value, label, allowAsset = false, required = false) {
  const result = text(value, label, 2048, required);
  if (!result) return '';
  assert(result === value && !/[\s\\]/u.test(result), `${label}: invalid URL characters`);
  if (allowAsset && result.startsWith('/assets/')) {
    const segments = result.slice('/assets/'.length).split('/');
    assert(segments.length > 0 && segments.every(part => /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part) && part !== '.' && part !== '..'), `${label}: unsafe asset path`);
    assert(/\.(?:pdf|png|jpe?g|webp|gif|avif)$/i.test(result), `${label}: only public PDF or image assets are supported`);
    return result;
  }
  assert(/^https:\/\//i.test(result), `${label}: HTTPS URL required`);
  let parsed;
  try { parsed = new URL(result); } catch { throw new Error(`${label}: invalid HTTPS URL`); }
  assert(parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password, `${label}: HTTPS URL without credentials required`);
  return result;
}

function links(value, label, allowAsset = false) {
  return list(value, label, 10, (item, where) => {
    object(item, where, ['label', 'url']);
    return { label: text(item.label, `${where}.label`, 120, true), url: safeUrl(item.url, `${where}.url`, allowAsset, true) };
  });
}

/** Validate and normalize the shared schema, without changing the source file. */
export function validateContent(raw) {
  object(raw, 'content', ['schemaVersion', 'updatedAt', 'people']);
  assert(Buffer.byteLength(JSON.stringify(raw), 'utf8') <= MAX_CONTENT_BYTES, 'content: maximum 256 KiB');
  assert(raw.schemaVersion === 1, 'content.schemaVersion: expected 1');
  assert(typeof raw.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(raw.updatedAt) && Number.isFinite(Date.parse(raw.updatedAt)), 'content.updatedAt: ISO date-time required');
  assert(new Date(`${raw.updatedAt.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === raw.updatedAt.slice(0, 10), 'content.updatedAt: invalid calendar date');
  assert(Array.isArray(raw.people) && raw.people.length >= 1 && raw.people.length <= 30, 'content.people: between 1 and 30 people required');
  const ids = new Set();
  const people = raw.people.map((item, index) => {
    const where = `people[${index}]`;
    object(item, where, ['id', 'name', 'englishName', 'aliases', 'role', 'tagline', 'bio', 'published', 'researchCount', 'showResearch', 'researchFocus', 'links', 'careers', 'awards', 'qualifications']);
    const id = slug(item.id, `${where}.id`);
    assert(!ids.has(id), `${where}.id: duplicate profile ID`);
    ids.add(id);
    const count = item.researchCount === undefined ? 0 : item.researchCount;
    assert(Number.isInteger(count) && count >= 0 && count <= 10000, `${where}.researchCount: integer from 0 to 10000 required`);
    return {
      id,
      name: text(item.name, `${where}.name`, 120, true),
      englishName: text(item.englishName, `${where}.englishName`, 120),
      aliases: list(item.aliases, `${where}.aliases`, 10, (v, p) => text(v, p, 120, true)),
      role: text(item.role, `${where}.role`, 120, true),
      tagline: text(item.tagline, `${where}.tagline`, 300),
      bio: text(item.bio, `${where}.bio`, 5000, true),
      published: boolean(item.published, `${where}.published`, true),
      researchCount: count,
      showResearch: boolean(item.showResearch, `${where}.showResearch`, false),
      researchFocus: list(item.researchFocus, `${where}.researchFocus`, 20, (v, p) => text(v, p, 120, true)),
      links: links(item.links, `${where}.links`),
      careers: list(item.careers, `${where}.careers`, 50, (v, p) => {
        object(v, p, ['period', 'title', 'organization', 'description', 'url']);
        return { period: text(v.period, `${p}.period`, 100), title: text(v.title, `${p}.title`, 200, true), organization: text(v.organization, `${p}.organization`, 200), description: text(v.description, `${p}.description`, 2000), url: safeUrl(v.url, `${p}.url`) };
      }),
      awards: list(item.awards, `${where}.awards`, 50, (v, p) => {
        object(v, p, ['year', 'title', 'detail', 'result', 'url']);
        return { year: text(v.year, `${p}.year`, 100), title: text(v.title, `${p}.title`, 200, true), detail: text(v.detail, `${p}.detail`, 2000), result: text(v.result, `${p}.result`, 100), url: safeUrl(v.url, `${p}.url`) };
      }),
      qualifications: list(item.qualifications, `${where}.qualifications`, 50, (v, p) => {
        object(v, p, ['name', 'date', 'detail', 'score', 'links']);
        return { name: text(v.name, `${p}.name`, 200, true), date: text(v.date, `${p}.date`, 100), detail: text(v.detail, `${p}.detail`, 2000), score: text(v.score, `${p}.score`, 100), links: links(v.links, `${p}.links`, true) };
      }),
    };
  });
  assert(people.some(person => person.id === 'seojun' && person.published), 'The seojun profile must remain present and published');
  return { schemaVersion: 1, updatedAt: raw.updatedAt, people };
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function lines(value) { return escapeHtml(value).replace(/\r\n?|\n/g, '<br>'); }
function scriptJson(value) { return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`); }
function profileUrl(id) { return `${ORIGIN}/people/${id}/`; }
function externalLink(url, label, className = 'text-link') {
  return `<a class="${className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
}

function teamMarkup(people) {
  return `<div class="people-rows">${people.map(person => `<article class="person-row"><div class="person-role"><span class="tiny-rule"></span><p>${escapeHtml(person.role)}</p></div><div class="person-name"><h3><a href="/people/${person.id}/">${escapeHtml(person.name)}</a></h3>${person.englishName || person.aliases.length ? `<p>${escapeHtml(person.englishName)}${person.aliases.length ? `<span>${person.englishName ? ' · ' : ''}${escapeHtml(person.aliases.join(' · '))}</span>` : ''}</p>` : ''}</div><div class="person-intro">${person.tagline ? `<p>${lines(person.tagline)}</p>` : ''}<a class="text-link" href="/people/${person.id}/">프로필 보기</a></div></article>`).join('')}</div>`;
}

function profileBody(person, researchSection) {
  const facts = `<div><dt>소속</dt><dd>Ionic Studio</dd></div><div><dt>역할</dt><dd>${escapeHtml(person.role)}</dd></div>${person.showResearch ? `<div><dt>연구</dt><dd>공개 프리프린트 ${person.researchCount}편</dd></div>` : ''}`;
  const actions = `${person.showResearch ? '<a class="button primary" href="/research/">연구 보기</a>' : ''}<a class="button" href="/work/">프로젝트 보기</a>${person.links.map(link => externalLink(link.url, link.label, 'button')).join('')}`;
  let body = `<section class="profile-hero wrap"><div class="profile-title"><p class="eyebrow">IONIC STUDIO / ${escapeHtml(person.role)}</p><h1>${escapeHtml(person.name)}</h1>${person.englishName || person.aliases.length ? `<p class="profile-english">${escapeHtml(person.englishName)}${person.aliases.length ? `<span>${person.englishName ? ' · ' : ''}${escapeHtml(person.aliases.join(' · '))}</span>` : ''}</p>` : ''}</div><div class="profile-bio"><p>${lines(person.bio)}</p><dl class="profile-facts">${facts}</dl><div class="hero-actions profile-actions">${actions}</div></div></section>`;
  if (person.careers.length) {
    body += `<section class="section wrap profile-records profile-careers"><div><h2>경력</h2></div><div>${person.careers.map(career => `<article class="record career-record"><span class="record-year mono">${escapeHtml(career.period)}</span><div><h3>${escapeHtml(career.title)}</h3>${career.organization ? `<p class="career-organization">${escapeHtml(career.organization)}</p>` : ''}${career.description ? `<p>${lines(career.description)}</p>` : ''}${career.url ? externalLink(career.url, '관련 링크') : ''}</div></article>`).join('')}</div></section>`;
  }
  if (person.awards.length || person.qualifications.length) {
    body += `<section class="section wrap profile-records"><div><h2>${person.awards.length && person.qualifications.length ? '수상과 자격' : person.awards.length ? '수상' : '보유 자격'}</h2></div><div>`;
    if (person.awards.length) {
      body += `<h3 class="record-group">수상</h3>${person.awards.map(award => `<div class="record"><span class="record-year mono">${escapeHtml(award.year)}</span><div><h4>${escapeHtml(award.title)}</h4>${award.detail ? `<p>${lines(award.detail)}</p>` : ''}${award.url ? externalLink(award.url, '공식 기록') : ''}</div>${award.result ? `<strong class="record-award">${escapeHtml(award.result)}</strong>` : ''}</div>`).join('')}`;
    }
    if (person.qualifications.length) {
      body += `<h3 class="record-group${person.awards.length ? ' credential-heading' : ''}" id="credentials">보유 자격</h3>${person.qualifications.map(qualification => `<div class="record qualification"><span class="record-year mono">자격</span><div><h4>${escapeHtml(qualification.name)}</h4>${qualification.detail || qualification.date ? `<p>${lines([qualification.detail, qualification.date].filter(Boolean).join(' '))}</p>` : ''}${qualification.links.length ? `<div class="credential-links">${qualification.links.map(link => externalLink(link.url, link.label)).join('')}</div>` : ''}</div>${qualification.score ? `<div class="credential-score content-score"><strong>${escapeHtml(qualification.score)}</strong></div>` : ''}</div>`).join('')}`;
      if (person.qualifications.some(item => item.links.some(link => link.url.startsWith('/assets/credentials/')))) body += '<p class="small-note credential-note">자격증은 개인정보를 가린 공개용 사본입니다.</p>';
    }
    body += '</div></section>';
  }
  if (person.researchFocus.length) body += `<section class="section wrap team-note research-focus"><div><h2>연구 분야</h2><div class="subject-lines">${person.researchFocus.map(focus => `<span>${lines(focus)}</span>`).join('')}</div></div></section>`;
  if (person.showResearch) body += researchSection;
  return body;
}

const STUDIO_SEARCH_DESCRIPTION = "아이오닉스튜디오(Ionic Studio)는 강서준이 설립한 독립 스튜디오입니다. 게임 개발, 인터랙티브 웹 프로젝트, 수학 연구와 팀 프로필을 소개합니다.";

function profileSearchTitle(person) {
  if (person.id !== 'seojun') return `${person.name} | Ionic Studio · 아이오닉스튜디오 ${person.role}`;
  const name = person.englishName ? `${person.name} (${person.englishName})` : person.name;
  return `${name} | Ionic Studio ${person.role.replace(/\s*·\s*/g, '·')}`;
}

function profileSearchDescription(person) {
  if (person.id !== 'seojun') return person.bio;
  const aliases = [...new Set([person.englishName, ...person.aliases].filter(Boolean))];
  const name = person.name + (aliases.length ? `(${aliases.join(', ')})` : '');
  const topics = ['게임·웹 개발', ...(person.showResearch ? ['수학 연구'] : []), ...(person.awards.length ? ['수상'] : []), ...(person.qualifications.length ? ['자격'] : [])];
  return `${name}의 공식 프로필. 아이오닉스튜디오(Ionic Studio) ${person.role}로서 ${topics.join(', ')} 실적을 소개합니다.`;
}

function personSchema(person) {
  return { '@type': 'Person', '@id': `${profileUrl(person.id)}#person`, name: person.name, alternateName: [...new Set([person.englishName, ...person.aliases].filter(Boolean))], url: profileUrl(person.id), jobTitle: person.role, affiliation: { '@id': `${ORIGIN}/#organization` }, worksFor: { '@id': `${ORIGIN}/#organization` }, description: person.bio, mainEntityOfPage: { '@id': `${profileUrl(person.id)}#profile` }, ...(person.links.length ? { sameAs: person.links.map(link => link.url) } : {}) };
}

function refreshSchema(html, people, profileId = '') {
  let graphs = 0;
  const result = html.replace(/<script\b([^>]*\btype=["']application\/ld\+json["'][^>]*)>([\s\S]*?)<\/script>/gi, (whole, attrs, json) => {
    let data;
    try { data = JSON.parse(json); } catch { throw new Error('Invalid JSON-LD in an existing public page'); }
    if (!Array.isArray(data['@graph'])) return whole;
    graphs++;
    const graph = data['@graph'].filter(node => node['@type'] !== 'Person' && !(profileId && node['@type'] === 'ProfilePage')).map(node => {
      if (node['@type'] === 'Organization' && node['@id'] === `${ORIGIN}/#organization`) return { ...node, description: STUDIO_SEARCH_DESCRIPTION, founder: { '@id': `${ORIGIN}/people/seojun/#person` }, member: people.map(person => ({ '@id': `${profileUrl(person.id)}#person` })) };
      if (node['@type'] === 'WebSite' && node['@id'] === `${ORIGIN}/#website`) return { ...node, description: STUDIO_SEARCH_DESCRIPTION };
      return node;
    });
    graph.push(...people.map(personSchema));
    if (profileId) {
      const person = people.find(p => p.id === profileId);
      graph.push({ '@type': 'ProfilePage', '@id': `${profileUrl(profileId)}#profile`, url: profileUrl(profileId), mainEntity: { '@id': `${profileUrl(profileId)}#person` }, inLanguage: 'ko-KR', name: profileSearchTitle(person), description: profileSearchDescription(person), isPartOf: { '@id': `${ORIGIN}/#website` } });
    }
    return `<script${attrs}>${scriptJson({ ...data, '@graph': graph })}</script>`;
  });
  assert(graphs > 0 || !/rel=["']canonical["']/.test(html), 'A canonical public page is missing its schema graph');
  return result;
}

function attribute(tag, name) {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'))?.[2];
}

function canonical(html) {
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) if (attribute(tag, 'rel') === 'canonical') return attribute(tag, 'href');
  return '';
}

// Keep publication bylines readable if a member is hidden, and restore links on republish.
function refreshPersonLinks(html, managedIds, publishedIds) {
  return html.replace(/<a\b[^>]*>/gi, tag => {
    const marker = attribute(tag, 'data-studio-person-link');
    const hrefId = attribute(tag, 'href')?.match(/^\/people\/([a-z0-9-]+)\/$/)?.[1];
    const id = marker || hrefId;
    if (!id || !managedIds.has(id)) return tag;
    const clean = tag.slice(0, -1).replace(/\s+(?:href|data-studio-person-link)\s*=\s*(["']).*?\1/gi, '');
    return `${clean} data-studio-person-link="${id}"${publishedIds.has(id) ? ` href="/people/${id}/"` : ''}>`;
  });
}

function safePath(root, relative) {
  assert(typeof relative === 'string' && relative && !relative.includes('\\'), 'Invalid local path');
  const parts = relative.split('/');
  assert(parts.every(part => part && part !== '.' && part !== '..'), 'Unsafe local path');
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    try { assert(!fs.lstatSync(current).isSymbolicLink(), `Symbolic links are not supported: ${relative}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  assert(current.startsWith(`${root}${path.sep}`), 'Output path escaped the site directory');
  return current;
}

function readJson(root, relative, maximumBytes = MAX_JSON_BYTES) {
  const filename = safePath(root, relative);
  const info = fs.statSync(filename);
  assert(info.isFile() && info.size <= maximumBytes, `${relative}: JSON exceeds the ${maximumBytes / 1024} KiB limit`);
  return JSON.parse(fs.readFileSync(filename, 'utf8'));
}

function collectHtml(root, relative = '') {
  const directory = relative ? safePath(root, relative) : root;
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || /^(?:assets|admin|qa|__qa.*)$/i.test(entry.name)) continue;
    const name = relative ? `${relative}/${entry.name}` : entry.name;
    assert(!entry.isSymbolicLink(), `Unexpected symbolic link: ${name}`);
    if (entry.isDirectory()) files.push(...collectHtml(root, name));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(name);
  }
  return files;
}

function atomicWrite(root, relative, content) {
  const filename = safePath(root, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, content, { encoding: 'utf8', flag: 'wx', mode: 0o644 });
    fs.renameSync(temporary, filename);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

/** Generate in memory first; invalid data or a conflicting path writes nothing. */
export function renderSite(siteDirectory, { validateOnly = false } = {}) {
  const root = path.resolve(siteDirectory);
  assert(fs.existsSync(root) && !fs.lstatSync(root).isSymbolicLink() && fs.statSync(root).isDirectory(), 'Site directory must exist and cannot be a symbolic link');
  assert(fs.realpathSync(root) === root, 'Site directory cannot contain symbolic-link ancestors');
  const content = validateContent(readJson(root, CONTENT_PATH, MAX_CONTENT_BYTES));
  if (validateOnly) return { people: content.people.length, published: content.people.filter(p => p.published).length };
  const template = readJson(root, TEMPLATE_PATH);
  object(template, 'profile template', ['schemaVersion', 'origin', 'html', 'researchSection', 'managedIds']);
  assert(template.schemaVersion === 1 && template.origin === ORIGIN, 'Unexpected profile template origin or version');
  assert(typeof template.html === 'string' && typeof template.researchSection === 'string', 'Profile template HTML is required');
  assert(Array.isArray(template.managedIds) && template.managedIds.length <= 2000, 'Invalid managed profile list');
  const previousIds = new Set(template.managedIds.map(id => slug(id, 'managed profile ID')));
  assert(previousIds.has('seojun'), 'Managed profile list must include seojun');
  const people = content.people.filter(person => person.published);
  const publishedIds = new Set(people.map(person => person.id));
  const managedIds = new Set([...previousIds, ...content.people.map(person => person.id)]);
  const staleIds = [...previousIds].filter(id => !publishedIds.has(id));
  const plan = new Map();
  const removals = [];
  for (const person of content.people) {
    const filename = safePath(root, `people/${person.id}/index.html`);
    assert(!fs.existsSync(filename) || previousIds.has(person.id) || fs.readFileSync(filename, 'utf8').includes(`<meta name="ionicstudio-managed-profile" content="${person.id}">`), `Refusing to claim an unmanaged profile: ${person.id}`);
  }
  for (const person of content.people) for (const qualification of person.qualifications) for (const link of qualification.links) {
    if (link.url.startsWith('/assets/')) assert(fs.statSync(safePath(root, link.url.slice(1))).isFile(), 'Referenced public credential asset is missing');
  }
  for (const id of staleIds) {
    const relative = `people/${id}/index.html`;
    const filename = safePath(root, relative);
    if (!fs.existsSync(filename)) continue;
    const html = fs.readFileSync(filename, 'utf8');
    assert(html.includes(`<meta name="ionicstudio-managed-profile" content="${id}">`), `Refusing to delete an unmanaged profile: ${id}`);
    removals.push(relative);
  }
  const stalePaths = new Set(staleIds.map(id => `people/${id}/index.html`));
  for (const relative of collectHtml(root)) {
    if (stalePaths.has(relative) || /^people\/[^/]+\/index\.html$/.test(relative) && publishedIds.has(relative.split('/')[1])) continue;
    let html = fs.readFileSync(safePath(root, relative), 'utf8');
    if (relative === 'index.html' || relative === 'people/index.html') {
      assert(html.split(TEAM_START).length === 2 && html.split(TEAM_END).length === 2, `Exactly one team marker pair is required: ${relative}`);
      const start = html.indexOf(TEAM_START) + TEAM_START.length;
      const end = html.indexOf(TEAM_END);
      assert(start <= end, `Invalid team marker order: ${relative}`);
      html = html.slice(0, start) + teamMarkup(people) + html.slice(end);
    }
    plan.set(relative, refreshPersonLinks(refreshSchema(html, people), managedIds, publishedIds));
  }
  assert(plan.has('index.html') && plan.has('people/index.html'), 'Home and team pages are required');
  for (const person of people) {
    const relative = `people/${person.id}/index.html`;
    let html = template.html;
    const tokens = { '__IONIC_PROFILE_ID__': person.id, '__IONIC_PROFILE_TITLE__': escapeHtml(profileSearchTitle(person)), '__IONIC_PROFILE_DESCRIPTION__': escapeHtml(profileSearchDescription(person)), '__IONIC_PROFILE_BODY__': profileBody(person, template.researchSection) };
    for (const token of Object.keys(tokens)) assert(html.includes(token), `Missing profile template token: ${token}`);
    // One pass prevents user text that resembles a template token being expanded.
    html = html.replace(/__IONIC_PROFILE_(?:ID|TITLE|DESCRIPTION|BODY)__/g, token => tokens[token]);
    html = html.replace('</head>', `<meta name="ionicstudio-managed-profile" content="${person.id}"></head>`);
    plan.set(relative, refreshPersonLinks(refreshSchema(html, people, person.id), managedIds, publishedIds));
  }
  const urls = new Set();
  for (const [relative, html] of plan) {
    const url = canonical(html);
    if (!url) continue;
    const parsed = new URL(url);
    assert(parsed.origin === ORIGIN && !parsed.search && !parsed.hash && parsed.pathname.endsWith('/'), `Invalid canonical URL in ${relative}`);
    urls.add(url);
  }
  plan.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...urls].sort().map(url => `<url><loc>${escapeHtml(url)}</loc></url>`).join('')}</urlset>\n`);
  plan.set(TEMPLATE_PATH, `${JSON.stringify({ ...template, managedIds: [...managedIds].sort() }, null, 2)}\n`);
  for (const relative of plan.keys()) safePath(root, relative);
  for (const [relative, output] of plan) {
    const filename = safePath(root, relative);
    if (!fs.existsSync(filename) || fs.readFileSync(filename, 'utf8') !== output) atomicWrite(root, relative, output);
  }
  for (const relative of removals) {
    const filename = safePath(root, relative);
    fs.unlinkSync(filename);
    try { fs.rmdirSync(path.dirname(filename)); } catch (error) { if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') throw error; }
  }
  return { people: content.people.length, published: people.length, pages: urls.size, removedProfiles: removals.length };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    const siteIndex = args.indexOf('--site');
    assert(siteIndex >= 0 && args[siteIndex + 1] && !args[siteIndex + 1].startsWith('--'), 'Usage: node render-content.mjs --site <directory> [--validate]');
    assert(args.length === (args.includes('--validate') ? 3 : 2), 'Unknown renderer arguments');
    const result = renderSite(args[siteIndex + 1], { validateOnly: args.includes('--validate') });
    console.log(JSON.stringify({ status: 'ok', ...result }));
  } catch (error) {
    console.error(`Content rendering failed: ${error.message}`);
    process.exitCode = 1;
  }
}
