document.documentElement.classList.add('js');

const toast = (message) => {
  const el = document.querySelector('.toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('visible'), 2600);
};

const menu = document.querySelector('.menu-toggle');
const menuNav = document.querySelector('#site-nav');
if (menu && menuNav) {
  const closeMenu = () => { menuNav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); menu.textContent = '메뉴'; };
  menu.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    menuNav.classList.toggle('open', open);
    menu.textContent = open ? '닫기' : '메뉴';
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); } });
  document.addEventListener('click', event => { if (!event.target.closest('.site-header')) closeMenu(); });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('복사했습니다.');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;left:-10000px;top:0';
    document.body.append(area);
    const previous = document.activeElement;
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    previous?.focus();
    toast(ok ? '복사했습니다.' : '복사할 수 없습니다. 직접 선택해 주세요.');
  }
}

const archive = document.querySelector('.paper-list');
if (archive) {
  const allRows = [...archive.querySelectorAll('.paper-row')];
  const search = document.querySelector('#paper-search');
  const sort = document.querySelector('#paper-sort');
  const filters = [...document.querySelectorAll('[data-filter]')];
  const count = document.querySelector('#result-count');
  const empty = document.querySelector('.empty-state');
  let category = 'all';
  const params = new URLSearchParams(location.search);
  if (filters.some(x => x.dataset.filter === params.get('field'))) category = params.get('field');
  search.value = params.get('q') || '';
  if (['newest', 'oldest', 'title'].includes(params.get('sort'))) sort.value = params.get('sort');
  const update = (sync = true) => {
    const query = search.value.trim().toLocaleLowerCase();
    filters.forEach(btn => { const active = btn.dataset.filter === category; btn.classList.toggle('active', active); btn.setAttribute('aria-pressed', String(active)); });
    const ordered = [...allRows].sort((a, b) => {
      if (sort.value === 'title') return a.querySelector('.paper-heading>span').textContent.localeCompare(b.querySelector('.paper-heading>span').textContent, 'en');
      const delta = a.dataset.date.localeCompare(b.dataset.date) || Number(a.dataset.id) - Number(b.dataset.id);
      return sort.value === 'oldest' ? delta : -delta;
    });
    let visible = 0;
    ordered.forEach(row => {
      const hit = (category === 'all' || row.dataset.category === category) && (!query || row.dataset.search.includes(query));
      row.hidden = !hit;
      if (hit) visible++;
      archive.append(row);
    });
    count.textContent = String(visible);
    empty.hidden = visible !== 0;
    if (sync) {
      const url = new URL(location.href);
      ['field', 'q', 'sort'].forEach(key => url.searchParams.delete(key));
      if (category !== 'all') url.searchParams.set('field', category);
      if (search.value.trim()) url.searchParams.set('q', search.value.trim());
      if (sort.value !== 'newest') url.searchParams.set('sort', sort.value);
      history.replaceState(null, '', url);
    }
  };
  filters.forEach(btn => btn.addEventListener('click', () => { category = btn.dataset.filter; update(); }));
  search.addEventListener('input', () => update());
  sort.addEventListener('change', () => update());
  document.querySelector('#reset-filters').addEventListener('click', () => { category = 'all'; search.value = ''; sort.value = 'newest'; update(); search.focus(); });
  const openHash = () => {
    if (!/^#paper-\d+$/.test(location.hash)) return;
    const row = document.getElementById(location.hash.slice(1));
    if (!row) return;
    if (row.hidden) { search.value = ''; category = 'all'; update(); }
    row.open = true;
    requestAnimationFrame(() => row.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }));
  };
  update(false);
  openHash();
  addEventListener('hashchange', openHash);
  let paperData;
  document.querySelectorAll('[data-copy-bib]').forEach(btn => btn.addEventListener('click', async () => {
    try {
      if (!paperData) { const response = await fetch('/ionicstudio/assets/research.json'); if (!response.ok) throw new Error('Data unavailable'); paperData = await response.json(); }
      const p = paperData.find(p => String(p.id) === btn.dataset.copyBib);
      const bib = '@misc{minKang2026_' + p.id + ',\n  title = {' + p.title + '},\n  author = {Min, Saha and Kang, Seojun},\n  year = {2026},\n  howpublished = {alphaXiv preprint},\n  url = {' + p.url + '}\n}';
      await copyText(bib);
    } catch { toast('서지 정보를 불러올 수 없습니다. 원문에서 확인해 주세요.'); }
  }));
  document.querySelectorAll('[data-copy-link]').forEach(btn => btn.addEventListener('click', () => copyText(location.origin + '/ionicstudio/research/#' + btn.dataset.copyLink)));
}

const dialog = document.querySelector('.image-dialog');
if (dialog) {
  document.querySelector('[data-lightbox]')?.addEventListener('click', () => dialog.showModal());
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close(); } });
}

// Decorative logo motion stays local and respects reduced motion.
const brandScene = document.querySelector('.brand-scene');
if (brandScene) {
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const motionButton = brandScene.querySelector('.scene-motion');
  let paused = false;
  let tiltFrame = 0;
  const resetTilt = () => { brandScene.style.setProperty('--tilt-x', '0deg'); brandScene.style.setProperty('--tilt-y', '0deg'); };
  motionButton?.addEventListener('click', () => {
    paused = !paused;
    brandScene.classList.toggle('motion-paused', paused);
    motionButton.setAttribute('aria-pressed', String(paused));
    motionButton.setAttribute('aria-label', paused ? '로고 움직임 재생' : '로고 움직임 멈추기');
    resetTilt();
  });
  brandScene.addEventListener('pointermove', event => {
    if (paused || motionPreference.matches || event.pointerType === 'touch') return;
    cancelAnimationFrame(tiltFrame);
    tiltFrame = requestAnimationFrame(() => {
      const bounds = brandScene.getBoundingClientRect();
      brandScene.style.setProperty('--tilt-x', (((event.clientX - bounds.left) / bounds.width - .5) * 10).toFixed(2) + 'deg');
      brandScene.style.setProperty('--tilt-y', (((event.clientY - bounds.top) / bounds.height - .5) * -7).toFixed(2) + 'deg');
    });
  });
  brandScene.addEventListener('pointerleave', resetTilt);
  const observer = new IntersectionObserver(entries => {
    brandScene.classList.toggle('scene-offscreen', !entries[0].isIntersecting);
  }, {threshold:.05});
  observer.observe(brandScene);
  document.addEventListener('visibilitychange', () => brandScene.classList.toggle('scene-offscreen', document.hidden));
}
