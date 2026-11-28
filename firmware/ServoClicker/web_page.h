#pragma once
#include <pgmspace.h>

// Mobile web UI served by the ESP32. Optimised for iPhone Safari
// ("Add to Home Screen" makes it open full-screen like an app).
const char INDEX_HTML[] PROGMEM = R"HTML(<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Clicker">
<meta name="theme-color" content="#111418">
<title>서보 클릭기</title>
<style>
:root{--bg:#f4f5f7;--card:#fff;--fg:#15181d;--muted:#6b7280;--line:#e3e6ea;--acc:#2563eb;--go:#16a34a;--stop:#dc2626}
@media (prefers-color-scheme:dark){:root{--bg:#111418;--card:#1b1f25;--fg:#eef0f3;--muted:#9aa3ad;--line:#2b3139;--acc:#4f8cff;--go:#22c55e;--stop:#ef4444}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:var(--fg);font:16px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;
  padding:calc(env(safe-area-inset-top) + 12px) 16px calc(env(safe-area-inset-bottom) + 24px)}
h1{font-size:22px;margin:4px 0 12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:12px}
.status{display:flex;justify-content:space-between;align-items:center;gap:12px}
.big{font-size:40px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1}
.muted{color:var(--muted);font-size:13px}
.pill{padding:4px 10px;border-radius:999px;font-size:13px;font-weight:600;background:var(--line)}
.pill.on{background:var(--go);color:#fff}
.pill.wait{background:#f59e0b;color:#fff}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button{font:inherit;font-weight:600;border:0;border-radius:14px;padding:16px;color:#fff;background:var(--acc)}
button:active{opacity:.7}
.go{background:var(--go)}.stop{background:var(--stop)}.ghost{background:var(--line);color:var(--fg)}
.full{grid-column:1/-1}
label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px}
label:first-child{margin-top:0}
.row{display:flex;align-items:center;gap:10px}
.row input[type=range]{flex:1}
.row output{min-width:48px;text-align:right;font-variant-numeric:tabular-nums}
input[type=number]{width:100%;font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--fg)}
input[type=range]{accent-color:var(--acc);height:28px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}
.hint{font-size:12px;color:var(--muted);margin-top:4px}
#toast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 20px);transform:translateX(-50%);background:#000c;color:#fff;
  padding:10px 16px;border-radius:12px;font-size:14px;opacity:0;transition:opacity .2s;pointer-events:none}
#toast.show{opacity:1}
.err{color:var(--stop)}
</style>
</head>
<body>
<h1>서보 클릭기</h1>

<div class="card status">
  <div>
    <div class="big" id="done">0</div>
    <div class="muted">탭 횟수 <span id="goal"></span></div>
  </div>
  <div style="text-align:right">
    <span class="pill" id="state">연결 중…</span>
    <div class="muted" id="sub" style="margin-top:6px"></div>
  </div>
</div>

<div class="card btns">
  <button class="go" id="start">▶ 시작</button>
  <button class="stop" id="stop">■ 정지</button>
  <button class="ghost full" id="tap">한 번 탭</button>
</div>

<div class="card">
  <label>대기 각도 (화면에서 뗀 위치)</label>
  <div class="row"><input type="range" id="rest" min="0" max="180"><output id="restV"></output></div>
  <label>누름 각도 (화면을 누르는 위치)</label>
  <div class="row"><input type="range" id="press" min="0" max="180"><output id="pressV"></output></div>
  <div class="hint">슬라이더를 움직이면 서보가 바로 따라 움직입니다. 펜 끝이 화면에 살짝 닿는 각도로 맞추세요.</div>
</div>

<div class="card">
  <div class="grid2">
    <div><label>탭 간격 (ms)</label><input type="number" id="interval" inputmode="numeric" min="100" step="10"></div>
    <div><label>누르는 시간 (ms)</label><input type="number" id="hold" inputmode="numeric" min="20" step="10"></div>
    <div><label>탭 횟수 (0=무한)</label><input type="number" id="count" inputmode="numeric" min="0"></div>
    <div><label>시작 지연 (ms)</label><input type="number" id="delay" inputmode="numeric" min="0" step="500"></div>
    <div><label>간격 랜덤 ± (ms)</label><input type="number" id="jitter" inputmode="numeric" min="0" step="10"></div>
    <div><label>초당 탭</label><div class="muted" id="cps" style="padding:12px 0">-</div></div>
  </div>
  <div class="hint">시작 지연 동안 홈으로 나가 대상 앱을 열면 됩니다. 클릭기는 혼자 계속 동작합니다.</div>
  <button id="save" style="width:100%;margin-top:14px">설정 저장</button>
</div>

<div class="muted" id="ip" style="text-align:center"></div>
<div id="toast"></div>

<script>
const $ = id => document.getElementById(id);
const fields = ['interval','hold','count','delay','jitter'];
let loaded = false, dirty = false, moveTimer = null;

function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),1500);}

async function api(path, params){
  const body = params ? new URLSearchParams(params) : undefined;
  const r = await fetch(path, {method: path==='/api/status'?'GET':'POST', body, cache:'no-store'});
  if(!r.ok) throw new Error(r.status);
  return r.json();
}

function render(s){
  $('done').textContent = s.done;
  $('goal').textContent = s.count>0 ? '/ '+s.count : '';
  const st = $('state'), sub = $('sub');
  st.className = 'pill';
  if(s.running && s.phase==='waiting'){st.classList.add('wait');st.textContent='시작 대기';sub.textContent=(s.startIn/1000).toFixed(1)+'초 후 시작';}
  else if(s.running){st.classList.add('on');st.textContent='동작 중';sub.textContent='';}
  else {st.textContent='정지';sub.textContent='';}
  $('ip').textContent = '주소: http://'+s.ip;
  if(!loaded || !dirty){
    for(const k of ['rest','press']){$(k).value=s[k];$(k+'V').textContent=s[k]+'°';}
    for(const k of fields) $(k).value=s[k];
    updateCps(); loaded=true;
  }
}

function updateCps(){
  const iv = +$('interval').value;
  $('cps').textContent = iv>0 ? (1000/iv).toFixed(2)+' 회/초' : '-';
}

async function poll(){
  try{ render(await api('/api/status')); $('state').classList.remove('err'); }
  catch(e){ $('state').className='pill err'; $('state').textContent='연결 끊김'; }
  setTimeout(poll, 500);
}

function collect(){
  const p = {rest:$('rest').value, press:$('press').value};
  for(const k of fields) p[k]=$(k).value;
  return p;
}

for(const k of ['rest','press']){
  $(k).addEventListener('input', e=>{
    $(k+'V').textContent = e.target.value+'°';
    dirty = true;
    clearTimeout(moveTimer);
    moveTimer = setTimeout(()=>api('/api/move',{angle:e.target.value}).catch(()=>{}), 40);
  });
}
for(const k of fields) $(k).addEventListener('input', ()=>{dirty=true;updateCps();});

$('save').onclick = async ()=>{ try{ render(await api('/api/settings', collect())); dirty=false; toast('저장됨'); }catch(e){ toast('저장 실패'); } };
$('start').onclick = async ()=>{ try{ if(dirty){await api('/api/settings', collect()); dirty=false;} render(await api('/api/start')); toast('시작'); }catch(e){ toast('실패'); } };
$('stop').onclick  = async ()=>{ try{ render(await api('/api/stop')); toast('정지'); }catch(e){ toast('실패'); } };
$('tap').onclick   = async ()=>{ try{ if(dirty){await api('/api/settings', collect()); dirty=false;} render(await api('/api/tap')); }catch(e){ toast('실패'); } };

poll();
</script>
</body>
</html>
)HTML";
