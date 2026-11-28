/*
  Web Auto Clicker bookmarklet (iPhone Safari / Chrome).
  Tap the bookmark on any page -> a small panel appears.
  1) Tap "대상 선택", then tap the button on the page you want clicked.
  2) Set interval / count and press "시작".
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
    '.p{max-width:420px;margin:0 auto;background:#1b1f25;color:#eef0f3;border-radius:16px;padding:12px;box-shadow:0 6px 24px #0008;font-size:14px}' +
    '.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}' +
    '.t{font-weight:700}.n{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}' +
    '.r{display:flex;gap:8px;margin-top:8px}.r>*{flex:1}' +
    'label{font-size:12px;color:#9aa3ad;display:block}' +
    'input{width:100%;font-size:16px;padding:8px;border-radius:10px;border:1px solid #2b3139;background:#111418;color:#eef0f3}' +
    'button{font-size:15px;font-weight:600;border:0;border-radius:12px;padding:12px;color:#fff;background:#4f8cff}' +
    '.g{background:#16a34a}.s{background:#dc2626}.x{background:none;flex:0 0 auto;padding:4px 8px;font-size:18px}' +
    '.m{font-size:12px;color:#9aa3ad;margin-top:6px;word-break:break-all}' +
    '</style>' +
    '<div class="p">' +
    '<div class="h"><span class="t">웹 자동 클릭</span><span class="n" id="cnt">0</span><button class="x" id="close">✕</button></div>' +
    '<button id="pick" style="width:100%">🎯 대상 선택</button>' +
    '<div class="m" id="info">대상을 선택하세요.</div>' +
    '<div class="r"><div><label>간격 (ms)</label><input id="iv" type="number" inputmode="numeric" value="1000" min="50"></div>' +
    '<div><label>횟수 (0=무한)</label><input id="max" type="number" inputmode="numeric" value="0" min="0"></div></div>' +
    '<div class="r"><button class="g" id="start">▶ 시작</button><button class="s" id="stop">■ 정지</button></div>' +
    '</div>';
  document.documentElement.appendChild(host);

  var $ = function (id) { return root.getElementById(id); };
  var target = null, selector = '', timer = null, count = 0, picking = false, outline = null;

  try {
    var saved = JSON.parse(localStorage.getItem(ID) || '{}');
    if (saved.iv) $('iv').value = saved.iv;
    if (saved.max != null) $('max').value = saved.max;
  } catch (e) {}

  function save() {
    try { localStorage.setItem(ID, JSON.stringify({ iv: $('iv').value, max: $('max').value })); } catch (e) {}
  }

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

  $('pick').onclick = function () {
    stop();
    picking = true;
    startPickListeners();
    $('info').textContent = '누를 버튼을 화면에서 탭하세요…';
  };
  $('start').onclick = function () {
    if (timer) return;
    if (!resolveTarget()) { $('info').textContent = '먼저 대상을 선택하세요.'; return; }
    save();
    count = 0;
    $('cnt').textContent = '0';
    $('start').textContent = '동작 중…';
    $('info').textContent = '대상: ' + describe(target);
    tick();
  };
  $('stop').onclick = stop;
  $('close').onclick = function () { host.__stop(); host.remove(); };
  host.__stop = function () { stop(); picking = false; stopPickListeners(); mark(null); };
})();
