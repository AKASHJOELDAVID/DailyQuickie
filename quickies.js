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

  const periods = ['today', 'week', 'month', 'year'];
  const titles = {today:'Today', week:'This week', month:'This month', year:'This year', total:'All time', all:'All my Quickies stats'};
  let stats = null;
  const choices = $('dqQuickiesChoices');
  for (const [key,title] of Object.entries(titles)) {
    const row = document.createElement('label');
    row.innerHTML = '<input type="radio" name="dqPeriod" value="' + key + '"><span>' + title + '</span><span></span>';
    choices.append(row);
  }
  function updateChoices() {
    for (const row of choices.children) {
      const input = row.firstChild;
      const key = input.value;
      input.disabled = !stats && key !== 'total';
      row.lastChild.textContent = key === 'all' ? '' : key === 'total' ? compactCount(count)
        : stats ? compactCount(stats[key]) + (stats.partial.includes(key) ? '*' : '') : '—';
    }
    $('dqPartial').hidden = !stats?.partial.length;
    if (!choices.querySelector(':checked:enabled')) choices.querySelector(stats ? 'input' : '[value="total"]').checked = true;
  }
  choices.addEventListener('change', () => prepareExport(preview.height));

  // Draw only the selected totals and display name. No identifiers or note metadata.
  function draw(canvas) {
    const ctx = canvas.getContext('2d');
    const style = getComputedStyle(dialog);
    const theme = token => style.getPropertyValue(token).trim();
    const popup = canvas === card;
    if (popup) canvas.height = stats?.partial.length ? 1700 : 1630;
    const story = canvas.height === 1920;
    const choice = popup ? 'all' : choices.querySelector(':checked').value;
    const grid = choice === 'all';
    const lifetime = grid || choice === 'total';
    const value = lifetime ? count : stats[choice];
    const label = (value === 1 ? 'QUICKIE ' : 'QUICKIES ') + (lifetime ? 'SO FAR' : titles[choice].toUpperCase());
    const partial = stats?.partial || [];
    const warn = grid ? partial.length > 0 : partial.includes(choice);
    let name = 'anonymous';
    try { name = getNicknameForPost().trim() || name; } catch (_) { /* Storage unavailable */ }
    const detail = grid ? periods.map(k => titles[k] + ' ' + (stats?.[k] ?? 'unavailable') + (partial.includes(k) ? ' (partial)' : '')).join(', ') : '';
    canvas.setAttribute('aria-label', ['DailyQuickie', (value ?? 'unavailable') + ' ' + label, detail, name,
      warn ? '* Partial period since tracking began' : ''].filter(Boolean).join(', '));
    const serif = theme('--serif'), mono = theme('--mono');
    // The site's serif has old-style figures (1 looks like I). Keep lining numerals.
    const digits = '"Times New Roman", "Liberation Serif", serif';
    ctx.fillStyle = theme('--bg');
    ctx.fillRect(0, 0, 1080, canvas.height);
    ctx.save();
    if (grid && !popup) {
      if (story) { ctx.translate(32, 170); ctx.scale(.94, .94); }
      else { ctx.translate(216, 34); ctx.scale(.6, .6); }
    }
    ctx.fillStyle = theme('--ink');
    ctx.textAlign = 'left';
    const brandSize = grid ? 105 : story ? 121 : 125;
    ctx.letterSpacing = '-2px';
    ctx.font = '600 ' + brandSize + 'px ' + serif;
    const upright = ctx.font;
    const daily = ctx.measureText('Daily').width;
    const italic = 'italic ' + brandSize + 'px ' + serif;
    ctx.font = italic;
    const brandWidth = daily + ctx.measureText('Quickie').width;
    ctx.save();
    ctx.translate(540, grid ? 142 : story ? 375 : 210);
    ctx.scale(Math.min(1, (grid ? 500 : 610) / brandWidth), 1);
    ctx.font = upright;
    ctx.fillText('Daily', -brandWidth / 2, 0);
    ctx.font = italic;
    ctx.fillText('Quickie', daily - brandWidth / 2, 0);
    ctx.restore();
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
        ctx.fillStyle = theme('--accent');
        ctx.beginPath();
        ctx.arc(w / 2 + dot * .15, (h - dot) / 2, dot / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.letterSpacing = '-16px';
    line(value === null ? '—' : compactCount(value), '690px ' + digits, grid ? 432 : story ? 826 : 490,
      915, grid ? 300 : story ? 380 : 328, 78);
    ctx.fillStyle = theme('--ink2');
    ctx.letterSpacing = grid ? '10px' : '12px';
    line(label + (!grid && warn ? '*' : ''), (grid ? 52 : 61) + 'px ' + mono,
      grid ? 682 : story ? 1170 : 755, 938, 62);
    if (grid) {
      ctx.fillStyle = theme('--border3');
      for (const y of [775,1085,1395]) ctx.fillRect(68,y,944,3);
      for (const y of [850,1160]) ctx.fillRect(539,y,2,170);
      periods.forEach((key,i) => {
        ctx.save();
        ctx.translate(i % 2 ? 237 : -237, i < 2 ? 0 : 310);
        ctx.letterSpacing = '-5px';
        ctx.fillStyle = theme('--ink');
        line(stats ? compactCount(stats[key]) : '—', '126px ' + digits, 895, 415, 91);
        ctx.letterSpacing = '7px';
        ctx.fillStyle = theme('--ink2');
        line(titles[key].toUpperCase() + (partial.includes(key) ? '*' : ''), '42px ' + mono, 1001, 422, 42);
        ctx.restore();
      });
    }
    ctx.fillStyle = theme('--ink');
    ctx.letterSpacing = '0px';
    const nameFont = 'italic ' + (grid ? 99 : story ? 135 : 105) + 'px ' + serif;
    const nameY = grid ? 1500 : story ? 1460 : 888;
    ctx.font = nameFont;
    if (ctx.measureText(name).width > 1270 && typeof Intl.Segmenter === 'function') {
      const letters = Array.from(new Intl.Segmenter().segment(name), item => item.segment);
      const mid = Math.ceil(letters.length / 2);
      const gap = grid ? 39 : story ? 54 : 36;
      line(letters.slice(0, mid).join(''), nameFont, nameY - gap, 930, gap * 1.65);
      line(letters.slice(mid).join(''), nameFont, nameY + gap, 930, gap * 1.65);
    } else {
      line(name, nameFont, nameY, 930, grid ? 102 : story ? 120 : 96);
    }
    ctx.fillStyle = theme('--accent');
    const rule = grid ? 194 : story ? 270 : 158;
    ctx.fillRect(540 - rule / 2, grid ? 1591 : story ? 1580 : 974, rule, 6);
    if (warn) {
      ctx.fillStyle = theme('--ink2');
      line('* Partial since tracking began', (grid ? 36 : 33) + 'px ' + mono, grid ? 1650 : story ? 1670 : 1030, 965, 40);
    }
    ctx.restore();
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
    updateChoices();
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
      ['share','dqQuickiesSharePanel','Share my Quickies count'],
      ['save','dqQuickiesSavePanel','Your recovery key'],
      ['restore','dqQuickiesRestorePanel','Restore Quickies']
    ]) {
      $(id).hidden = panel !== name;
      if (panel === name) $('dqQuickiesTitle').textContent = title;
    }
    status('');
    if (name === 'main' && dialog.open) draw(card);
    if (name === 'share') {
      choices.querySelector(stats ? 'input' : '[value="total"]').checked = true;
      prepareExport(1920);
    }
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
      const {data, error} = await db.rpc('dq_quickies_stats', {p_key:k});
      const next = error ? null : data ?? {total:0, today:0, week:0, month:0, year:0, partial:[]};
      const n = next ? next.total : await lookup(k);
      if (r !== revision || getKey() !== k) return;
      stats = next;
      renderCount(n ?? 0);
      if (error && dialog.open && activePanel === 'main') status('Period counts are temporarily unavailable.');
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
        if (Number.isSafeInteger(n) && n >= 0) {
          stats = null;
          renderCount(n);
          refresh();
        }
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
      ++revision; setKey(k); stats = null; renderCount(n); showPanel('main'); refresh();
      status('Your Quickies have been restored.');
    } catch (_) { status('Could not restore your Quickies. Please try again.'); }
    finally { btn.disabled = false; }
  });
  window.addEventListener('storage', e => {
    if (e.key === DQ_NICK_KEY && dialog.open) showPanel('main');
    if (e.key !== storageKey && e.key !== null) return;
    memoryKey = valid(e.newValue) ? e.newValue : null;
    stats = null;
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
