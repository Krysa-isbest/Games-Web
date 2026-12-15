/* =====================================================================
   Clips (like Medal): keeps recording the shared tab/screen in the
   background and saves the last 10/20/30 seconds to Downloads on a key.
   - "🎬 Clips" panel on the left of the hub (settings, how it works, CZ/EN)
   - "● REC" button in the game bar: grey = off, red = recording; click =
     start (the browser asks which tab/screen to share) + an info card
   - Nothing is uploaded anywhere; clips go straight to the PC.
   How the "last N seconds" works: a video file can't be cut from the middle
   without re-encoding, so two recorders run in turns (a new one starts every
   N seconds and the oldest one is dropped). Saving keeps the older one, so a
   clip is N to 2×N seconds long right before the key press (shorter just
   after starting or after a save).
   ===================================================================== */
(() => {
  const $ = id => document.getElementById(id);
  const st = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } }
  };
  const C = {
    lang: st.get('clip_lang', 'en'),
    code: st.get('clip_key', 'F9'),        // KeyboardEvent.code of the save key
    len: +st.get('clip_len', '30'),        // seconds
    sound: st.get('clip_sound', '1') === '1',
    showRec: st.get('clip_rec', '1') === '1'
  };
  const T = {
    en: {
      clips: 'Clips', close: 'Close', on: 'Recording', off: 'Off',
      showRec: 'REC button in games', length: 'Clip length', key: 'Save key', change: 'Change', press: 'Press a key…',
      sound: 'Record sound (system audio)', start: 'Start recording', stop: 'Stop recording', save: 'Save clip now',
      status: 'Status',
      how: ['Press <b>REC</b> in the game bar (or Start below). The browser asks what to share: pick the <b>entire screen</b> and tick <b>"Share system audio"</b> to get game sound and Discord, or pick just this tab.',
        'While it records, press {key} any time to save the last {len} seconds.',
        'Clips go to your <b>Downloads</b> folder. Nothing is uploaded.',
        'To stop, press Stop, or "Stop sharing" in the browser. Turning the REC button off here hides it in games.'],
      note: 'Works best in Chrome or Edge. Firefox records video but usually no sound. Clips are 1080p up to 60 FPS if your PC and browser allow it.',
      popOff: 'Not recording.', popOn: 'Recording. Press {key} to save the last {len} s.',
      saved: 'Clip saved to Downloads ({s} s)', denied: 'Recording was not started (sharing was cancelled).',
      unsupported: 'This browser can\'t record the screen.', notRec: 'Not recording: press REC first.', started: 'Recording. {key} saves a clip.', stopped: 'Recording stopped.'
    },
    cs: {
      clips: 'Klipy', close: 'Zavřít', on: 'Nahrává se', off: 'Vypnuto',
      showRec: 'Tlačítko REC ve hrách', length: 'Délka klipu', key: 'Klávesa pro uložení', change: 'Změnit', press: 'Stiskni klávesu…',
      sound: 'Nahrávat zvuk (zvuk systému)', start: 'Začít nahrávat', stop: 'Zastavit nahrávání', save: 'Uložit klip teď',
      status: 'Stav',
      how: ['Zmáčkni <b>REC</b> v liště hry (nebo Začít dole). Prohlížeč se zeptá, co sdílet: vyber <b>celou obrazovku</b> a zaškrtni <b>„Sdílet zvuk systému“</b> (zvuk hry i Discordu), nebo jen tuto kartu.',
        'Během nahrávání kdykoli zmáčkni {key} a uloží se posledních {len} sekund.',
        'Klipy se ukládají do složky <b>Stažené soubory</b>. Nic se nikam neposílá.',
        'Zastavíš to tlačítkem Zastavit nebo „Zastavit sdílení“ v prohlížeči. Vypnutím tlačítka REC tady ho schováš ve hrách.'],
      note: 'Nejlépe funguje v Chrome nebo Edge. Firefox nahraje obraz, ale většinou bez zvuku. Klipy jsou 1080p až 60 FPS, pokud to PC a prohlížeč zvládnou.',
      popOff: 'Nenahrává se.', popOn: 'Nahrává se. {key} uloží posledních {len} s.',
      saved: 'Klip uložen do Stažených souborů ({s} s)', denied: 'Nahrávání nezačalo (sdílení bylo zrušeno).',
      unsupported: 'Tento prohlížeč neumí nahrávat obrazovku.', notRec: 'Nenahrává se: nejdřív zmáčkni REC.', started: 'Nahrává se. {key} uloží klip.', stopped: 'Nahrávání zastaveno.'
    }
  };
  const t = k => (T[C.lang] || T.en)[k] || T.en[k];
  const keyName = () => C.code.replace(/^Key/, '').replace(/^Digit/, '');
  const fill = s => s.replace('{key}', `<kbd class="clip-k">${keyName()}</kbd>`).replace('{len}', C.len);
  const plain = s => s.replace('{key}', keyName()).replace('{len}', C.len);

  /* ---------------- recording ---------------- */
  const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder);
  const MIME = supported ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || '' : '';
  const EXT = MIME.startsWith('video/mp4') ? 'mp4' : 'webm';
  let stream = null, recs = [], timer = 0;

  function newRec() {
    const r = { chunks: [], start: Date.now() };
    const opt = { videoBitsPerSecond: 8e6, audioBitsPerSecond: 128000 };
    if (MIME) opt.mimeType = MIME;
    r.mr = new MediaRecorder(stream, opt);
    r.mr.ondataavailable = e => { if (e.data && e.data.size) r.chunks.push(e.data); };
    r.mr.start(1000);
    recs.push(r);
  }
  async function startRec() {
    if (stream) return true;
    if (!supported) { toast(t('unsupported')); return false; }
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
        audio: C.sound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
        systemAudio: C.sound ? 'include' : 'exclude', selfBrowserSurface: 'include', surfaceSwitching: 'include'
      });
    } catch (e) { stream = null; toast(t('denied')); update(); return false; }
    stream.getVideoTracks()[0].addEventListener('ended', () => stopRec());   // "Stop sharing" in the browser
    recs = [];
    try { newRec(); } catch (e) { stopRec(); toast(t('unsupported')); return false; }
    timer = setInterval(tick, 1000);
    toast(plain(t('started')));
    update();
    return true;
  }
  // keep one recorder that is N..2N s old and one younger; the oldest is dropped at 2N
  function tick() {
    const L = C.len * 1000, now = Date.now();
    if (!recs.length) { newRec(); return; }
    recs.sort((a, b) => a.start - b.start);
    if (recs.length < 2 && now - recs[recs.length - 1].start >= L) newRec();
    else if (recs.length >= 2 && now - recs[0].start >= 2 * L) {
      const old = recs.shift();
      old.mr.ondataavailable = null;
      try { old.mr.stop(); } catch (e) { }
      old.chunks = [];
      newRec();
    }
  }
  function stopRec(quiet) {
    clearInterval(timer); timer = 0;
    recs.forEach(r => { r.mr.ondataavailable = null; try { r.mr.stop(); } catch (e) { } });
    recs = [];
    if (stream) stream.getTracks().forEach(tr => tr.stop());
    const was = !!stream;
    stream = null;
    if (was && !quiet) toast(t('stopped'));
    update();
  }
  function saveClip() {
    if (!stream || !recs.length) { toast(t('notRec')); return; }
    recs.sort((a, b) => a.start - b.start);
    const r = recs.shift(), secs = Math.max(1, Math.round((Date.now() - r.start) / 1000));
    r.mr.onstop = () => {
      download(new Blob(r.chunks, { type: (MIME || 'video/webm').split(';')[0] }));
      r.chunks = [];
      toast(t('saved').replace('{s}', secs));
    };
    try { r.mr.stop(); } catch (e) { }
    if (stream) newRec();   // keep two going
  }
  function download(blob) {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const a = document.createElement('a');
    a.download = `clip-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.${EXT}`;
    a.href = URL.createObjectURL(blob);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /* ---------------- the save key (works in the hub and inside the game frame) ---------------- */
  let capturing = false;
  function onKey(e) {
    if (capturing) {
      e.preventDefault(); e.stopPropagation();
      if (e.code !== 'Escape') { C.code = e.code; st.set('clip_key', C.code); }
      capturing = false; renderPanel(); renderPop();
      return;
    }
    const tg = e.target, typing = tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName || ''));
    if (e.code === C.code && !e.repeat && stream && !typing) { e.preventDefault(); saveClip(); }
  }
  window.addEventListener('keydown', onKey, true);
  function hookFrame() {
    const fr = $('pg-iframe');
    if (!fr || fr.dataset.clipHooked) return;
    fr.dataset.clipHooked = '1';
    const hook = () => { try { fr.contentWindow.addEventListener('keydown', onKey, true); } catch (e) { } };
    fr.addEventListener('load', hook);
    hook();
  }

  /* ---------------- REC button in the game bar ---------------- */
  function ensureRec() {
    hookFrame();
    const bar = document.querySelector('#pg-frame .pg-bar');
    if (!bar || $('clip-rec')) return;
    const b = document.createElement('button');
    b.id = 'clip-rec'; b.className = 'clip-rec'; b.textContent = '● REC';
    b.onclick = async () => { if (!stream) await startRec(); openPop(); };
    bar.insertBefore(b, $('pg-quit') || null);
    update();
  }
  new MutationObserver(ensureRec).observe(document.body, { childList: true });

  /* ---------------- the card over the game ---------------- */
  const pop = document.createElement('div');
  pop.id = 'clip-pop';
  document.body.appendChild(pop);
  const focusGame = () => { const fr = $('pg-iframe'); if (fr && document.body.classList.contains('pg-playing')) setTimeout(() => fr.focus(), 50); };
  function openPop() { pop.classList.add('open'); renderPop(); }
  function closePop() { pop.classList.remove('open'); focusGame(); }
  function renderPop() {
    if (!pop.classList.contains('open')) return;
    const how = T[C.lang] ? t('how') : T.en.how;
    pop.innerHTML = `<div class="clip-head"><b>🎬 ${t('clips')}</b><button class="clip-x" data-c="close" aria-label="${t('close')}">×</button></div>
      <p class="clip-status ${stream ? 'on' : ''}">${stream ? '● ' + fill(t('popOn')) : t('popOff')}</p>
      <ul class="clip-how">${how.map(s => `<li>${fill(s)}</li>`).join('')}</ul>
      <div class="clip-btns">${stream
        ? `<button class="clip-btn pri" data-c="save">${t('save')}</button><button class="clip-btn" data-c="stop">${t('stop')}</button>`
        : `<button class="clip-btn pri" data-c="start">${t('start')}</button>`}
        <button class="clip-btn" data-c="close">${t('close')}</button></div>`;
  }
  pop.addEventListener('click', async e => {
    const c = (e.target.closest('[data-c]') || {}).dataset;
    if (!c) return;
    if (c.c === 'close') closePop();
    else if (c.c === 'save') { saveClip(); closePop(); }
    else if (c.c === 'stop') stopRec();
    else if (c.c === 'start') await startRec();
    renderPop();
  });

  /* ---------------- the panel on the left of the hub ---------------- */
  const tab = document.createElement('button');
  tab.id = 'clip-tab';
  const panel = document.createElement('aside');
  panel.id = 'clip-panel';
  document.body.append(tab, panel);
  const seen = () => st.get('clip_seen', '') === '1';
  function renderTab() { tab.innerHTML = `<span>🎬 ${t('clips')}</span>${seen() ? '' : '<i class="clip-new">NEW</i>'}`; }
  tab.onclick = () => { st.set('clip_seen', '1'); document.body.classList.add('clip-open'); renderTab(); renderPanel(); };
  function renderPanel() {
    if (!document.body.classList.contains('clip-open')) return;
    panel.innerHTML = `<div class="clip-head"><b>🎬 ${t('clips')}</b>
        <div class="clip-lang"><button data-l="en" class="${C.lang === 'en' ? 'on' : ''}">EN</button><button data-l="cs" class="${C.lang === 'cs' ? 'on' : ''}">CZ</button></div>
        <button class="clip-x" data-c="close" aria-label="${t('close')}">×</button></div>
      <div class="clip-row"><span>${t('status')}: <span class="clip-status ${stream ? 'on' : ''}">${stream ? '● ' + t('on') : t('off')}</span></span>
        ${stream ? `<button class="clip-btn" data-c="stop">${t('stop')}</button>` : `<button class="clip-btn pri" data-c="start">${t('start')}</button>`}</div>
      <div class="clip-row"><span>${t('showRec')}</span><button class="clip-sw ${C.showRec ? 'on' : ''}" data-c="rec" aria-pressed="${C.showRec}"></button></div>
      <div class="clip-row"><span>${t('length')}</span><select data-c="len">${[10, 20, 30].map(n => `<option value="${n}"${n === C.len ? ' selected' : ''}>${n} s</option>`).join('')}</select></div>
      <div class="clip-row"><span>${t('key')}: <kbd class="clip-k">${capturing ? t('press') : keyName()}</kbd></span><button class="clip-btn ${capturing ? 'wait' : ''}" data-c="key">${t('change')}</button></div>
      <div class="clip-row"><span>${t('sound')}</span><button class="clip-sw ${C.sound ? 'on' : ''}" data-c="sound" aria-pressed="${C.sound}"></button></div>
      <ul class="clip-how">${t('how').map(s => `<li>${fill(s)}</li>`).join('')}</ul>
      <p class="clip-note">${t('note')}</p>`;
  }
  panel.addEventListener('click', async e => {
    const l = e.target.closest('[data-l]');
    if (l) { C.lang = l.dataset.l; st.set('clip_lang', C.lang); renderTab(); renderPanel(); renderPop(); return; }
    const b = e.target.closest('button[data-c]');
    if (!b) return;
    const c = b.dataset.c;
    if (c === 'close') { capturing = false; document.body.classList.remove('clip-open'); }
    else if (c === 'start') await startRec();
    else if (c === 'stop') stopRec();
    else if (c === 'rec') { C.showRec = !C.showRec; st.set('clip_rec', C.showRec ? '1' : '0'); if (!C.showRec) stopRec(true); update(); }
    else if (c === 'sound') { C.sound = !C.sound; st.set('clip_sound', C.sound ? '1' : '0'); }
    else if (c === 'key') capturing = !capturing;
    renderPanel();
  });
  panel.addEventListener('change', e => {
    if (e.target.dataset.c !== 'len') return;
    C.len = +e.target.value; st.set('clip_len', String(C.len));
    if (stream) { recs.forEach(r => { r.mr.ondataavailable = null; try { r.mr.stop(); } catch (x) { } }); recs = []; newRec(); }   // start the buffer over
    renderPop();
  });

  /* ---------------- shared bits ---------------- */
  const toastEl = document.createElement('div');
  toastEl.id = 'clip-toast';
  document.body.appendChild(toastEl);
  let toastT = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }
  function update() {
    const b = $('clip-rec');
    if (b) {
      b.style.display = C.showRec ? '' : 'none';
      b.classList.toggle('on', !!stream);
      b.title = stream ? plain(t('popOn')) : t('start');
    }
    renderPanel(); renderPop();
  }
  window.addEventListener('beforeunload', () => stopRec(true));

  renderTab();
  ensureRec();
})();
