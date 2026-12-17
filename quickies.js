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
  const card = $('dqQuickiesCard');
  const preview = $('dqQuickiesPreview');
  const native = $('dqQuickiesNative');
  const download = $('dqQuickiesDownload');
  const formats = dialog.querySelectorAll('[data-height]');
  let shareFile, exportVersion = 0;

  // Only the posting name and the total are drawn. All coordinates use a 1080px width.
  function draw(canvas) {
    const ctx = canvas.getContext('2d');
    const style = getComputedStyle(dialog);
    const color = token => style.getPropertyValue(token).trim();
    const story = canvas.height === 1920;
    const popup = canvas === card;
    const number = count === null ? '—' : compactCount(count);
    const label = count === 1 ? 'QUICKIE SO FAR' : 'QUICKIES SO FAR';
    let name = 'anonymous';
    try { name = getNicknameForPost().trim() || name; } catch (_) { /* Storage unavailable */ }
    canvas.setAttribute('aria-label', 'DailyQuickie, ' + (count ?? 'unavailable') + ' ' + label + ', ' + name);
    ctx.fillStyle = color('--bg');
    ctx.fillRect(0, 0, 1080, canvas.height);
    ctx.fillStyle = color('--ink');
    ctx.textAlign = 'left';
    const serif = '"Times New Roman", "Liberation Serif", serif';
    const brandSize = popup ? 102 : story ? 154 : 125;
    const brand = '"Cormorant Garamond", ' + serif;
    ctx.font = '600 ' + brandSize + 'px ' + brand;
    ctx.letterSpacing = '-2px';
    const daily = ctx.measureText('Daily').width;
    const italic = 'italic ' + brandSize + 'px ' + brand;
    const upright = ctx.font;
    ctx.font = italic;
    const brandWidth = daily + ctx.measureText('Quickie').width;
    const start = -brandWidth / 2;
    ctx.save();
    ctx.translate(540, 0);
    ctx.scale(Math.min(1, (popup ? 470 : story ? 730 : 590) / brandWidth), 1);
    const baseline = popup ? 92 : story ? 483 : 232;
    ctx.font = upright;
    ctx.fillText('Daily', start, baseline);
    ctx.font = italic;
    ctx.fillText('Quickie', start + daily, baseline);
    ctx.restore();
    ctx.letterSpacing = '0px';

    // Fit the ink bounds, including italic overhangs and non-Latin names.
    function line(text, font, y, width, height, dot = 0) {
      ctx.font = font;
      const m = ctx.measureText(text);
      const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
      const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      const scale = Math.min(width / (w + dot * 1.3), height / h, 1);
      ctx.save();
      ctx.translate(540, y);
      ctx.scale(scale, scale);
      ctx.fillText(text, m.actualBoundingBoxLeft - (w + dot * 1.3) / 2,
        (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      if (dot) {
        ctx.fillStyle = color('--accent');
        ctx.beginPath();
        ctx.arc(w / 2 + dot * .15, (h - dot) / 2, dot / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Match the visual rhythm of each format without stretching the artwork.
    ctx.letterSpacing = '-16px';
    line(number, '690px ' + serif, popup ? 310 : story ? 884 : 503,
      popup ? 825 : 948, popup ? 275 : story ? 431 : 340, 81);
    ctx.fillStyle = color('--ink2');
    ctx.letterSpacing = popup ? '9px' : story ? '13px' : '11px';
    const labelSize = popup ? 50 : story ? 80 : 61;
    line(label, labelSize + 'px "DM Mono", monospace', popup ? 522 : story ? 1230 : 762, story ? 910 : 755, labelSize);
    ctx.fillStyle = color('--ink');
    ctx.letterSpacing = '0px';
    const nameFont = 'italic ' + (popup ? 86 : story ? 135 : 111) + 'px ' + brand;
    const nameY = popup ? 622 : story ? 1441 : 902;
    ctx.font = nameFont;
    if (ctx.measureText(name).width > 1270 && typeof Intl.Segmenter === 'function') {
      const letters = Array.from(new Intl.Segmenter().segment(name), item => item.segment);
      const mid = Math.ceil(letters.length / 2);
      const gap = popup ? 27 : story ? 55 : 38;
      line(letters.slice(0, mid).join(''), nameFont, nameY - gap, 930, gap * 1.65);
      line(letters.slice(mid).join(''), nameFont, nameY + gap, 930, gap * 1.65);
    } else {
      line(name, nameFont, nameY, 930, popup ? 77 : story ? 120 : 96);
    }
    ctx.fillStyle = color('--accent');
    const rule = popup ? 84 : story ? 150 : 114;
    ctx.fillRect(540 - rule / 2, popup ? 687 : story ? 1559 : 974, rule, popup ? 4 : 6);
  }

  // Canvas text needs a redraw if web fonts arrive after the first paint.
  document.fonts.addEventListener('loadingdone', () => {
    if (!dialog.open) return;
    if (activePanel === 'main') draw(card);
    if (activePanel === 'share') prepareExport(preview.height);
  });

  function clearExport() {
    exportVersion++;
    shareFile = null;
    native.hidden = download.hidden = true;
    if (download.href) URL.revokeObjectURL(download.href);
    download.removeAttribute('href');
  }
  function prepareExport(height) {
    clearExport();
    const version = exportVersion;
    status('');
    formats.forEach(btn => btn.setAttribute('aria-pressed', Number(btn.dataset.height) === height));
    preview.height = height;
    draw(preview);
    preview.toBlob(blob => {
      if (version !== exportVersion) return;
      if (!blob) { status('Could not create the PNG. Please try again.'); return; }
      download.download = height === 1920 ? 'DailyQuickie-story.png' : 'DailyQuickie-square.png';
      download.href = URL.createObjectURL(blob);
      download.hidden = false;
      if (navigator.share && navigator.canShare) {
        shareFile = new File([blob], download.download, {type:'image/png'});
        native.hidden = !navigator.canShare({files:[shareFile]});
      }
    }, 'image/png');
  }
  formats.forEach(btn => btn.addEventListener('click', () => prepareExport(Number(btn.dataset.height))));
  native.addEventListener('click', async () => {
    if (!shareFile) return;
    native.disabled = true;
    try { await navigator.share({files:[shareFile]}); }
    catch (error) {
      if (error.name !== 'AbortError' && activePanel === 'share') status('Sharing unavailable. Download the PNG instead.');
    } finally { native.disabled = false; }
  });
  function renderCount(n) {
    count = n;
    const available = n !== null && Number.isSafeInteger(n) && n >= 0;
    const noun = n === 1 ? 'Quickie' : 'Quickies';
    $('dqQuickiesCounterText').textContent = available ? compactCount(n) + ' ' + noun : 'My Quickies';
    counter.setAttribute('aria-label', available ? n.toLocaleString() + ' ' + noun + '; view My Quickies' : 'View My Quickies');
    $('dqQuickiesShare').disabled = !available;
    if (dialog.open && activePanel === 'main') draw(card);
    if (activePanel === 'share' && available) prepareExport(preview.height);
    $('dqRestoreWarning').hidden = n === 0;
  }
  function status(text) { $('dqQuickiesStatus').textContent = text || ''; }
  function showPanel(name) {
    if (activePanel === 'share') clearExport();
    activePanel = name;
    dialog.scrollTop = 0;
    $('dqQuickiesSettings').hidden = name !== 'main';
    $('dqQuickiesBack').hidden = $('dqQuickiesTitle').hidden = name === 'main';
    for (const [panel,id,title] of [
      ['main','dqQuickiesMain','My Quickies'],
      ['settings','dqQuickiesSettingsPanel','Quickies settings'],
      ['share','dqQuickiesSharePanel','Share my Quickies'],
      ['save','dqQuickiesSavePanel','Your recovery key'],
      ['restore','dqQuickiesRestorePanel','Restore Quickies']
    ]) {
      $(id).hidden = panel !== name;
      if (panel === name) $('dqQuickiesTitle').textContent = title;
    }
    status('');
    if (name === 'main' && dialog.open) draw(card);
    if (name === 'share') prepareExport(1920);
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
    draw(card);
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
  $('dqQuickiesSettings').addEventListener('click', () => showPanel('settings'));
  $('dqQuickiesShare').addEventListener('click', () => showPanel('share'));
  $('dqQuickiesBack').addEventListener('click', () => {
    showPanel(['save','restore'].includes(activePanel) ? 'settings' : 'main');
  });
  $('dqQuickiesSave').addEventListener('click', async () => {
    const btn = $('dqQuickiesSave');
    btn.disabled = true; status('Preparing your recovery key…');
    try {
      const k = getKey();
      const n = await lookup(k,true);
      if (!dialog.open || activePanel !== 'settings' || getKey() !== k) return;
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
    if (e.key === DQ_NICK_KEY && dialog.open) showPanel('main');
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
