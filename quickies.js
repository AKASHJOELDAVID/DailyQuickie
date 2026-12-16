/* DailyQuickie's private, anonymous lifetime count.
 * No account, email, name or note history is associated with the recovery key. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const storageKey = 'dq_quickies_recovery_v1';
  const dialog = $('dqQuickiesDialog');
  const counter = $('dqQuickiesCounter');
  let memoryKey = null, count = null, revision = 0, posting = 0;
  let activePanel = 'main';
  const valid = k => typeof k === 'string' && /^[0-9A-F]{32}$/.test(k);
  function normalize(k) {
    const compact = String(k || '').trim().toUpperCase().replace(/[\s-]/g,'');
    const candidate = compact.startsWith('DQ') ? compact.slice(2) : compact;
    return valid(candidate) ? candidate : null;
  }
  function formatKey(k) { return 'DQ-' + k.match(/.{4}/g).join('-'); }
  function makeKey() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),
      b => b.toString(16).padStart(2,'0')).join('').toUpperCase();
  }
  function getKey() {
    try {
      const saved = localStorage.getItem(storageKey);
      if (valid(saved)) { memoryKey = saved; return saved; }
      if (!valid(memoryKey)) memoryKey = makeKey();
      localStorage.setItem(storageKey, memoryKey);
      return memoryKey;
    } catch (_) {
      if (!valid(memoryKey)) memoryKey = makeKey();
      return memoryKey;
    }
  }
  function setKey(k) {
    memoryKey = k;
    try { localStorage.setItem(storageKey, k); } catch (_) {}
  }
  function compactCount(n) {
    const units = [[1e9,'B'],[1e6,'M'],[1e3,'K']];
    const unit = units.find(([size]) => n >= size);
    if (!unit) return String(n);
    return String(Math.floor(n / unit[0] * 10) / 10) + unit[1];
  }
  function renderCount(n) {
    count = n;
    const available = n !== null && Number.isSafeInteger(n) && n >= 0;
    const noun = n === 1 ? 'Quickie' : 'Quickies';
    $('dqQuickiesCounterText').textContent = available ? compactCount(n) + ' ' + noun : 'My Quickies';
    counter.setAttribute('aria-label', available ? n.toLocaleString() + ' ' + noun + '; view My Quickies' : 'View My Quickies');
    $('dqQuickiesExact').textContent = available ? n.toLocaleString() : '—';
    $('dqQuickiesNoun').textContent = available ? noun : 'Quickies';
    $('dqRestoreWarning').hidden = n === 0;
  }
  function status(text) { $('dqQuickiesStatus').textContent = text || ''; }
  function showPanel(name) {
    activePanel = name;
    for (const [panel,id,title] of [
      ['main','dqQuickiesMain','My Quickies'],
      ['save','dqQuickiesSavePanel','Your recovery key'],
      ['restore','dqQuickiesRestorePanel','Restore Quickies']
    ]) {
      $(id).hidden = panel !== name;
      if (panel === name) $('dqQuickiesTitle').textContent = title;
    }
    status('');
    if (name !== 'save') $('dqQuickiesKey').textContent = '';
    if (name !== 'restore') $('dqQuickiesKeyInput').value = '';
  }
  async function lookup(k, register = false) {
    const { data, error } = await db.rpc('dq_quickies_count', {p_key:k,p_register:register});
    if (error) throw new Error('count_unavailable');
    if (data === null) return null;
    const value = Number(data);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('invalid_count');
    return value;
  }
  async function refresh() {
    const r = ++revision;
    let k;
    try {
      k = getKey();
      const n = await lookup(k);
      if (r === revision && getKey() === k) renderCount(n === null ? 0 : n);
    } catch (_) {
      if (r === revision && count === null) renderCount(null);
      if (dialog.open && activePanel === 'main') status('Quickies could not load. Please try again.');
    }
  }
  async function post(note) {
    let k;
    try { k = getKey(); } catch (_) {
      // If secure randomness is unavailable, the original posting flow still works.
      return db.from('notes').insert([note]).select().single();
    }
    posting++;
    try {
      const { data, error } = await db.rpc('dq_quickies_post', {
        p_key: k, p_nickname: note.nickname, p_body: note.body, p_city: note.city,
        p_country: note.country, p_on_prompt: note.on_prompt, p_device_id: note.device_id
      });
      if (error) {
        // A missing RPC means it never executed; safe fallback for cached/mismatched versions.
        // Never retry a timeout or ambiguous server error as a direct insert.
        if (error.code === 'PGRST202') {
          status('Quickies are temporarily unavailable.');
          return db.from('notes').insert([note]).select().single();
        }
        return {data:null,error};
      }
      const n = Number(data.quickies);
      if (getKey() === k) {
        ++revision;
        if (Number.isSafeInteger(n) && n >= 0) renderCount(n);
      }
      return {data:data.note,error:null};
    } finally { posting--; }
  }
  function open() {
    showPanel('main');
    if (!dialog.open) dialog.showModal();
    refresh();
  }
  function close() {
    if (dialog.open) dialog.close();
    showPanel('main');
  }
  counter.addEventListener('click', open);
  $('dqQuickiesClose').addEventListener('click', close);
  dialog.addEventListener('click', e => { if (e.target === dialog) {
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) close();
  }});
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  });
  dialog.addEventListener('close', () => { showPanel('main'); counter.focus({preventScroll:true}); });
  dialog.querySelectorAll('[data-dq-back]').forEach(el => el.addEventListener('click', () => { showPanel('main'); refresh(); }));
  $('dqQuickiesSave').addEventListener('click', async () => {
    const btn = $('dqQuickiesSave');
    btn.disabled = true; status('Preparing your recovery key…');
    try {
      const k = getKey();
      const n = await lookup(k,true);
      if (!dialog.open || activePanel !== 'main' || getKey() !== k) return;
      if (n === null) throw new Error('count_unavailable');
      ++revision; renderCount(n); showPanel('save');
      $('dqQuickiesKey').textContent = formatKey(k);
    } catch (_) { status('Could not save your recovery key. Please try again.'); }
    finally { btn.disabled = false; }
  });
  $('dqQuickiesCopy').addEventListener('click', async () => {
    const value = $('dqQuickiesKey').textContent;
    if (!value) return;
    try { await navigator.clipboard.writeText(value); status('Recovery key copied. Keep it somewhere safe.'); }
    catch (_) { status('Select the key above and copy it manually.'); }
  });
  $('dqQuickiesRestore').addEventListener('click', () => {
    showPanel('restore'); $('dqQuickiesKeyInput').focus();
  });
  $('dqQuickiesRestoreForm').addEventListener('submit', async e => {
    e.preventDefault();
    const k = normalize($('dqQuickiesKeyInput').value);
    if (!k) { status('Enter a valid recovery key.'); return; }
    if (posting) { status('Wait for your note to finish posting, then try again.'); return; }
    const btn = $('dqQuickiesRestoreSubmit');
    btn.disabled = true; status('Restoring…');
    try {
      const n = await lookup(k);
      if (!dialog.open || activePanel !== 'restore') return;
      if (n === null) { status('Recovery key not found. Check the key and try again.'); return; }
      if (posting) { status('Wait for your note to finish posting, then try again.'); return; }
      ++revision; setKey(k); renderCount(n); showPanel('main');
      status('Your Quickies have been restored.');
    } catch (_) { status('Could not restore your Quickies. Please try again.'); }
    finally { btn.disabled = false; }
  });
  window.addEventListener('storage', e => {
    if (e.key !== storageKey && e.key !== null) return;
    memoryKey = valid(e.newValue) ? e.newValue : null;
    renderCount(null);
    if (dialog.open) showPanel('main');
    refresh();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.DailyQuickies = { post };
  const locationTag = $('locationTag');
  function fitCounter() {
    const space = counter.parentElement.getBoundingClientRect().right - locationTag.getBoundingClientRect().right;
    counter.classList.toggle('dq-tight', space < counter.offsetWidth + 8);
  }
  const observer = new ResizeObserver(fitCounter);
  [counter, counter.parentElement, locationTag].forEach(el => observer.observe(el));
  counter.hidden = false;
  renderCount(null);
  refresh();
})();
