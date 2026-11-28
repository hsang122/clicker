/*
  Web Auto Clicker bookmarklet (iPhone Safari / Chrome).
  Tap the bookmark on any page -> a small panel appears.
  1) Tap "대상 선택", then tap the button on the page you want clicked.
  2) Set interval / count and press "시작".
  3) Optional: "서버시간 예약" syncs to the site's server clock (HTTP Date header)
     and starts clicking exactly at the chosen server time.
  Tap the bookmark again (or the X) to close the panel.

  Note: use block comments only in this file; the build script joins lines.
*/
(function () {
  var ID = '__web_auto_clicker__';
  var old = document.getElementById(ID);
  if (old) { if (old.__stop) old.__stop(); old.remove(); return; }

  var host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' +
    '*{box-sizing:border-box;font-family:-apple-system,"Apple SD Gothic Neo",sans-serif}' +
    '.p{max-width:420px;margin:0 auto;background:#1b1f25;color:#eef0f3;border-radius:16px;padding:12px;box-shadow:0 6px 24px #0008;font-size:14px;max-height:80vh;overflow-y:auto}' +
    '.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px}' +
    '.t{font-weight:700}.n{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}' +
    '.r{display:flex;gap:8px;margin-top:8px}.r>*{flex:1}' +
    'label{font-size:12px;color:#9aa3ad;display:block}' +
    'input{width:100%;font-size:16px;padding:8px;border-radius:10px;border:1px solid #2b3139;background:#111418;color:#eef0f3}' +
    'button{font-size:15px;font-weight:600;border:0;border-radius:12px;padding:12px;color:#fff;background:#4f8cff}' +
    'button:disabled{opacity:.5}' +
    '.g{background:#16a34a}.s{background:#dc2626}.o{background:#d97706}.q{background:#2b3139}' +
    '.x{background:none;flex:0 0 auto;padding:4px 8px;font-size:18px}' +
    '.m{font-size:12px;color:#9aa3ad;margin-top:6px;word-break:break-all}' +
    '.sch{border-top:1px solid #2b3139;margin-top:10px;padding-top:10px}' +
    '.clk{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.02em}' +
    '.cd{font-size:15px;font-weight:600;color:#fbbf24;font-variant-numeric:tabular-nums;margin-top:6px}' +
    '</style>' +
    '<div class="p">' +
    '<div class="h"><span class="t">웹 자동 클릭</span><span class="n" id="cnt">0</span>' +
    '<button class="q" id="tog" style="flex:0 0 auto;padding:6px 10px;font-size:13px">⏰ 예약</button>' +
    '<button class="x" id="close">✕</button></div>' +
    '<button id="pick" style="width:100%">🎯 대상 선택</button>' +
    '<div class="m" id="info">대상을 선택하세요.</div>' +
    '<div class="r"><div><label>간격 (ms)</label><input id="iv" type="number" inputmode="numeric" value="1000" min="50"></div>' +
    '<div><label>횟수 (0=무한)</label><input id="max" type="number" inputmode="numeric" value="0" min="0"></div></div>' +
    '<div class="r"><button class="g" id="start">▶ 시작</button><button class="s" id="stop">■ 정지</button></div>' +
    '<div class="sch" id="sch" hidden>' +
    '<label>서버 시간 (<span id="host"></span>)</label>' +
    '<div class="clk" id="clk">--:--:--.-</div>' +
    '<div class="m" id="acc">동기화 전입니다.</div>' +
    '<div class="r"><div><label>시</label><input id="hh" type="number" inputmode="numeric" min="0" max="23"></div>' +
    '<div><label>분</label><input id="mm" type="number" inputmode="numeric" min="0" max="59"></div>' +
    '<div><label>초</label><input id="ss" type="number" inputmode="numeric" min="0" max="59"></div>' +
    '<div><label>보정 (ms)</label><input id="adj" type="number" inputmode="numeric" value="0"></div></div>' +
    '<div class="r"><button class="q" id="sync">🔄 동기화</button><button class="o" id="arm">⏰ 예약 시작</button></div>' +
    '<div class="cd" id="cd"></div>' +
    '<div class="m">보정: -100이면 0.1초 일찍 누릅니다. 예약 중에는 화면을 켜 두고 이 탭을 벗어나지 마세요.</div>' +
    '</div>' +
    '</div>';
  document.documentElement.appendChild(host);

  var $ = function (id) { return root.getElementById(id); };
  var target = null, selector = '', timer = null, count = 0, picking = false, outline = null;

  /* ---------------- saved settings ---------------- */
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(ID) || '{}'); } catch (e) {}
  if (saved.iv) $('iv').value = saved.iv;
  if (saved.max != null) $('max').value = saved.max;
  if (saved.adj != null) $('adj').value = saved.adj;
  if (saved.sch) $('sch').hidden = false;

  function save() {
    try {
      localStorage.setItem(ID, JSON.stringify({
        iv: $('iv').value, max: $('max').value, adj: $('adj').value, sch: !$('sch').hidden
      }));
    } catch (e) {}
  }

  /* ---------------- target picking ---------------- */
  function cssPath(el) {
    if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) return '#' + CSS.escape(el.id);
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body) {
      var tag = el.tagName.toLowerCase();
      if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) { parts.unshift('#' + CSS.escape(el.id)); break; }
      var i = 1, sib = el;
      while ((sib = sib.previousElementSibling)) if (sib.tagName === el.tagName) i++;
      parts.unshift(tag + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    return parts.join(' > ');
  }

  function clickable(el) {
    return el.closest('button,a,input[type=submit],input[type=button],[role=button],label,summary') || el;
  }

  function mark(el) {
    if (outline) { outline.el.style.outline = outline.prev; }
    if (!el) { outline = null; return; }
    outline = { el: el, prev: el.style.outline };
    el.style.outline = '3px solid #f59e0b';
  }

  function describe(el) {
    var txt = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || '').trim().slice(0, 30);
    return '<' + el.tagName.toLowerCase() + '> ' + (txt ? '"' + txt + '"' : selector);
  }

  function onPick(e) {
    if (!picking) return;
    if (e.composedPath && e.composedPath().indexOf(host) >= 0) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type !== 'click' && e.type !== 'touchend') return;
    picking = false;
    stopPickListeners();
    target = clickable(e.target);
    selector = cssPath(target);
    mark(target);
    $('pick').textContent = '🎯 대상 다시 선택';
    $('info').textContent = '대상: ' + describe(target);
  }
  var PICK_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchend', 'click'];
  function startPickListeners() { PICK_EVENTS.forEach(function (t) { window.addEventListener(t, onPick, { capture: true, passive: false }); }); }
  function stopPickListeners() { PICK_EVENTS.forEach(function (t) { window.removeEventListener(t, onPick, { capture: true }); }); }

  function resolveTarget() {
    if (target && target.isConnected) return target;
    if (selector) {
      var el = document.querySelector(selector);
      if (el) { target = el; mark(el); return el; }
    }
    return null;
  }

  /* ---------------- clicking ---------------- */
  function fire(el) {
    var r = el.getBoundingClientRect();
    var o = { bubbles: true, cancelable: true, composed: true, view: window,
              clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    try { el.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mousedown', o));
    try { el.dispatchEvent(new PointerEvent('pointerup', o)); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mouseup', o));
    el.click();
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    $('start').textContent = '▶ 시작';
  }

  function tick() {
    var el = resolveTarget();
    if (!el) { stop(); $('info').textContent = '대상을 찾을 수 없어 정지했습니다.'; return; }
    fire(el);
    count++;
    $('cnt').textContent = count;
    var max = parseInt($('max').value, 10) || 0;
    if (max > 0 && count >= max) { stop(); $('info').textContent = '완료: ' + count + '회'; return; }
    timer = setTimeout(tick, Math.max(50, parseInt($('iv').value, 10) || 1000));
  }

  function startRun() {
    if (timer) return false;
    if (!resolveTarget()) { $('info').textContent = '먼저 대상을 선택하세요.'; return false; }
    save();
    count = 0;
    $('cnt').textContent = '0';
    $('start').textContent = '동작 중…';
    $('info').textContent = '대상: ' + describe(target);
    tick();
    return true;
  }

  /* ---------------- server clock ----------------
     The HTTP Date header only has 1-second resolution. Each request tells us
     that the server clock was somewhere in [S, S+1000) while the request was
     in flight [t0, t1], i.e. offset = server - local lies in [S - t1, S + 1000 - t0].
     Intersecting many of these intervals, with requests timed to land right on a
     second boundary, narrows the offset down to roughly the network round trip. */
  var lo = -Infinity, hi = Infinity, synced = false, syncing = false, syncedAt = 0, rttBest = Infinity;
  var probeUrls = [location.href.split('#')[0], location.origin + '/favicon.ico', location.origin + '/'];
  $('host').textContent = location.host;

  function offset() { return (lo + hi) / 2; }
  function serverNow() { return Date.now() + offset(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, Math.max(0, ms)); }); }

  function bust(u) { return u + (u.indexOf('?') < 0 ? '?' : '&') + '_acs=' + Math.random().toString(36).slice(2); }

  async function probe() {
    for (var i = 0; i < probeUrls.length; i++) {
      for (var m = 0; m < 2; m++) {
        try {
          var t0 = Date.now();
          var res = await fetch(bust(probeUrls[i]), { method: m ? 'GET' : 'HEAD', cache: 'no-store', credentials: 'same-origin', redirect: 'follow' });
          var t1 = Date.now();
          var d = res.headers.get('date');
          if (res.body && res.body.cancel) { try { res.body.cancel(); } catch (e) {} }
          if (!d) continue;
          var S = Date.parse(d);
          if (isNaN(S)) continue;
          probeUrls = [probeUrls[i]];
          return { t0: t0, t1: t1, S: S };
        } catch (e) {}
      }
    }
    throw new Error('no Date header');
  }

  function addSample(p) {
    var a = p.S - p.t1, b = p.S + 1000 - p.t0;
    rttBest = Math.min(rttBest, p.t1 - p.t0);
    if (Math.max(lo, a) > Math.min(hi, b)) { lo = a; hi = b; return; } /* inconsistent: restart from this sample */
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
  }

  async function sync() {
    if (syncing) return;
    syncing = true;
    $('sync').disabled = true;
    lo = -Infinity; hi = Infinity; rttBest = Infinity;
    try {
      /* phase 1: back-to-back requests until the server second ticks over */
      var startedAt = Date.now(), n = 0;
      while (Date.now() - startedAt < 2500 && (hi - lo > 900 || n < 2)) {
        addSample(await probe());
        n++;
        $('acc').textContent = '동기화 중… ' + n;
      }
      /* phase 2: aim requests so they arrive right at a second boundary */
      for (var k = 0; k < 6 && hi - lo > 8; k++) {
        var est = offset(), half = rttBest / 2;
        var boundary = Math.ceil((Date.now() + est + half + 150) / 1000) * 1000;
        await sleep(boundary - est - half - Date.now());
        addSample(await probe());
        $('acc').textContent = '동기화 중… ' + (n + k + 1) + ' (±' + Math.round((hi - lo) / 2) + 'ms)';
      }
      synced = true;
      syncedAt = Date.now();
      var off = Math.round(offset());
      $('acc').textContent = '정확도 ±' + Math.round((hi - lo) / 2) + 'ms · 응답 ' + rttBest + 'ms · 내 폰보다 ' +
        (Math.abs(off) < 1000 ? Math.abs(off) + 'ms' : (Math.abs(off) / 1000).toFixed(2) + '초') + (off >= 0 ? ' 빠름' : ' 느림');
    } catch (e) {
      $('acc').textContent = '이 사이트에서 서버 시간을 읽지 못했습니다.';
    }
    $('sync').disabled = false;
    syncing = false;
  }

  function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; }
  function fmt(t, tenths) {
    var d = new Date(t);
    var s = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    return tenths ? s + '.' + Math.floor(d.getMilliseconds() / 100) : s + '.' + pad(d.getMilliseconds(), 3);
  }

  var clockTimer = setInterval(function () {
    if ($('sch').hidden) return;
    $('clk').textContent = synced ? fmt(serverNow(), true) : '--:--:--.-';
    if (armed) {
      var left = armed.at - serverNow() + armed.adj;
      $('cd').textContent = left > 0 ? '예약 ' + fmt(armed.at, false).slice(0, 8) + ' · ' + (left / 1000).toFixed(1) + '초 남음' : '';
    }
  }, 50);

  function defaultTime() {
    var base = synced ? serverNow() : Date.now();
    var d = new Date(base + 60000);
    $('hh').value = d.getHours(); $('mm').value = d.getMinutes(); $('ss').value = 0;
  }
  defaultTime();

  /* ---------------- scheduled start ---------------- */
  var armed = null, armTimer = null, resyncDone = false;

  function disarm(msg) {
    if (armTimer) clearTimeout(armTimer);
    armTimer = null;
    armed = null;
    $('arm').textContent = '⏰ 예약 시작';
    $('arm').className = 'o';
    $('cd').textContent = msg || '';
  }

  function targetFromInputs() {
    var now = new Date(serverNow());
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(),
      parseInt($('hh').value, 10) || 0, parseInt($('mm').value, 10) || 0, parseInt($('ss').value, 10) || 0, 0);
    return d.getTime();
  }

  function waitLoop() {
    if (!armed) return;
    var fireLocal = armed.at + armed.adj - offset();
    var left = fireLocal - Date.now();
    if (!resyncDone && left < 25000 && left > 12000 && Date.now() - syncedAt > 30000) {
      resyncDone = true;
      sync();
    }
    if (left > 30) { armTimer = setTimeout(waitLoop, Math.min(left - 25, 200)); return; }
    while (Date.now() < fireLocal) { /* spin for the last few ms for precision */ }
    var firedAt = serverNow();
    var a = armed;
    disarm();
    if (startRun()) {
      $('cd').textContent = '실행: 서버 ' + fmt(firedAt) + ' (목표 ' + fmt(a.at + a.adj) + ')';
    }
  }

  async function arm() {
    if (armed) { disarm('예약을 취소했습니다.'); return; }
    if (!resolveTarget()) { $('info').textContent = '먼저 대상을 선택하세요.'; return; }
    save();
    if (!synced || Date.now() - syncedAt > 60000) await sync();
    if (!synced) return;
    var at = targetFromInputs();
    var adj = parseInt($('adj').value, 10) || 0;
    if (at + adj <= serverNow()) { $('cd').textContent = '이미 지난 시각입니다.'; return; }
    stop();
    armed = { at: at, adj: adj };
    resyncDone = false;
    $('arm').textContent = '✕ 예약 취소';
    $('arm').className = 's';
    waitLoop();
  }

  /* ---------------- wiring ---------------- */
  $('pick').onclick = function () {
    stop();
    picking = true;
    startPickListeners();
    $('info').textContent = '누를 버튼을 화면에서 탭하세요…';
  };
  $('start').onclick = startRun;
  $('stop').onclick = function () { stop(); if (armed) disarm('예약을 취소했습니다.'); };
  $('tog').onclick = function () {
    $('sch').hidden = !$('sch').hidden;
    save();
    if (!$('sch').hidden && !synced) sync().then(function () { if (!armed) defaultTime(); });
  };
  $('sync').onclick = function () { sync(); };
  $('arm').onclick = arm;
  $('close').onclick = function () { host.__stop(); host.remove(); };
  host.__stop = function () {
    stop(); disarm(); clearInterval(clockTimer);
    picking = false; stopPickListeners(); mark(null);
  };
  if (!$('sch').hidden) sync();
})();
