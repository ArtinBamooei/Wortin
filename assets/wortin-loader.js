/* Wortin database loader — reusable shimmer skeleton from the supplied flashcard component. */
(function () {
'use strict';
var MIN_VISIBLE=420,TIMEOUT_AFTER=20000,target=null,stage=null,state=null,startedAt=0,failTimer=0,hideTimer=0,retryFn=null;
var CSS=[
'.wl-db-host{position:relative}',
'.fc-deck.wl-db-host>.fc-tilt{visibility:hidden}',
'.fc-stage.wl-db-loading .fc-nav,.fc-stage.wl-db-loading .fc-controls,.fc-stage.wl-db-loading .fc-keys{visibility:hidden!important;pointer-events:none!important}',
'.wfc-skel{position:absolute;z-index:20;top:0;left:50%;bottom:0;transform:translateX(-50%);width:min(100%,560px);min-height:300px;border:1px solid var(--line,#262d31);border-radius:28px;background:linear-gradient(90deg,var(--panel,#12171a),var(--tile,#181e21),var(--panel,#12171a));background-size:200% 100%;box-shadow:0 24px 60px -34px rgba(0,0,0,.45);animation:wfc-sk 1.4s linear infinite;overflow:hidden}',
'.fc-deck.wl-db-host>.wfc-skel{bottom:26px}',
'.wfc-skel:after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 28%,rgba(255,255,255,.055) 50%,transparent 72%);transform:translateX(-100%);animation:wfc-sk-glint 2.2s ease-in-out infinite}',
'.wl-db-error{position:absolute;z-index:21;inset:0;display:grid;align-content:center;justify-items:center;gap:14px;padding:24px;border:1px solid color-mix(in srgb,var(--red,#ff5470) 38%,var(--line,#262d31));border-radius:28px;background:var(--panel,#12171a);color:var(--text,#f4f7f6);text-align:center}',
'.fc-deck.wl-db-host>.wl-db-error{bottom:26px}',
'.wl-db-error button{min-height:42px;padding:0 20px;border:1px solid var(--line2,#37424a);border-radius:99px;background:var(--tile,#181e21);color:var(--text,#f4f7f6);font:600 13px Vazirmatn,system-ui,sans-serif;cursor:pointer}',
'.wl-db-error button:hover{border-color:var(--lime,#c8f31d)}',
'.wl-db-error button:focus-visible{outline:2px solid var(--lime,#c8f31d);outline-offset:3px}',
'.wl-db-off{opacity:0;visibility:hidden;transition:opacity .22s ease,visibility .22s ease}',
'@keyframes wfc-sk{to{background-position:-200% 0}}',
'@keyframes wfc-sk-glint{0%,30%{transform:translateX(-100%)}75%,100%{transform:translateX(100%)}}',
'@media(prefers-reduced-motion:reduce){.wfc-skel,.wfc-skel:after{animation:none!important}.wl-db-off{transition:none}}'
].join('');
function ensureStyles(){if(document.getElementById('wortin-db-loader-style'))return;var style=document.createElement('style');style.id='wortin-db-loader-style';style.textContent=CSS;document.head.appendChild(style)}
function resolveTarget(selector){if(selector&&selector.nodeType===1)return selector;if(typeof selector==='string')return document.querySelector(selector);return document.querySelector('#deck,[data-wortin-db-loader]')}
function clearTimers(){clearTimeout(failTimer);clearTimeout(hideTimer);failTimer=0;hideTimer=0}
function removeState(){if(state)state.remove();state=null;if(target){target.classList.remove('wl-db-host');target.setAttribute('aria-busy','false')}if(stage){stage.classList.remove('wl-db-loading');stage.setAttribute('aria-busy','false')}target=null;stage=null}
function showError(){if(!target)return;if(state)state.remove();state=document.createElement('div');state.className='wl-db-error';state.setAttribute('role','alert');var label=document.createElement('span');label.textContent='دریافت اطلاعات از پایگاه داده انجام نشد';var button=document.createElement('button');button.type='button';button.textContent='تلاش دوباره';button.addEventListener('click',function(event){event.stopPropagation();if(typeof retryFn==='function')retryFn();else window.location.reload()});state.append(label,button);target.appendChild(state)}
var WortinLoader={
 start:function(fn,targetSelector){
  if(typeof fn==='function')retryFn=fn;
  clearTimers();removeState();target=resolveTarget(targetSelector);if(!target)return false;
  ensureStyles();stage=target.closest('.fc-stage');target.classList.add('wl-db-host');target.setAttribute('aria-busy','true');
  if(stage){stage.classList.add('wl-db-loading');stage.setAttribute('aria-busy','true')}
  state=document.createElement('div');state.className='wfc-skel';state.setAttribute('role','status');state.setAttribute('aria-label','در حال بارگذاری واژه‌ها');target.appendChild(state);
  startedAt=Date.now();failTimer=setTimeout(WortinLoader.fail,TIMEOUT_AFTER);return true
 },
 done:function(){
  clearTimers();if(!state||!target)return;var activeState=state,wait=Math.max(0,MIN_VISIBLE-(Date.now()-startedAt));
  hideTimer=setTimeout(function(){if(state!==activeState)return;activeState.classList.add('wl-db-off');hideTimer=setTimeout(function(){if(state===activeState)removeState()},240)},wait)
 },
 fail:function(){
  clearTimers();if(!target){target=resolveTarget();if(!target)return;ensureStyles();stage=target.closest('.fc-stage');target.classList.add('wl-db-host');if(stage)stage.classList.add('wl-db-loading')}
  showError()
 }
};
window.WortinLoader=WortinLoader;
})();