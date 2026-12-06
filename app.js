"use strict";
const SUPABASE_URL="https://gfsghvyotfkchjwqhorl.supabase.co";
const SUPABASE_KEY="sb_publishable_CiAz7Kyz80SC-j3djY0LoQ_ZpPNb1qW";
const CACHE_KEY="wortin.vocabulary.cache.v4",THEME_KEY="wortin.theme.v2",PROGRESS_BASE_KEY="wortin.progress.v2",DAILY_BASE_KEY="wortin.daily.v2",LOCAL_CHANGE_BASE_KEY="wortin.progress.modifiedAt.v1";
let PROGRESS_KEY=PROGRESS_BASE_KEY+".anon",DAILY_KEY=DAILY_BASE_KEY+".anon",LOCAL_CHANGE_KEY=LOCAL_CHANGE_BASE_KEY+".anon";
try{if(!localStorage.getItem(PROGRESS_KEY)&&localStorage.getItem("wortin.progress.v1"))localStorage.setItem(PROGRESS_KEY,localStorage.getItem("wortin.progress.v1"));if(!localStorage.getItem(DAILY_KEY)&&localStorage.getItem("wortin.daily.v1"))localStorage.setItem(DAILY_KEY,localStorage.getItem("wortin.daily.v1"))}catch(err){console.warn("Legacy local progress migration failed.",err)}
const $=id=>document.getElementById(id),faNum=n=>Number(n||0).toLocaleString("fa-IR"),safe=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),svg=(name)=>'<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
function isStrongPassword(value){const password=String(value||"");return password.length>=10&&/\p{L}/u.test(password)&&/\p{N}/u.test(password)}
function storageGet(key){try{return localStorage.getItem(key)}catch(err){console.warn("Local storage read failed.",err);return null}}
const AUTH_REDIRECT_URL="https://artinbamooei.github.io/Wortin/";
const authClient=window.supabase?.createClient?.(SUPABASE_URL,SUPABASE_KEY,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true,flowType:"pkce"}})||null;
let authUser=null,authMode="login",authBusy=false,cloudSyncTimer=null,cloudWriteInFlight=false,cloudWritePromise=null,cloudSyncPending=false,cloudSyncRevision=0,cloudSyncedRevision=0,cloudSyncFailures=0,cloudSyncWarned=false,cloudLoadGeneration=0;
let words=[],wordById=new Map(),wordSearchIndex=new Map(),progress=loadProgress(),derivedWordSets=null,derivedWordSetsRevision=-1,progressRevision=0,activeView="home",vocabularyLoading=true,study={mode:"flash",cards:[],index:0,revealed:false,correct:0,answered:0,locked:false},dictPage=0,savedPage=0,toastTimer=null,daily=loadDaily();
const SAVED_PAGE_SIZE=100;
const MANIFEST_CHECK_KEY="wortin.vocabulary.manifest-check.v1",MANIFEST_CHECK_TTL_MS=5*60*1000;
let activeVocabularyRecord=null,vocabularySyncInProgress=false,manifestCheckTimer=null;
function studyNode(id){const prefix=study.mode==="quiz"?"quiz":"";const key=prefix+id.charAt(0).toUpperCase()+id.slice(1);return $(key)||$(id)}
function loadProgress(){const defaults=loadProgressDefaults();try{const raw=localStorage.getItem(PROGRESS_KEY);if(!raw)return defaults;const value=JSON.parse(raw);if(!value||typeof value!=="object"||Array.isArray(value))return defaults;return{...defaults,...value,words:value.words&&typeof value.words==="object"&&!Array.isArray(value.words)?value.words:{},days:value.days&&typeof value.days==="object"&&!Array.isArray(value.days)?value.days:{},sessions:Number.isFinite(Number(value.sessions))?Math.max(0,Number(value.sessions)):0,reviewCount:Number.isFinite(Number(value.reviewCount))?Math.max(0,Number(value.reviewCount)):0,quizCorrect:Number.isFinite(Number(value.quizCorrect))?Math.max(0,Number(value.quizCorrect)):0,quizTotal:Number.isFinite(Number(value.quizTotal))?Math.max(0,Number(value.quizTotal)):0}}catch{return defaults}}
function saveProgress(){persistProgress();renderStats()}
function markLocalProgressDirty(){if(!authUser)return;try{localStorage.setItem(LOCAL_CHANGE_KEY,String(Date.now()))}catch(err){console.warn("Could not mark local progress as pending sync.",err)}}
function persistProgress(markModified=true,queueSync=true){progressRevision++;derivedWordSets=null;try{localStorage.setItem(PROGRESS_KEY,JSON.stringify(progress))}catch(err){console.warn("Progress local storage write failed.",err)}if(markModified)markLocalProgressDirty();if(queueSync)queueCloudSync()}
function setLocalUserScope(userId){const scope=userId||"anon";PROGRESS_KEY=PROGRESS_BASE_KEY+"."+scope;DAILY_KEY=DAILY_BASE_KEY+"."+scope;LOCAL_CHANGE_KEY=LOCAL_CHANGE_BASE_KEY+"."+scope;progress=loadProgress();daily=loadDaily();migrateProgressKeys();progressRevision++;derivedWordSets=null}
function queueCloudSync(){if(!authClient||!authUser)return;cloudSyncPending=true;cloudSyncRevision++;clearTimeout(cloudSyncTimer);cloudSyncTimer=setTimeout(()=>{flushCloudSync().catch(err=>console.warn("Private progress background sync failed.",err))},800)}
function mergeProgressData(remote,local){const r=remote&&typeof remote==="object"?remote:loadProgressDefaults(),l=local&&typeof local==="object"?local:loadProgressDefaults(),out={...r,...l};const remoteWords=r.words&&typeof r.words==="object"?r.words:{},localWords=l.words&&typeof l.words==="object"?l.words:{};out.words={...remoteWords};for(const [id,localWord] of Object.entries(localWords)){const localTime=Number(localWord?._updatedAt)||0,remoteTime=Number(remoteWords[id]?._updatedAt)||0;if(!remoteWords[id]||(localTime>0&&localTime>=remoteTime))out.words[id]=localWord}out.days={...(r.days&&typeof r.days==="object"?r.days:{}),...(l.days&&typeof l.days==="object"?l.days:{})};for(const [key,rv] of Object.entries(r.days&&typeof r.days==="object"?r.days:{})){const lv=l.days&&typeof l.days==="object"?l.days[key]:undefined;if(lv===undefined)continue;if(typeof rv==="number"&&typeof lv==="number")out.days[key]=Math.max(rv,lv);else if(rv&&lv&&typeof rv==="object"&&typeof lv==="object"&&!Array.isArray(rv)&&!Array.isArray(lv))out.days[key]={...rv,...lv,count:Math.max(Number(rv.count)||0,Number(lv.count)||0),words:[...new Set([...(Array.isArray(rv.words)?rv.words:[]),...(Array.isArray(lv.words)?lv.words:[])].map(String))]}}for(const key of ["sessions","reviewCount","quizCorrect","quizTotal"])out[key]=Math.max(Number(r[key])||0,Number(l[key])||0);if(r.lastActive&&l.lastActive)out.lastActive=String(r.lastActive)>String(l.lastActive)?r.lastActive:l.lastActive;return out}
function mergeDailyData(remote,local){const r=remote&&typeof remote==="object"?remote:loadDailyDefaults(),l=local&&typeof local==="object"?local:loadDailyDefaults(),out={...r,...l};out.studied=[...new Set([...(Array.isArray(r.studied)?r.studied:[]),...(Array.isArray(l.studied)?l.studied:[])].map(String))];out.days={...(r.days&&typeof r.days==="object"?r.days:{}),...(l.days&&typeof l.days==="object"?l.days:{})};for(const [key,rv] of Object.entries(r.days&&typeof r.days==="object"?r.days:{})){const lv=l.days&&typeof l.days==="object"?l.days[key]:undefined;if(Array.isArray(rv)&&Array.isArray(lv))out.days[key]=[...new Set([...rv,...lv].map(String))]}out.cursor=Math.max(Number(r.cursor)||0,Number(l.cursor)||0);return out}
async function flushCloudSync(options={}){const force=options===true||options?.force===true;if(!authClient||!authUser)return false;clearTimeout(cloudSyncTimer);cloudSyncTimer=null;if(cloudWritePromise){try{await cloudWritePromise}catch(err){if(force)throw err;return false}if(!authClient||!authUser)return false;if(cloudSyncPending||(force&&cloudSyncedRevision<cloudSyncRevision))return flushCloudSync({force});return true}if(!cloudSyncPending&&!force)return true;cloudSyncPending=false;const userId=authUser.id,revision=cloudSyncRevision,modifiedAt=(()=>{try{return localStorage.getItem(LOCAL_CHANGE_KEY)||""}catch{return""}})();const snapshot={user_id:userId,progress:JSON.parse(JSON.stringify(progress)),daily:JSON.parse(JSON.stringify(daily)),updated_at:new Date().toISOString()};cloudWriteInFlight=true;const write=(async()=>{try{const {error}=await authClient.from("user_progress").upsert(snapshot,{onConflict:"user_id"});if(error)throw error;if(authUser?.id!==userId)return false;cloudSyncedRevision=Math.max(cloudSyncedRevision,revision);cloudSyncFailures=0;cloudSyncWarned=false;if(cloudSyncRevision>revision)cloudSyncPending=true;else if(modifiedAt){try{if(localStorage.getItem(LOCAL_CHANGE_KEY)===modifiedAt)localStorage.removeItem(LOCAL_CHANGE_KEY)}catch(err){console.warn("Could not clear synced-progress marker.",err)}}return true}catch(err){console.warn("Private progress sync failed.",err);if(authUser?.id===userId){cloudSyncPending=true;cloudSyncFailures++;if(!cloudSyncWarned){cloudSyncWarned=true;toast("همگام‌سازی موقتاً در دسترس نیست؛ پیشرفت روی این دستگاه حفظ می‌شود و دوباره تلاش می‌کنیم.")}}throw err}finally{cloudWriteInFlight=false;cloudWritePromise=null;if(cloudSyncPending&&authUser?.id===userId){clearTimeout(cloudSyncTimer);const delay=Math.min(30000,1000*2**Math.min(cloudSyncFailures,5));cloudSyncTimer=setTimeout(()=>{flushCloudSync().catch(err=>console.warn("Private progress retry failed.",err))},delay)}}})();cloudWritePromise=write;return write}
async function activateAuthSession(session){const user=session?.user||null,id=user?.id||null;if((authUser?.id||null)===id){renderAuthControls();return}const previousUserId=authUser?.id||null;const candidateProgress=!previousUserId&&!storageGet("wortin.anonymousProgressClaimed")?JSON.parse(JSON.stringify(progress)):null;const candidateDaily=candidateProgress?JSON.parse(JSON.stringify(daily)):null;const accountHadLocal=!!(user&&storageGet(PROGRESS_BASE_KEY+"."+id));const generation=++cloudLoadGeneration;authUser=user;cloudSyncPending=false;clearTimeout(cloudSyncTimer);setLocalUserScope(id);renderAuthControls();if(!user){renderAll();return}try{const {data,error}=await authClient.from("user_progress").select("progress,daily").eq("user_id",user.id).maybeSingle();if(generation!==cloudLoadGeneration||authUser?.id!==user.id)return;if(error)throw error;if(data){const localHasPendingChanges=Number(storageGet(LOCAL_CHANGE_KEY)||0)>0;if(localHasPendingChanges){progress=mergeProgressData(data.progress,progress);daily=mergeDailyData(data.daily,daily);progressRevision++;derivedWordSets=null;try{localStorage.setItem(PROGRESS_KEY,JSON.stringify(progress));localStorage.setItem(DAILY_KEY,JSON.stringify(daily))}catch(err){console.warn("Could not cache merged private progress.",err)}cloudSyncPending=true;cloudSyncRevision++;try{await flushCloudSync()}catch(syncErr){console.warn("Local progress retained; cloud sync will retry.",syncErr);toast("پیشرفت محلی حفظ شد؛ همگام‌سازی پس از برقراری اتصال دوباره تلاش می‌شود.")}}else{if(data.progress&&typeof data.progress==="object")progress={...loadProgressDefaults(),...data.progress,words:data.progress.words&&typeof data.progress.words==="object"?data.progress.words:{},days:data.progress.days&&typeof data.progress.days==="object"?data.progress.days:{}};if(data.daily&&typeof data.daily==="object")daily={...loadDailyDefaults(),...data.daily};persistProgress(false,false);try{localStorage.setItem(DAILY_KEY,JSON.stringify(daily));localStorage.removeItem(LOCAL_CHANGE_KEY)}catch(err){console.warn("Could not cache private progress locally.",err)}}}else{if(candidateProgress&&!accountHadLocal){progress=candidateProgress;daily=candidateDaily||loadDailyDefaults();try{localStorage.setItem(PROGRESS_KEY,JSON.stringify(progress));localStorage.setItem(DAILY_KEY,JSON.stringify(daily));localStorage.setItem("wortin.anonymousProgressClaimed",user.id)}catch(err){console.warn("Could not migrate anonymous progress to account.",err)}}cloudSyncPending=true;cloudSyncRevision++;try{await flushCloudSync()}catch(syncErr){console.warn("Initial progress upload failed; local copy retained.",syncErr);toast("پیشرفت روی این دستگاه حفظ شد؛ همگام‌سازی دوباره تلاش می‌شود.")}}migrateProgressKeys(true);renderAll();if(activeView==="daily")renderDaily()}catch(err){console.warn("Could not load private progress.",err);toast("حساب وارد شد؛ همگام‌سازی پیشرفت در دسترس نیست.");renderAll();if(activeView==="daily")renderDaily()}}
function loadProgressDefaults(){return{words:{},sessions:0,reviewCount:0,quizCorrect:0,quizTotal:0,days:{},lastActive:null}}
function loadDailyDefaults(){return{cursor:0,studied:[],days:{},mode:"learn",reviewQueue:[],reviewIndex:0,reviewAnswers:[],reviewCorrect:0,lastCheckpoint:0}}
function showAuthMessage(message,userPanel=false){const el=$(userPanel?"authUserMessage":"authMessage");el.textContent=message;el.classList.add("show")}
function clearAuthMessage(){["authMessage","authUserMessage"].forEach(id=>{const el=$(id);el.textContent="";el.classList.remove("show")})}
function resetPasswordVisibility(){[["authPassword","authPasswordToggle"],["authConfirm","authConfirmToggle"]].forEach(([inputId,buttonId])=>{const input=$(inputId),button=$(buttonId);if(!input||!button)return;input.type="password";button.textContent="نمایش";button.setAttribute("aria-pressed","false");button.setAttribute("aria-label",inputId==="authPassword"?"نمایش رمز عبور":"نمایش تکرار رمز عبور")})}
function togglePasswordVisibility(inputId,buttonId){const input=$(inputId),button=$(buttonId);if(!input||!button)return;const visible=input.type==="password",isConfirm=inputId==="authConfirm";input.type=visible?"text":"password";button.textContent=visible?"پنهان":"نمایش";button.setAttribute("aria-pressed",String(visible));button.setAttribute("aria-label",visible?(isConfirm?"پنهان کردن تکرار رمز عبور":"پنهان کردن رمز عبور"):(isConfirm?"نمایش تکرار رمز عبور":"نمایش رمز عبور"))}
function renderAuthMode(){const signup=authMode==="signup",recovery=authMode==="recovery",updatePassword=authMode==="updatePassword",reset=recovery||updatePassword;$("authTitle").textContent=signup?"ساخت حساب Wortin":recovery?"بازیابی رمز عبور":updatePassword?"تنظیم رمز عبور جدید":"ورود به Wortin";$("authSubtitle").textContent=signup?"حساب بساز تا پیشرفتت بین دستگاه‌ها حفظ شود.":recovery?"لینک بازیابی برای ایمیلت ارسال می‌شود.":updatePassword?"یک رمز عبور جدید و امن انتخاب کن.":"برای همگام‌سازی پیشرفت بین دستگاه‌ها وارد شو.";$("authTabs").hidden=reset;$("authEmailWrap").hidden=updatePassword;$("authEmail").required=!updatePassword;$("authPasswordWrap").hidden=recovery;$("authPassword").required=!recovery;$("authConfirmWrap").hidden=!(signup||updatePassword);$("authConfirm").required=signup||updatePassword;$("authForgot").hidden=signup||reset;$("authPassword").autocomplete=signup||updatePassword?"new-password":"current-password";$("authPassword").minLength=signup||updatePassword?10:1;$("authPassword").maxLength=128;$("authConfirm").minLength=10;$("authConfirm").maxLength=128;$("authLoginTab").classList.toggle("active",!signup);$("authSignupTab").classList.toggle("active",signup);$("authLoginTab").setAttribute("aria-pressed",String(!signup));$("authSignupTab").setAttribute("aria-pressed",String(signup));$("authSubmit").textContent=signup?"ساخت حساب":recovery?"ارسال لینک بازیابی":updatePassword?"ذخیره رمز جدید":"ورود به حساب";$("authHint").textContent=reset?(recovery?"اگر این ایمیل در Wortin ثبت شده باشد، لینک بازیابی برایت ارسال می‌شود.":"رمز عبور جدید باید حداقل ۱۰ نویسه و شامل حروف و عدد باشد."):signup?"از ایمیلی استفاده کن که به آن دسترسی داری. رمز عبور باید حداقل ۱۰ نویسه و شامل حروف و عدد باشد.":"ایمیل و رمز عبورت را وارد کن. برای امنیت، خطاهای ورود جزئیات حساب را فاش نمی‌کنند.";resetPasswordVisibility();clearAuthMessage()}
function renderAuthControls(){const signedIn=!!authUser,recoveryMode=authMode==="updatePassword";$("authGuestPanel").hidden=signedIn&&!recoveryMode;$("authUserPanel").hidden=!signedIn||recoveryMode;$("authUserEmail").textContent=authUser?.email||"";$("authOpenLabel").textContent=signedIn?"حساب من":"ورود / ثبت‌نام";$("authOpen").dataset.signedIn=String(signedIn);$("authSignOutTop").hidden=!signedIn;$("authOpen").title=signedIn?(authUser.email||"حساب کاربری"):"ورود یا ساخت حساب"}
function openAuth(){modalReturnFocus=document.activeElement;document.body.classList.add("modal-open");clearAuthMessage();if(authUser)renderAuthControls();else{authMode="login";renderAuthMode()}$("authOverlay").classList.add("open");$("authOverlay").setAttribute("aria-hidden","false");setModalBackgroundInert(true);setTimeout(()=>$(authUser?"authSignOut":"authEmail").focus(),0)}
async function submitAuth(event){event.preventDefault();if(authBusy)return;clearAuthMessage();if(!authClient){showAuthMessage("سرویس ورود در دسترس نیست. اتصال اینترنت را بررسی و دوباره تلاش کن.");return}const email=$("authEmail").value.trim().toLowerCase(),password=$("authPassword").value,confirm=$("authConfirm").value,signup=authMode==="signup",recovery=authMode==="recovery",updatePassword=authMode==="updatePassword";if(!updatePassword&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){showAuthMessage("یک آدرس ایمیل معتبر وارد کن.");$("authEmail").focus();return}if((signup||updatePassword)&&!isStrongPassword(password)){showAuthMessage("رمز عبور باید حداقل ۱۰ نویسه و شامل حروف و عدد باشد.");$("authPassword").focus();return}if((signup||updatePassword)&&password!==confirm){showAuthMessage("رمز عبور و تکرار آن یکسان نیستند.");$("authConfirm").focus();return}authBusy=true;$("authSubmit").disabled=true;$("authSubmit").setAttribute("aria-busy","true");$("authSubmit").textContent=recovery?"در حال ارسال…":updatePassword?"در حال ذخیره…":signup?"در حال ساخت حساب…":"در حال ورود…";try{if(recovery){const {error}=await authClient.auth.resetPasswordForEmail(email,{redirectTo:AUTH_REDIRECT_URL});if(error)throw error;showAuthMessage("اگر این ایمیل در Wortin ثبت شده باشد، لینک بازیابی برایت ارسال می‌شود.");$("authEmail").value="";return}if(updatePassword){const {error}=await authClient.auth.updateUser({password});if(error)throw error;authMode="login";renderAuthControls();closeModal("authOverlay");toast("رمز عبور با موفقیت تغییر کرد.");return}if(signup){const {data,error}=await authClient.auth.signUp({email,password,options:{emailRedirectTo:AUTH_REDIRECT_URL}});if(error)throw error;if(data.session){await activateAuthSession(data.session);closeModal("authOverlay");toast("حساب ساخته شد و وارد شدی.")}else{showAuthMessage("درخواست ثبت‌نام ارسال شد. صندوق ورودی ایمیلت را بررسی و لینک تأیید را باز کن.")}}else{const {data,error}=await authClient.auth.signInWithPassword({email,password});if(error)throw error;await activateAuthSession(data.session);closeModal("authOverlay");toast("با موفقیت وارد شدی.")}}catch(err){console.warn("Authentication request failed.",err);showAuthMessage(recovery?"درخواست بازیابی ارسال نشد. اتصال اینترنت و تنظیمات ایمیل Supabase را بررسی کن.":updatePassword?"تغییر رمز انجام نشد. لینک بازیابی ممکن است منقضی شده باشد؛ دوباره درخواست بده.":signup?"ساخت حساب انجام نشد. ایمیل را بررسی کن یا کمی بعد دوباره تلاش کن.":"ورود انجام نشد. ایمیل و رمز عبور را بررسی کن یا از گزینهٔ بازیابی رمز استفاده کن.")}finally{authBusy=false;$("authSubmit").disabled=false;$("authSubmit").removeAttribute("aria-busy");$("authSubmit").textContent=authMode==="signup"?"ساخت حساب":authMode==="recovery"?"ارسال لینک بازیابی":authMode==="updatePassword"?"ذخیره رمز جدید":"ورود به حساب"}}
async function signOutWortin(button=$("authSignOut")){if(!authClient)return;const btn=button;btn.disabled=true;let syncFailed=false;try{if(authUser){cloudSyncPending=true;cloudSyncRevision++;clearTimeout(cloudSyncTimer);try{await flushCloudSync({force:true})}catch(syncErr){syncFailed=true;console.warn("Sign-out continued with a locally retained pending sync.",syncErr)}}const {error}=await authClient.auth.signOut();if(error)throw error;closeModal("authOverlay");toast(syncFailed?"خروج انجام شد؛ آخرین تغییرات فعلاً روی این دستگاه حفظ شده‌اند و هنوز همگام نشده‌اند.":"از حساب خارج شدی.")}catch(err){console.warn("Sign out failed.",err);const message="خروج کامل نشد. دوباره تلاش کن.";if(btn.id==="authSignOutTop"){openAuth();showAuthMessage(message,true)}else showAuthMessage(message,true)}finally{btn.disabled=false}}
function dayKey(date=new Date()){return new Date(date).toISOString().slice(0,10)}
function dayWordCount(key=dayKey()){const value=progress.days[key];return typeof value==="number"?value:(Array.isArray(value?.words)?value.words.length:(value?.count||0))}
function recordActivity(wordId){const key=dayKey();let entry=progress.days[key];if(typeof entry==="number")entry={count:entry,words:[]};else if(!entry||typeof entry!=="object"||Array.isArray(entry))entry={count:0,words:[]};entry.count=(entry.count||0)+1;if(!Array.isArray(entry.words))entry.words=[];if(wordId!==undefined&&wordId!==null&&!entry.words.includes(String(wordId)))entry.words.push(String(wordId));progress.days[key]=entry;progress.lastActive=key;saveProgress()}
function wordProgressKey(word){return String(word.progress_key||word.record_code||word.id)}
function mergeWordProgress(current={},legacy={}){const currentTime=Number(current._updatedAt)||0,legacyTime=Number(legacy._updatedAt)||0,latest=legacyTime>currentTime?legacy:current,repetitions=Math.max(0,Number(current.repetitions)||0,Number(legacy.repetitions)||0),interval=Math.max(0,Number(current.interval)||0,Number(legacy.interval)||0),dueValues=[Number(current.due)||0,Number(legacy.due)||0].filter(value=>value>0),easeValues=[Number(current.easeFactor)||2.5,Number(legacy.easeFactor)||2.5];return{...current,...legacy,...latest,saved:!!current.saved||!!legacy.saved,repetitions,interval,seen:Math.max(0,Number(current.seen)||0,Number(legacy.seen)||0),lapses:Math.max(0,Number(current.lapses)||0,Number(legacy.lapses)||0),easeFactor:Math.min(...easeValues),due:dueValues.length?Math.min(...dueValues):0,lastReviewedAt:Math.max(0,Number(current.lastReviewedAt)||0,Number(legacy.lastReviewedAt)||0),_updatedAt:Math.max(currentTime,legacyTime),known:repetitions>=5&&interval>=21}}
function migrateProgressKeys(queueSync=false){if(!Object.keys(progress.words||{}).length)return;let changed=false;for(const word of words){const stable=wordProgressKey(word),legacyKeys=[String(word.id),String(word.record_code||"")];for(const legacy of legacyKeys){if(legacy&&stable!==legacy&&Object.prototype.hasOwnProperty.call(progress.words,legacy)){progress.words[stable]=mergeWordProgress(progress.words[stable]||{},progress.words[legacy]||{});delete progress.words[legacy];changed=true}}}if(changed)persistProgress(false,queueSync)}
function pFor(word){const state=progress.words[wordProgressKey(word)]||progress.words[String(word.id)]||{saved:false,interval:0,repetitions:0,due:0,seen:0,easeFactor:2.5,lapses:0};return{...state,known:Number(state.repetitions)>=5&&Number(state.interval)>=21}}
function statusForProgress(p,now=Date.now()){if(!(Number(p.seen)>0))return"new";const due=Number(p.due)||0;if(!due||due<=now)return"due";return p.known?"mastered":"learning"}
function learningStatus(word,now=Date.now()){return statusForProgress(pFor(word),now)}
function learningStatusLabel(status){return({new:"تازه",learning:"در حال یادگیری",mastered:"مسلط",due:"نیازمند مرور"})[status]||"تازه"}
function isDue(word){const p=pFor(word);return Number(p.seen)>0&&(!Number(p.due)||Number(p.due)<=Date.now())}
function saveWordState(word,patch){const id=wordProgressKey(word);progress.words[id]={...pFor(word),...patch,_updatedAt:Date.now()};progress.reviewCount+=(patch.seen!==undefined?1:0);recordActivity(word.id)}
function getDerivedWordSets(){const minute=Math.floor(Date.now()/60000);if(!derivedWordSets||derivedWordSetsRevision!==progressRevision||derivedWordSets.minute!==minute){if(!Object.keys(progress.words||{}).length){derivedWordSets={known:[],mastered:[],saved:[],due:[],unseen:words,learning:[],minute};derivedWordSetsRevision=progressRevision;return derivedWordSets}const known=[],mastered=[],saved=[],due=[],unseen=[],learning=[],now=Date.now();for(const w of words){const p=pFor(w),status=statusForProgress(p,now);if(p.known)known.push(w);if(status==="mastered")mastered.push(w);if(p.saved)saved.push(w);if(status==="due")due.push(w);if(status==="new")unseen.push(w);if(status==="learning")learning.push(w)}derivedWordSets={known,mastered,saved,due,unseen,learning,minute};derivedWordSetsRevision=progressRevision}return derivedWordSets}
function dueWords(){return getDerivedWordSets().due}
function savedWords(){return getDerivedWordSets().saved}
function knownWords(){return getDerivedWordSets().mastered}
function streak(){let n=0,d=new Date();if(!progress.days[dayKey(d)])d.setUTCDate(d.getUTCDate()-1);while(progress.days[dayKey(d)]){n++;d.setUTCDate(d.getUTCDate()-1)}return n}
function toast(message){$("toast").textContent=message;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2500)}
function setDbStatus(mode,msg){
  const el=$("dbStatus");if(!el)return;
  const label=String(msg||"");
  el.className="connection "+mode;
  el.hidden=false;
  el.querySelector("span").textContent=label||"اتصال به واژگان برقرار نیست";
  el.setAttribute("aria-label","وضعیت اتصال دیتابیس: "+(label||"اتصال برقرار نیست"));
  el.title=label||"اتصال به دیتابیس برقرار نیست";
}
function normaliseWord(w){w=w&&typeof w==="object"&&!Array.isArray(w)?w:{};return{...w,word:String(w.word||""),meaning_fa:String(w.meaning_fa||""),examples_de:Array.isArray(w.examples_de)?w.examples_de:[],extra_examples_de:Array.isArray(w.extra_examples_de)?w.extra_examples_de:[],example_de:String(w.example_de||"")}}
function searchForms(value){const base=String(value??"").normalize("NFKC").replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[\u200c\u200d\u200e\u200f\u0640]/g,"").toLocaleLowerCase("de").replace(/\s+/g," ").trim();if(!base)return[];const expanded=base.replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss");const plain=base.replace(/ä/g,"a").replace(/ö/g,"o").replace(/ü/g,"u").replace(/ß/g,"ss");return[...new Set([base,expanded,plain])]}
function searchMatches(index,query){return searchForms(query).some(term=>index.includes(term))}
function rebuildWordIndexes(){return new Promise(resolve=>{let cursor=0;const byId=new Map(),search=new Map(),chunk=()=>{const end=Math.min(cursor+250,words.length);for(;cursor<end;cursor++){const w=words[cursor],id=String(w.id);byId.set(id,w);search.set(id,searchForms(w.word+" "+w.meaning_fa+" "+w.examples_de.join(" ")+" "+w.extra_examples_de.join(" ")+" "+w.example_de+" "+(w.thematic_group||"")).join(" "))}if(cursor<words.length)setTimeout(chunk,0);else{wordById=byId;wordSearchIndex=search;resolve()}};chunk()})}
function openVocabularyCacheDb(){if(!("indexedDB" in window))return Promise.reject(new Error("IndexedDB unavailable"));if(!window.__wortinCacheDbPromise){window.__wortinCacheDbPromise=new Promise((resolve,reject)=>{const request=indexedDB.open("wortin-cache",1);request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains("cache"))db.createObjectStore("cache")};request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db)};request.onerror=()=>reject(request.error||new Error("IndexedDB open failed"))})}return window.__wortinCacheDbPromise}
function idbRequest(request){return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error("IndexedDB request failed"))})}
async function readVocabularyCache(){
  try{const db=await openVocabularyCacheDb(),tx=db.transaction("cache","readonly"),record=await idbRequest(tx.objectStore("cache").get("vocabulary"));if(record&&record.schemaVersion===5&&Array.isArray(record.items))return record;if(record&&record.version===4&&Array.isArray(record.items))return{schemaVersion:4,manifestVersion:null,rowCount:record.items.length,items:record.items}}
  catch(err){console.warn("IndexedDB vocabulary cache read failed; checking local storage.",err)}
  try{const raw=localStorage.getItem(CACHE_KEY)||localStorage.getItem("wortin.vocabulary.cache.v3")||localStorage.getItem("wortin.vocabulary.cache.v2");if(!raw)return null;const value=JSON.parse(raw);if(Array.isArray(value))return{schemaVersion:3,manifestVersion:null,rowCount:value.length,items:value};if(value&&Array.isArray(value.items))return value}
  catch(err){console.warn("Legacy vocabulary cache is unreadable.",err)}return null
}
async function writeVocabularyCache(items,manifest){
  const record={schemaVersion:5,manifestVersion:manifest.version,rowCount:manifest.row_count,updatedAt:manifest.updated_at,items};
  try{const db=await openVocabularyCacheDb(),tx=db.transaction("cache","readwrite");tx.objectStore("cache").put(record,"vocabulary");await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed"));tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted"))});return true}
  catch(err){console.warn("IndexedDB vocabulary snapshot write failed; using local storage fallback.",err)}
  try{localStorage.setItem(CACHE_KEY,JSON.stringify(record));return true}catch(err){console.warn("Vocabulary snapshot could not be persisted in this browser.",err);return false}
}
async function fetchVocabularyManifest(){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{const response=await fetch(SUPABASE_URL+"/rest/v1/vocabulary_manifest?select=version,row_count,updated_at&singleton=eq.true",{headers:{apikey:SUPABASE_KEY,Accept:"application/json"},cache:"no-store",signal:controller.signal});if(!response.ok)throw new Error("Vocabulary manifest returned "+response.status);const rows=await response.json(),m=Array.isArray(rows)?rows[0]:null;if(!m||!Number.isSafeInteger(Number(m.version))||Number(m.version)<1||!Number.isSafeInteger(Number(m.row_count))||Number(m.row_count)<1||!m.updated_at)throw new Error("Vocabulary manifest is invalid");return{version:Number(m.version),row_count:Number(m.row_count),updated_at:String(m.updated_at)}}
  finally{clearTimeout(timeout)}
}
function showVocabularyLoader(stage,message,percent){
  const overlay=$("vocabularyLoader");if(!overlay)return;
  const labels={checking:"در حال آماده‌سازی",downloading:"در حال بارگذاری واژه‌ها",verifying:"در حال نهایی‌سازی"};
  overlay.hidden=false;overlay.setAttribute("aria-hidden","false");
  $("vocabularyLoaderStage").textContent=labels[stage]||"چند لحظه صبر کنید";
  const value=Math.max(0,Math.min(100,Number(percent)||0));
  $("vocabularyLoaderProgress").style.width=value+"%";
  overlay.dataset.stage=stage;
}
function hideVocabularyLoader(){const overlay=$("vocabularyLoader");if(overlay){overlay.setAttribute("aria-hidden","true");overlay.hidden=true}}
async function fetchWordPage(afterId=0){const params=new URLSearchParams({select:"id,source_number,record_code,progress_key,record_section,word,word_type,meaning_fa,example_de,examples_de,extra_examples_de,case_info,preposition,pdf_page,thematic_group,equivalent",order:"id.asc",limit:"1000",id:"gt."+String(afterId)});let lastError;for(let attempt=0;attempt<3;attempt++){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);try{const res=await fetch(SUPABASE_URL+"/rest/v1/vocabulary?"+params.toString(),{headers:{apikey:SUPABASE_KEY},signal:controller.signal});if(!res.ok){const error=new Error("Supabase returned "+res.status);error.status=res.status;throw error}const data=await res.json();if(!Array.isArray(data))throw new Error("Supabase returned an invalid vocabulary page");return data}catch(err){lastError=err;const retryable=!Number.isFinite(err.status)||err.status===429||err.status>=500;if(!retryable||attempt===2)break;await new Promise(resolve=>setTimeout(resolve,300*Math.pow(2,attempt)))}finally{clearTimeout(timeout)}}throw lastError||new Error("Vocabulary page request failed")}
async function fetchCompleteVocabulary(manifest,onProgress){
  const fresh=[];let afterId=0,pageCount=0;const maxPages=Math.min(100,Math.ceil(manifest.row_count/1000)+1);
  while(pageCount<maxPages){const page=await fetchWordPage(afterId);if(!page.length)break;fresh.push(...page);const nextId=Number(page[page.length-1].id);if(!Number.isSafeInteger(nextId)||nextId<=afterId)throw new Error("Vocabulary pagination cursor did not advance");afterId=nextId;pageCount++;onProgress?.(Math.min(88,20+Math.floor(fresh.length/manifest.row_count*68)),fresh.length,manifest.row_count);if(page.length<1000)break}
  if(fresh.length!==manifest.row_count)throw new Error("Vocabulary snapshot incomplete: expected "+manifest.row_count+", received "+fresh.length);
  const ids=new Set();for(const row of fresh){const id=String(row.id);if(!id||ids.has(id))throw new Error("Vocabulary snapshot contains duplicate record IDs");ids.add(id)}
  const normalized=fresh.map(normaliseWord).filter(word=>word.word);if(normalized.length!==manifest.row_count)throw new Error("Vocabulary snapshot contains invalid word records");return normalized
}
function readManifestCheck(){
  try{
    const value=JSON.parse(localStorage.getItem(MANIFEST_CHECK_KEY)||"null");
    const version=Number(value?.version),rowCount=Number(value?.rowCount),checkedAt=Number(value?.checkedAt);
    if(!Number.isSafeInteger(version)||version<1||!Number.isSafeInteger(rowCount)||rowCount<1||!Number.isSafeInteger(checkedAt)||checkedAt<1)return null;
    return{version,rowCount,checkedAt};
  }catch{return null}
}
function writeManifestCheck(manifest){
  try{localStorage.setItem(MANIFEST_CHECK_KEY,JSON.stringify({version:manifest.version,rowCount:manifest.row_count,checkedAt:Date.now()}));return true}
  catch(err){console.warn("Vocabulary manifest check timestamp could not be stored.",err);return false}
}
function isManifestCheckFresh(check,record,now=Date.now()){
  if(!check||!record||record.schemaVersion!==5)return false;
  if(Number(record.manifestVersion)!==check.version||Number(record.rowCount)!==check.rowCount)return false;
  const age=now-check.checkedAt;
  return age>=0&&age<MANIFEST_CHECK_TTL_MS;
}
function scheduleManifestCheck(delay=MANIFEST_CHECK_TTL_MS){
  clearTimeout(manifestCheckTimer);
  manifestCheckTimer=setTimeout(()=>{
    manifestCheckTimer=null;
    if(document.visibilityState!=="visible")return;
    refreshVocabularyVersion({force:true}).catch(err=>console.warn("Scheduled vocabulary version check failed.",err));
  },Math.max(1000,delay));
}
async function synchronizeVocabulary(manifest,{firstLoad=false}={}){
  const showLoader=firstLoad&&words.length===0;
  let fresh=null,stableManifest=null,targetManifest=manifest;
  for(let attempt=0;attempt<2;attempt++){
    fresh=await fetchCompleteVocabulary(targetManifest,(percent,loaded,total)=>{
      const progressLabel=faNum(loaded)+" از "+faNum(total)+" واژه";
      if(showLoader)showVocabularyLoader("downloading",progressLabel+" دریافت شد",percent);
      else setDbStatus("loading","دریافت نسخهٔ جدید · "+progressLabel);
    });
    if(showLoader)showVocabularyLoader("verifying","در حال بررسی یکپارچگی و آخرین تغییرات دیتابیس",93);
    else setDbStatus("loading","بررسی یکپارچگی نسخهٔ جدید");
    const latest=await fetchVocabularyManifest();
    if(latest.version===targetManifest.version&&latest.row_count===targetManifest.row_count){stableManifest=latest;break}
    if(attempt===1)throw new Error("Vocabulary changed repeatedly during synchronization");
    targetManifest=latest;
  }
  if(!stableManifest||!fresh)throw new Error("Vocabulary snapshot could not be verified");
  const record={schemaVersion:5,manifestVersion:stableManifest.version,rowCount:stableManifest.row_count,updatedAt:stableManifest.updated_at,items:fresh};
  if(showLoader)showVocabularyLoader("verifying","نسخهٔ کامل تأیید شد؛ در حال ذخیره‌سازی امن",97);
  const persisted=await writeVocabularyCache(fresh,stableManifest);
  const previousWords=words,previousRecord=activeVocabularyRecord;
  vocabularyLoading=true;
  words=fresh;
  try{
    await rebuildWordIndexes();
    migrateProgressKeys();
  }catch(err){
    words=previousWords;
    activeVocabularyRecord=previousRecord;
    vocabularyLoading=false;
    await rebuildWordIndexes();
    throw err;
  }
  activeVocabularyRecord=record;
  writeManifestCheck(stableManifest);
  vocabularyLoading=false;
  document.documentElement.dataset.vocabularySyncState="updated";
  renderAll();
  resumeStudyViewAfterVocabularyLoad();
  setDbStatus("ok","نسخهٔ "+faNum(stableManifest.version)+" · "+faNum(words.length)+" واژه");
  if(showLoader){
    showVocabularyLoader("verifying","واژگان آمادهٔ یادگیری هستند",100);
    setTimeout(hideVocabularyLoader,420);
  }else hideVocabularyLoader();
  if(!persisted)console.warn("Vocabulary is available for this session but could not be persisted locally.");
  scheduleManifestCheck();
  return true;
}
async function refreshVocabularyVersion({force=false,firstLoad=false}={}){
  if(vocabularySyncInProgress)return false;
  const check=readManifestCheck();
  if(!force&&navigator.onLine!==false&&isManifestCheckFresh(check,activeVocabularyRecord)){
    const age=Math.max(0,Math.floor((Date.now()-check.checkedAt)/60000));
    document.documentElement.dataset.vocabularySyncState="current";
    setDbStatus("ok","نسخهٔ "+faNum(check.version)+" · بررسی "+(age?faNum(age)+" دقیقه پیش":"لحظاتی پیش"));
    scheduleManifestCheck(Math.max(1000,MANIFEST_CHECK_TTL_MS-(Date.now()-check.checkedAt)));
    return true;
  }
  if(navigator.onLine===false){
    vocabularyLoading=words.length===0;
    document.documentElement.dataset.vocabularySyncState=words.length?"offline":"error";
    setDbStatus(words.length?"offline":"error",words.length?"اتصال قطع است · نسخهٔ ذخیره‌شده":"اتصال قطع است · دریافت اولیه ناموفق");
    hideVocabularyLoader();
    if(!words.length){$("statTotal").textContent="—";$("wordList").innerHTML='<div class="empty">اتصال به دیتابیس برقرار نیست و نسخه‌ای از واژگان روی این دستگاه وجود ندارد.</div>'}
    return false;
  }
  vocabularySyncInProgress=true;
  document.documentElement.dataset.vocabularySyncState=words.length?"checking":"checking";
  setDbStatus("loading",words.length?"در حال بررسی کد نسخهٔ دیتابیس":"در حال دریافت مشخصات نسخهٔ واژگان");
  if(firstLoad)showVocabularyLoader("checking","در حال اتصال امن به فهرست واژگان",8);
  try{
    const manifest=await fetchVocabularyManifest();
    if(activeVocabularyRecord?.schemaVersion===5&&Number(activeVocabularyRecord.manifestVersion)===manifest.version&&Number(activeVocabularyRecord.rowCount)===manifest.row_count){
      writeManifestCheck(manifest);
      document.documentElement.dataset.vocabularySyncState="current";
      setDbStatus("ok","نسخهٔ "+faNum(manifest.version)+" · "+faNum(manifest.row_count)+" واژه");
      hideVocabularyLoader();
      scheduleManifestCheck();
      return true;
    }
    await synchronizeVocabulary(manifest,{firstLoad});
    return true;
  }catch(err){
    vocabularyLoading=words.length===0;
    if(words.length){
      document.documentElement.dataset.vocabularySyncState="offline";
      setDbStatus("offline","اتصال ناموفق · استفاده از نسخهٔ ذخیره‌شده");
      hideVocabularyLoader();
      console.warn("Vocabulary version check/update failed; retaining the last valid local snapshot.",err);
    }else{
      document.documentElement.dataset.vocabularySyncState="error";
      setDbStatus("error","اتصال ناموفق · واژگان دریافت نشد");
      hideVocabularyLoader();
      $("statTotal").textContent="—";
      $("wordList").innerHTML='<div class="empty">دریافت واژگان ناموفق بود. اتصال اینترنت را بررسی و دوباره تلاش کن.</div>';
      console.error("Initial vocabulary synchronization failed.",err);
    }
    scheduleManifestCheck(60000);
    return false;
  }finally{vocabularySyncInProgress=false}
}
async function loadWords(){
  document.documentElement.dataset.vocabularySyncState="checking";
  vocabularyLoading=true;
  const cachedRecord=await readVocabularyCache();
  const cachedItems=Array.isArray(cachedRecord?.items)?cachedRecord.items:[];
  const cachedWords=cachedItems.map(normaliseWord).filter(word=>word.word);
  const hasCache=cachedWords.length>0;
  activeVocabularyRecord=hasCache?cachedRecord:null;
  if(hasCache){
    words=cachedWords;
    await rebuildWordIndexes();
    migrateProgressKeys();
    renderAll();
    resumeStudyViewAfterVocabularyLoad();
    vocabularyLoading=false;
    hideVocabularyLoader();
    const check=readManifestCheck();
    if(navigator.onLine===false){
      document.documentElement.dataset.vocabularySyncState="offline";
      setDbStatus("offline","اتصال قطع است · نسخهٔ ذخیره‌شده");
      return;
    }
    if(isManifestCheckFresh(check,cachedRecord)){
      const age=Math.max(0,Math.floor((Date.now()-check.checkedAt)/60000));
      document.documentElement.dataset.vocabularySyncState="current";
      setDbStatus("ok","نسخهٔ "+faNum(check.version)+" · بررسی "+(age?faNum(age)+" دقیقه پیش":"لحظاتی پیش"));
      scheduleManifestCheck(Math.max(1000,MANIFEST_CHECK_TTL_MS-(Date.now()-check.checkedAt)));
      return;
    }
    setDbStatus("loading","در حال بررسی کد نسخهٔ دیتابیس");
    await refreshVocabularyVersion({force:true});
    return;
  }
  showVocabularyLoader("checking","در حال اتصال امن به فهرست واژگان",8);
  setDbStatus("loading","دریافت اولیهٔ واژگان");
  await refreshVocabularyVersion({force:true,firstLoad:true});
}

function renderAll(){$("statTotal").textContent=faNum(words.length);$("dictCount").textContent=faNum(words.length)+" واژه";renderHomeEmptyState();renderStats();if(activeView==="dictionary")renderDictionary();if(activeView==="review")renderSaved();if(activeView==="daily")renderDaily()}
function renderHomeEmptyState(){const hasDailyProgress=Array.isArray(daily.studied)&&daily.studied.length>0,hasRecordedActivity=Object.values(progress.days||{}).some(entry=>Number(entry?.count||entry)>0),hasProgress=Number(progress.sessions)>0||Number(progress.reviewCount)>0||knownWords().length>0||hasDailyProgress||hasRecordedActivity;$("homeEmptyState").hidden=!words.length||hasProgress}
function renderStats(){if(!words.length)return;const sets=getDerivedWordSets(),known=sets.mastered.length,due=sets.due.length,saved=sets.saved.length,st=streak(),total=words.length,pct=Math.round(known/Math.max(total,1)*100),accuracy=progress.quizTotal?Math.round(progress.quizCorrect/progress.quizTotal*100):null,learning=sets.learning.length,unseen=sets.unseen.length;$("statKnown").textContent=faNum(known);$("knownPercent").textContent=pct+"%";$("statDue").textContent=faNum(due);if($("homeDueCount"))$("homeDueCount").textContent=faNum(due);if($("homeStreak"))$("homeStreak").textContent=faNum(st);if($("homeSavedCount"))$("homeSavedCount").textContent=faNum(saved);if($("homeKnownSummary"))$("homeKnownSummary").textContent=faNum(known)+" از "+faNum(total)+" واژه مسلط‌شده";$("statSessions").textContent=faNum(progress.sessions);$("dueNav").textContent=faNum(due);$("savedNav").textContent=faNum(saved);$("savedTotal").textContent=faNum(saved);$("reviewTotal").textContent=faNum(due);$("reviewKnown").textContent=faNum(known);$("reviewSessions").textContent=faNum(progress.sessions);$("progressMastery").textContent=pct+"%";$("progressAccuracy").textContent=accuracy===null?"—":accuracy+"%";$("progressReviews").textContent=faNum(progress.reviewCount);$("progressStreak").textContent=faNum(st);$("masteryBar").style.width=pct+"%";$("masteryCaption").textContent=faNum(pct)+"٪";$("statsHeroKnown").textContent=faNum(known);$("statsHeroSessions").textContent=faNum(progress.sessions);$("statsOrbKnown").textContent=faNum(known);$("statsOrbStreak").textContent=faNum(st);$("statsOrbPercent").textContent=faNum(pct)+"٪";$("statsHeroProgressFill").style.width=pct+"%";$("statsHeroProgressFill").parentElement.setAttribute("aria-valuenow",String(pct));$("metricMasteryRing").style.setProperty("--metric-pct",pct+"%");$("metricQuizCount").textContent=faNum(progress.quizTotal)+" پاسخ";$("metricSessionCount").textContent=faNum(progress.sessions)+" جلسه";$("masteryDonut").style.setProperty("--donut-pct",pct+"%");$("masteryDonut").style.setProperty("--donut-learning-pct",Math.round(learning/Math.max(total,1)*100)+"%");$("masteryDonut").style.setProperty("--donut-due-pct",Math.round(due/Math.max(total,1)*100)+"%");$("masteryDonutValue").textContent=faNum(pct)+"٪";$("donutKnown").textContent=faNum(known);$("donutLearning").textContent=faNum(learning);$("donutDue").textContent=faNum(due);$("donutUnseen").textContent=faNum(unseen);$("donutTotal").textContent=faNum(total);if(activeView==="stats")renderTypeStats();renderWeekChart();renderGoal()}

function renderWeekChart(){
  const el=$("weekChart");if(!el)return;
  const labels=["ش","ی","د","س","چ","پ","ج"],today=new Date(),items=[];
  for(let i=6;i>=0;i--){const d=new Date(today);d.setUTCDate(d.getUTCDate()-i);items.push({label:labels[(d.getUTCDay()+1)%7],value:dayWordCount(dayKey(d))})}
  const width=700,height=230,left=48,right=16,top=18,bottom=34,graphW=width-left-right,graphH=height-top-bottom;
  const maxValue=Math.max(1,...items.map(item=>item.value)),max=Math.max(4,Math.ceil(maxValue/4)*4);
  const x=i=>left+graphW*i/6,y=value=>top+graphH*(1-value/max);
  const ticks=[max,max*.75,max*.5,max*.25,0];
  let markup="<defs><linearGradient id=\"dhChartGradient\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0%\" stop-color=\"var(--dh-primary)\" stop-opacity=\".24\"/><stop offset=\"100%\" stop-color=\"var(--dh-primary)\" stop-opacity=\"0\"/></linearGradient></defs>";
  ticks.forEach(tick=>{const yy=y(tick);markup+='<line class="dh-grid-line" x1="'+left+'" x2="'+(width-right)+'" y1="'+yy+'" y2="'+yy+'"/><text class="dh-tick" x="'+(left-9)+'" y="'+(yy+4)+'" text-anchor="end">'+faNum(Math.round(tick))+'</text>'});
  let line="M"+x(0)+","+y(items[0].value);
  for(let i=1;i<items.length;i++){const mid=(x(i-1)+x(i))/2;line+=" C"+mid+","+y(items[i-1].value)+" "+mid+","+y(items[i].value)+" "+x(i)+","+y(items[i].value)}
  const area=line+" L"+x(6)+","+y(0)+" L"+x(0)+","+y(0)+" Z";
  markup+='<path d="'+area+'" fill="url(#dhChartGradient)"/><path class="dh-line" d="'+line+'"/>';
  items.forEach((item,i)=>{markup+='<circle class="dh-point '+(i===6?"dh-point-current":"")+'" cx="'+x(i)+'" cy="'+y(item.value)+'" r="'+(i===6?6:4.5)+'"/><text class="dh-day" x="'+x(i)+'" y="'+(height-8)+'" text-anchor="middle">'+item.label+'</text>'});
  const current=items[6],pillY=Math.max(2,y(current.value)-31),pillX=Math.max(left,Math.min(width-right-52,x(6)-48));
  markup+='<rect class="dh-value-pill" x="'+pillX+'" y="'+pillY+'" width="50" height="23" rx="8"/><text class="dh-value-text" x="'+(pillX+25)+'" y="'+(pillY+16)+'" text-anchor="middle">'+faNum(current.value)+'</text>';
  el.setAttribute("viewBox","0 0 "+width+" "+height);el.innerHTML=markup;
}
function renderGoal(){const count=dayWordCount(dayKey()),pct=Math.min(100,Math.round(count/10*100));if($("goalRing"))$("goalRing").style.setProperty("--progress",pct+"%");if($("goalPercent"))$("goalPercent").textContent=faNum(pct)+"٪";if($("goalBar"))$("goalBar").style.width=pct+"%";if($("goalCount"))$("goalCount").textContent=faNum(Math.min(count,10))+" از ۱۰ واژه"}
function typeCounts(){const a={};for(const w of words){const k=String(w.word_type||"نوع نامشخص");a[k]=(a[k]||0)+1}return a}
function renderTypeStats(){const a=typeCounts(),sum=Math.max(words.length,1),colors={Nomen:"var(--stats-lilac)",Verb:"var(--stats-mint)",Adjektiv:"var(--stats-blue)",Adverb:"var(--stats-cyan)",Präposition:"var(--stats-mint)",Konjunktion:"var(--stats-peach)",Pronomen:"var(--stats-blue)",Determinativ:"var(--stats-peach)",Partikel:"var(--stats-peach)",Interjektion:"var(--stats-mint)",Numerale:"var(--stats-cyan)",Wortgruppe:"var(--stats-lilac)",Wortbildungselement:"var(--stats-peach)",Verbpartikel:"var(--stats-mint)",Operator:"var(--stats-blue)",Abkürzung:"var(--muted)"};$("typeStats").innerHTML=Object.keys(a).sort((x,y)=>a[y]-a[x]).map(k=>'<div class="stats-type-row"><div class="stats-type-row-head"><span>'+safe(typeLabel(k))+'</span><span>'+faNum(a[k])+' <b>'+Math.round(a[k]/sum*100)+'٪</b></span></div><div class="stats-type-track"><span style="width:'+a[k]/sum*100+'%;background:'+(colors[k.split(" / ")[0]]||"var(--stats-blue)")+'"></span></div></div>').join("");$("heatmap").innerHTML=Array.from({length:98},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(97-i));const raw=dayWordCount(dayKey(d)),n=Number.isFinite(Number(raw))?Math.max(0,Math.min(1000000,Math.trunc(Number(raw)))):0,l=n===0?0:n<3?1:n<6?2:n<10?3:4,day=safe(dayKey(d));return'<i class="heat-cell l'+l+'" title="'+day+': '+n+' واژه" aria-label="'+day+': '+n+' واژه"></i>'}).join("");const days=Array.from({length:98},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(97-i));return dayWordCount(dayKey(d))});$("statsActiveDays").textContent=faNum(days.filter(n=>n>0).length)+" روز فعال";renderStatsWeekChart();const weekTotal=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(6-i));return dayWordCount(dayKey(d))}).reduce((a,b)=>a+b,0);$("statsWeekTotal").textContent="مجموع این هفته: "+faNum(weekTotal)+" واژه";const today=dayWordCount(),known=knownWords().length;$("statsInsightTitle").textContent=known===words.length?"دایره‌ی واژگانت کامل شده؛ فوق‌العاده است.":today>=10?"هدف امروزت را پشت سر گذاشتی.":"استمرار از سرعت مهم‌تر است.";$("statsInsightText").textContent=known===words.length?"همین روند مرور را حفظ کن تا واژه‌ها در حافظه بمانند.":today>=10?"امروز "+faNum(today)+" واژه ثبت کرده‌ای. اگر انرژی داری، مرور را ادامه بده؛ در غیر این صورت استراحت هم بخشی از یادگیری است.":"امروز "+faNum(today)+" واژه ثبت کرده‌ای. یک تمرین کوتاه می‌تواند به حفظ روندت کمک کند."}
function renderStatsWeekChart(){const labels=["ش","ی","د","س","چ","پ","ج"],today=new Date(),items=[];let max=1;for(let i=6;i>=0;i--){const d=new Date(today);d.setUTCDate(d.getUTCDate()-i);const v=dayWordCount(dayKey(d));items.push({label:labels[(d.getUTCDay()+1)%7],v,today:i===0});max=Math.max(max,v)}$("statsWeekChart").innerHTML=items.map((x,i)=>'<div class="stats-week-day" style="--bar-delay:'+i*65+'ms"><div class="stats-bar-value">'+faNum(x.v)+'</div><div class="stats-bar-track"><span class="'+(x.today?'today':'')+'" style="--bar-height:'+Math.max(x.v?5:2,x.v/max*100)+'%"></span></div><span class="'+(x.today?'today-label':'')+'">'+x.label+'</span></div>').join("")}
function firstExample(w){return w.examples_de[0]||w.example_de||w.extra_examples_de[0]||""}
function caseTokenHtml(value){
 const labels={Nominativ:"Nominativ",Akkusativ:"Akkusativ",Dativ:"Dativ",Genitiv:"Genitiv"};
 return safe(value).replace(/\b(Nominativ|Akkusativ|Dativ|Genitiv)\b/gi,match=>'<span class="case-token case-'+match.toLowerCase()+'">'+(labels[match[0].toUpperCase()+match.slice(1).toLowerCase()]||match)+'</span>')
 .replace(/\b(Nom\.?|Akk\.?|Dat\.?|Gen\.?)\b/gi,match=>{const key=match.toLowerCase().startsWith("nom")?"nominativ":match.toLowerCase().startsWith("akk")?"akkusativ":match.toLowerCase().startsWith("dat")?"dativ":"genitiv";return '<span class="case-token case-'+key+'">'+match+'</span>'})
}
function wordGrammarHtml(w){
 const kasus=String(w?.case_info??"").trim(),prep=String(w?.preposition??"").trim();
 if(!kasus&&!prep)return"";
 const caseRows=kasus.split(/[;；؛]+/).map(x=>x.trim()).filter(Boolean).map((value,i)=>'<div class="grammar-detail-row"><span class="grammar-row-index">'+faNum(i+1)+'</span><p>'+caseTokenHtml(value)+'</p></div>').join("");
 const prepHtml=prep?'<div class="grammar-preposition"><span class="grammar-label">حرف اضافه و حالت وابسته</span><p lang="de" dir="auto">'+caseTokenHtml(prep)+'</p></div>':"";
 return '<div class="word-grammar-meta" aria-label="اطلاعات دستوری">'+(kasus?'<section class="grammar-case-block"><div class="grammar-label">حالت دستوری · Kasus</div><div class="grammar-detail-list">'+caseRows+'</div></section>':"")+prepHtml+'</div>'
}
function highlightGermanArticles(value){
 return safe(value).replace(/\b(der|die|das)\b/gi,match=>'<span class="article-token article-'+match.toLowerCase()+'">'+match+'</span>')
}
function dailyMeaningHtml(value){
 const parts=String(value||"معنی فارسی ثبت نشده است.").split(/[؛;]+/).map(x=>x.trim()).filter(Boolean);
 if(parts.length<2)return '<div class="daily-word-meaning">'+safe(parts[0]||"معنی فارسی ثبت نشده است.")+'</div>';
 return '<ul class="daily-meaning-parts">'+parts.map(part=>'<li>'+safe(part)+'</li>').join("")+'</ul>'
}
function dailyWordTitleHtml(value){
 const word=String(value||"");
 const match=word.match(/^(der|die|das)(\s+)(.*)$/i);
 if(!match)return safe(word);
 return '<span class="article-token article-'+match[1].toLowerCase()+'">'+match[1]+'</span>'+safe(match[2]+match[3])
}

const TYPE_LABELS={Nomen:"اسم",Verb:"فعل",Adjektiv:"صفت",Adverb:"قید",Präposition:"حرف اضافه",Konjunktion:"حرف ربط",Pronomen:"ضمیر",Determinativ:"تعیین‌گر",Partikel:"ذرهٔ دستوری",Interjektion:"واژهٔ ندایی",Numerale:"عددواژه",Wortgruppe:"عبارت / گروه واژگانی",Wortbildungselement:"جزء واژه‌سازی",Verbpartikel:"جزء فعلی جداشدنی",Operator:"عملگر ریاضی",Abkürzung:"مخفف"};
function typeLabel(t){return String(t||"").split(" / ").map(part=>TYPE_LABELS[part]||part||"نوع نامشخص").join(" / ")}
function typeClass(t){const key=String(t||"").split(" / ")[0];const classes={Nomen:"tag-nomen",Verb:"tag-verb",Adjektiv:"tag-adjective",Adverb:"tag-adverb",Präposition:"tag-preposition",Konjunktion:"tag-conjunction",Pronomen:"tag-pronomen",Determinativ:"tag-determinativ",Partikel:"tag-partikel",Interjektion:"tag-interjektion",Numerale:"tag-numerale",Wortgruppe:"tag-wordgroup",Wortbildungselement:"tag-wordformation",Verbpartikel:"tag-verbpartikel",Operator:"tag-operator",Abkürzung:"tag-abbreviation"};return classes[key]||"tag-other"}
function filteredWords(){const q=($("dictSearch")?.value||"").trim();const type=$("typeFilter")?.value||"all",g=$("groupFilter")?.value||"all";return words.filter(w=>{const p=pFor(w),hay=wordSearchIndex.get(String(w.id))||"";return(!q||searchMatches(hay,q))&&(type==="all"||String(w.word_type||"").split(" / ").includes(type))&&(g==="all"||(g==="saved"&&p.saved)||(g==="known"&&p.known)||(g==="due"&&isDue(w)))})}
function rowHtml(w){const p=pFor(w),ex=firstExample(w),status=learningStatus(w);return'<div class="word-row" data-word-id="'+safe(w.id)+'"><button class="word-main" type="button" aria-label="نمایش جزئیات واژه '+safe(w.word)+'"><span class="word-title">'+safe(w.word)+'</span><span class="word-type">'+safe(typeLabel(w.word_type))+(w.record_section==="G"?' · گروه موضوعی':'')+'</span><span class="word-status status-'+status+'">'+learningStatusLabel(status)+'</span></button><div class="word-meaning">'+safe(w.meaning_fa||"—")+'</div><div class="word-example">'+safe(ex||"—")+'</div><div class="word-actions"><span class="tag '+typeClass(w.word_type)+'">'+safe(typeLabel(w.word_type))+'</span><button class="mini-button '+(p.saved?"saved":"")+'" data-save-id="'+safe(w.id)+'" aria-label="'+(p.saved?"حذف از واژه‌های نشان‌شده":"نشان کردن واژه")+' '+safe(w.word)+'">'+svg("bookmark")+'</button></div></div>'}
function renderDictionary(){const filtered=filteredWords(),pageSize=30;dictPage=Math.min(dictPage,Math.max(0,Math.ceil(filtered.length/pageSize)-1));const start=dictPage*pageSize,page=filtered.slice(start,start+pageSize);$("wordList").innerHTML=page.length?page.map(rowHtml).join(""):'<div class="empty">واژه‌ای با این مشخصات پیدا نشد.</div>';$("listCount").textContent=filtered.length?faNum(start+1)+" تا "+faNum(Math.min(start+pageSize,filtered.length))+" از "+faNum(filtered.length)+" واژه":"۰ نتیجه";$("prevPage").disabled=dictPage===0;$("nextPage").disabled=start+pageSize>=filtered.length}
function renderSaved(){const s=savedWords();savedPage=Math.max(0,Math.min(savedPage,Math.max(0,Math.ceil(s.length/SAVED_PAGE_SIZE)-1)));const start=savedPage*SAVED_PAGE_SIZE,page=s.slice(start,start+SAVED_PAGE_SIZE);const rows=page.map(rowHtml).join("");const controls=s.length>SAVED_PAGE_SIZE?'<div class="saved-pagination" aria-label="صفحه‌بندی واژه‌های نشان‌شده"><button type="button" class="btn-secondary" data-saved-page="prev" '+(savedPage===0?"disabled":"")+'>قبلی</button><span>'+faNum(start+1)+' تا '+faNum(Math.min(start+SAVED_PAGE_SIZE,s.length))+' از '+faNum(s.length)+'</span><button type="button" class="btn-secondary" data-saved-page="next" '+(start+SAVED_PAGE_SIZE>=s.length?"disabled":"")+'>بعدی</button></div>':"";$("savedList").innerHTML=s.length?rows+controls:'<div class="empty">هنوز واژه‌ای نشان نکرده‌ای. از واژه‌نامه روی نماد نشانک بزن.</div>'}
function openDetail(w){if(!w)return;if(!document.querySelector(".detail-overlay.open,.command-overlay.open,.auth-overlay.open"))modalReturnFocus=document.activeElement;const p=pFor(w),examples=[...w.examples_de,...w.extra_examples_de];if(!examples.length&&w.example_de)examples.push(w.example_de);const meta=[];if(w.case_info)meta.push("حالت: "+w.case_info);if(w.preposition)meta.push("حرف اضافه: "+w.preposition);if(w.thematic_group)meta.push("گروه: "+w.thematic_group);if(w.pdf_page)meta.push("صفحه‌ی منبع: "+w.pdf_page);if(w.equivalent)meta.push("معادل: "+w.equivalent);$("detailModal").innerHTML='<div class="modal-top"><span class="tag '+typeClass(w.word_type)+'">'+safe(typeLabel(w.word_type))+'</span><span class="word-status status-'+learningStatus(w)+'">'+learningStatusLabel(learningStatus(w))+'</span><button class="icon-button" id="closeDetail" aria-label="بستن">'+svg("close")+'</button></div><div class="modal-word">'+safe(w.word)+'</div><div class="modal-meaning">'+safe(w.meaning_fa||"معنی ثبت نشده")+'</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-secondary" id="speakWord">'+svg("volume")+' تلفظ آلمانی</button><button class="btn-secondary" id="toggleSavedDetail">'+svg("bookmark")+(p.saved?"حذف از نشان‌شده‌ها":"ذخیره‌ی واژه")+'</button><button class="btn-primary" id="practiceDetail">'+svg("bolt")+' تمرین این واژه</button></div>'+(examples.length?'<div class="modal-label">جمله‌های نمونه</div>'+examples.map(ex=>'<div class="modal-example">'+safe(ex)+'</div>').join(""):'<div class="modal-label">برای این واژه مثال ثبت نشده است.</div>')+(meta.length?'<div class="modal-meta">'+meta.map(m=>'<span>'+safe(m)+'</span>').join("")+'</div>':'');$("detailOverlay").classList.add("open");$("detailOverlay").setAttribute("aria-hidden","false");setModalBackgroundInert(true);$("closeDetail").onclick=()=>closeModal("detailOverlay");setTimeout(()=>$("closeDetail")?.focus(),0);$("speakWord").onclick=()=>speak(w);$("toggleSavedDetail").onclick=()=>{toggleSaved(w);openDetail(w)};$("practiceDetail").onclick=()=>{closeModal("detailOverlay");startSession("flash",[w])}}
function pronunciationText(entry){
  const isWord=entry&&typeof entry==="object";
  const type=String(isWord?entry.word_type||"": "");
  let phrase=String(isWord?entry.word||"":entry||"").trim();
  if(!phrase)return"";
  const isVerb=type.split(/\s*\/\s*/).includes("Verb");
  const isNoun=type.split(/\s*\/\s*/).includes("Nomen");
  if(isVerb){
    const prefixed=phrase.match(/\(([\p{L}]+-)\)([\p{L}]+)/u);
    if(prefixed){
      phrase=prefixed[1].slice(0,-1)+prefixed[2];
    }else{
      phrase=phrase.split(",")[0].trim();
      if(/^\(sich\)\s*/i.test(phrase)){
        phrase=phrase.replace(/^\(sich\)\s*/i,"sich ");
      }else if(/^\((?:hinunter|herunter|hinauf|herauf|rauf|runter)\)\s+/i.test(phrase)){
        phrase=phrase.replace(/^\([^)]*\)\s*/,"");
      }else{
        phrase=phrase.replace(/\s*\([^)]*\)\s*/g," ").trim();
      }
      phrase=phrase.split("/")[0].trim();
    }
  }else if(isNoun){
    phrase=phrase.split(/[,;→=]/u)[0].trim();
    phrase=phrase.replace(/\s*\([^)]*\)\s*/g," ").trim();
  }else{
    phrase=phrase.split(/\s*(?:;|→|=)\s*/u)[0].trim();
  }
  return phrase.replace(/\|/g,"").replace(/[,:;=→]+/g," ").replace(/\s+/g," ").trim();
}
function speak(entry){
  if(!("speechSynthesis"in window)){toast("قابلیت تلفظ در این مرورگر پشتیبانی نمی‌شود.");return}
  const text=pronunciationText(entry);
  if(!text)return;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  u.lang="de-DE";u.rate=.84;speechSynthesis.speak(u);
}
function toggleSaved(w){const p=pFor(w),key=wordProgressKey(w);progress.words[key]={...p,saved:!p.saved,_updatedAt:Date.now()};persistProgress();renderStats();renderDictionary();renderSaved();toast(!p.saved?"به واژه‌های نشان‌شده اضافه شد.":"از واژه‌های نشان‌شده حذف شد.")}

function loadDaily(){const base={cursor:0,studied:[],days:{},mode:"learn",reviewQueue:[],reviewIndex:0,reviewAnswers:[],reviewCorrect:0,lastCheckpoint:0};try{const saved=JSON.parse(localStorage.getItem(DAILY_KEY)||"null");if(!saved||typeof saved!=="object")return base;return{...base,...saved,cursor:Number.isInteger(saved.cursor)&&saved.cursor>=0?saved.cursor:0,studied:Array.isArray(saved.studied)?saved.studied.map(String):[],days:saved.days&&typeof saved.days==="object"?saved.days:{},reviewQueue:Array.isArray(saved.reviewQueue)?saved.reviewQueue:[],reviewAnswers:Array.isArray(saved.reviewAnswers)?saved.reviewAnswers:[]}}catch{return base}}
function saveDaily(){try{localStorage.setItem(DAILY_KEY,JSON.stringify(daily))}catch(err){console.warn("Could not persist daily-learning state",err)}markLocalProgressDirty();queueCloudSync()}
function shuffleItems(items){const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy}
function dailyTodayCount(){const today=daily.days[dayKey()];return Array.isArray(today)?today.length:0}
function buildDailyReviewQueue(studiedIds,wordById,allWords,limit=10,random=Math.random){const shuffle=items=>{const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy};const cap=Math.max(1,Math.min(10,Math.trunc(Number(limit)||10)));const ids=Array.isArray(studiedIds)?studiedIds.slice(-cap):[];const eligible=[],seenTargets=new Set(),seenIds=new Set();for(const rawId of ids){const w=wordById.get(String(rawId));if(!w)continue;const id=String(w.id),meaning=String(w.meaning_fa||"").trim();if(!id||!meaning||seenIds.has(id)||seenTargets.has(meaning))continue;seenIds.add(id);seenTargets.add(meaning);eligible.push(w)}const count=Math.min(eligible.length,Math.round(eligible.length*.6));const chosen=shuffle(eligible).slice(0,count);return chosen.map(w=>{const targetMeaning=String(w.meaning_fa).trim(),targetId=String(w.id),seenMeanings=new Set([targetMeaning]),pool=shuffle(allWords.filter(x=>x&&String(x.id)!==targetId&&String(x.meaning_fa||"").trim())),distractors=[];for(const candidate of pool){const meaning=String(candidate.meaning_fa||"").trim();if(!meaning||seenMeanings.has(meaning))continue;seenMeanings.add(meaning);distractors.push(candidate);if(distractors.length===3)break}return{id:targetId,options:shuffle([w,...distractors]).map(x=>String(x.id))}})}
function beginDailyReview(){const since=daily.studied.slice(Math.max(0,Number(daily.lastCheckpoint)||0));daily.reviewQueue=buildDailyReviewQueue(since,wordById,words,10);daily.reviewIndex=0;daily.reviewAnswers=Array(daily.reviewQueue.length).fill(null);daily.reviewCorrect=0;daily.lastCheckpoint=daily.studied.length;daily.mode="review";saveDaily();renderDaily()}
function renderDaily(){const content=$("dailyContent");if(!$("dailyCounter")||!content)return;const total=words.length,position=Math.min(daily.cursor,total);$("dailyCounter").textContent=faNum(daily.studied.length)+" / "+faNum(total)+" واژه خوانده‌شده";const dailyPercent=total?Math.min(100,Math.round(position/total*100)):0;$("dailyProgress").style.width=dailyPercent+"%";$("dailyProgress").setAttribute("aria-valuenow",String(dailyPercent));$("dailyTodayCount").textContent="امروز: "+faNum(dailyTodayCount())+" واژه";$("dailyCycle").textContent=daily.mode==="review"?"مرور خودکار":daily.mode==="reviewDone"?"پایان مرور":"یادگیری";if(!total){content.innerHTML='<div class="empty">واژه‌ها هنوز از دیتابیس بارگذاری نشده‌اند.</div>';return}if(daily.mode==="review"){renderDailyReview();return}if(daily.mode==="reviewDone"){content.innerHTML='<div class="daily-finish"><div class="daily-finish-mark">'+svg("check")+'</div><h2>مرور این مرحله تمام شد</h2><p>'+faNum(daily.reviewCorrect)+' پاسخ درست از '+faNum(daily.reviewQueue.length)+' سؤال. اکنون به واژه‌ی بعدی برگرد.</p><button class="btn-primary" id="dailyContinue">'+svg("arrow")+' ادامه‌ی یادگیری</button></div>';$("dailyContinue").onclick=()=>{daily.mode="learn";saveDaily();renderDaily()};return}if(position>=total){content.innerHTML='<div class="daily-finish"><div class="daily-finish-mark">'+svg("spark")+'</div><h2>همه‌ی واژه‌های دیتابیس را خوانده‌ای</h2><p>'+faNum(daily.studied.length)+' واژه در بخش یادگیری روزانه ثبت شده است. برای ادامه، از واژه‌نامه استفاده کن.</p><button class="btn-secondary" id="dailyGoDictionary">رفتن به واژه‌نامه</button></div>';$("dailyGoDictionary").onclick=()=>changeView("dictionary");return}const w=words[position],id=String(w.id),already=daily.studied.includes(id);const rawExamples=[w.example_de,...w.examples_de,...w.extra_examples_de].map(x=>String(x??"").trim()).filter(Boolean);const examples=[...new Set(rawExamples)];content.innerHTML='<article class="daily-word-card"><header class="daily-word-top"><span class="tag '+typeClass(w.word_type)+'">'+safe(typeLabel(w.word_type))+'</span><span class="daily-page-label">'+faNum(position+1)+' / '+faNum(total)+'</span></header><div class="daily-word-focus"><div class="daily-word-title" lang="de">'+dailyWordTitleHtml(w.word)+'</div>'+dailyMeaningHtml(w.meaning_fa)+'<div class="daily-word-actions"><button class="btn-secondary" id="dailySpeak">'+svg("volume")+' شنیدن تلفظ</button><button class="btn-secondary" id="dailyBookmark">'+svg("bookmark")+(pFor(w).saved?" حذف نشان":" نشان‌کردن واژه")+'</button></div></div>'+(w.case_info||w.preposition?'<section class="daily-grammar-section" aria-label="نکات دستوری"><div class="daily-section-heading">نکات دستوری</div>'+wordGrammarHtml(w)+'</section>':'')+'<section class="daily-examples-section"><div class="daily-section-heading">جمله‌های نمونه</div>'+(examples.length?'<div class="daily-examples">'+examples.map((ex,i)=>'<div class="daily-example"><span>'+faNum(i+1)+'</span><p lang="de" dir="ltr">'+highlightGermanArticles(ex)+'</p></div>').join("")+'</div>':'<div class="daily-no-example">برای این واژه جمله‌ی نمونه‌ای ثبت نشده است.</div>')+'</section><footer class="daily-word-footer"><button class="btn-secondary" id="dailyPrev" '+(position===0?'disabled':'')+'>'+svg("arrow")+' واژه قبلی</button><button class="btn-primary" id="dailyNext">'+(already?'واژه بعدی':'خواندم؛ واژه بعدی')+' '+svg("arrow")+'</button></footer></article>';$("dailySpeak").onclick=()=>speak(w);$("dailyBookmark").onclick=()=>{toggleSaved(w);renderDaily()};$("dailyPrev").onclick=()=>{if(daily.cursor>0){daily.cursor--;saveDaily();renderDaily()}};$("dailyNext").onclick=()=>{if(!daily.studied.includes(id)){daily.studied.push(id);if(!Array.isArray(daily.days[dayKey()]))daily.days[dayKey()]=[];if(!daily.days[dayKey()].includes(id))daily.days[dayKey()].push(id);recordActivity(w.id)}daily.cursor=Math.min(total,daily.cursor+1);if(daily.studied.length>0&&daily.studied.length%10===0&&daily.lastCheckpoint<daily.studied.length){beginDailyReview();return}saveDaily();renderDaily()}}
function renderDailyReview(){const content=$("dailyContent"),item=daily.reviewQueue[daily.reviewIndex];if(!item){daily.mode="reviewDone";saveDaily();renderDaily();return}const w=wordById.get(String(item.id));if(!w){daily.reviewIndex++;saveDaily();renderDaily();return}const answer=daily.reviewAnswers[daily.reviewIndex];content.innerHTML='<article class="daily-word-card daily-review-card"><div class="daily-word-top"><span class="daily-review-label">مرور واژه‌های خوانده‌شده</span><span class="daily-page-label">سؤال '+faNum(daily.reviewIndex+1)+' از '+faNum(daily.reviewQueue.length)+'</span></div><div class="daily-review-progress"><span style="width:'+Math.round((daily.reviewIndex+(answer?1:0))/Math.max(1,daily.reviewQueue.length)*100)+'%"></span></div><div class="daily-question-kicker">WAS BEDEUTET DAS?</div><div class="daily-word-title" lang="de">'+safe(w.word)+'</div><p class="daily-question-text">معنی فارسی این واژه چیست؟</p><div class="daily-review-options">'+item.options.map(id=>{const option=wordById.get(String(id));if(!option)return"";const selected=answer&&String(answer.selectedId)===String(id);const correct=String(id)===String(w.id);const cls=answer&&correct?"correct":answer&&selected&&!answer.correct?"wrong":"";return'<button class="daily-review-option '+cls+'" data-daily-option="'+safe(id)+'" '+(answer?"disabled":"")+'>'+safe(option.meaning_fa||"—")+'</button>'}).join("")+'</div>'+(answer?'<div class="daily-answer-note '+(answer.correct?"is-correct":"is-wrong")+'">'+(answer.correct?"درست است.":"پاسخ درست: "+safe(w.meaning_fa))+'</div><div class="daily-review-controls"><button class="btn-primary" id="dailyReviewNext">'+(daily.reviewIndex<daily.reviewQueue.length-1?"سؤال بعدی":"پایان مرور")+' '+svg("arrow")+'</button></div>':'<div class="daily-review-hint">از بین گزینه‌ها، معنی درست را انتخاب کن.</div>')+'</article>';content.querySelectorAll("[data-daily-option]").forEach(button=>button.onclick=()=>{if(daily.reviewAnswers[daily.reviewIndex])return;const correct=String(button.dataset.dailyOption)===String(w.id);daily.reviewAnswers[daily.reviewIndex]={selectedId:String(button.dataset.dailyOption),correct};if(correct)daily.reviewCorrect++;progress.quizTotal=(progress.quizTotal||0)+1;if(correct)progress.quizCorrect=(progress.quizCorrect||0)+1;saveWordState(w,scheduleReview(pFor(w),correct));persistProgress();saveDaily();renderStats();renderDaily()});if(answer){$("dailyReviewNext").onclick=()=>{if(daily.reviewIndex<daily.reviewQueue.length-1){daily.reviewIndex++;saveDaily();renderDaily()}else{daily.mode="reviewDone";saveDaily();renderDaily()}}}}

function closeMobileMore(returnFocus=false){const panel=$("mobileMorePanel"),toggle=$("mobileMoreToggle");if(!panel||!toggle)return;panel.hidden=true;toggle.setAttribute("aria-expanded","false");if(returnFocus)toggle.focus()}
function ensureListeningAssets(){const loadScript=()=>{if(document.getElementById("learningMediaScript"))return;const script=document.createElement("script");script.id="learningMediaScript";script.src="./learning-media.js?v=3";script.defer=true;document.body.appendChild(script)};let style=document.getElementById("learningMediaStyles");if(style){if(style.dataset.loaded==="true")loadScript();else style.addEventListener("load",loadScript,{once:true});return}style=document.createElement("link");style.id="learningMediaStyles";style.rel="stylesheet";style.href="./learning-media.css?v=4";style.addEventListener("load",()=>{style.dataset.loaded="true";loadScript()},{once:true});style.addEventListener("error",loadScript,{once:true});document.head.appendChild(style)}
const VALID_VIEWS=new Set(["home","learn","quiz","daily","listening","reading","dictionary","review","stats","official-exams"]);
function viewFromHash(){let key=location.hash.slice(1);try{key=decodeURIComponent(key)}catch{return "home"}return VALID_VIEWS.has(key)?key:"home"}
function changeView(view,options={}){if(!VALID_VIEWS.has(view))view="home";const historyMode=options.historyMode||"push";if(historyMode!=="none"&&location.hash!=="#"+view){const method=historyMode==="replace"?"replaceState":"pushState";history[method]({view},"","#"+view)}if(historyMode==="none"&&view===activeView)return;if(view==="listening")ensureListeningAssets();activeView=view;document.body.classList.toggle("flashcard-focus-mode",view==="learn");document.querySelectorAll(".view").forEach(el=>{const active=el.id==="view-"+view;el.classList.toggle("active",active);el.inert=!active;el.setAttribute("aria-hidden",String(!active))});document.querySelectorAll("[data-view]").forEach(el=>{const active=el.dataset.view===view;el.classList.toggle("active",active);if(active)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current")});const more=$("mobileMoreToggle");if(more)more.classList.toggle("active",!["home","learn","daily","listening"].includes(view));closeMobileMore(false);const names={home:"داشبورد",learn:"فلش‌کارت‌ها",quiz:"آزمون چهارگزینه‌ای",daily:"یادگیری روزانه",listening:"شنیداری",reading:"خواندن",dictionary:"واژه‌نامه",review:"واژه‌های نشان‌شده",stats:"پیشرفت من","official-exams":"نمونه آزمون‌های رسمی"};$("crumbCurrent").textContent=names[view]||"داشبورد";window.scrollTo({top:0,behavior:"smooth"});if(view==="dictionary")renderDictionary();if(view==="review")renderSaved();if(view==="stats")renderStats();if(view==="daily")renderDaily();if(view==="learn"&&words.length&&(!study.cards.length||study.index>=study.cards.length))startSession("flash");if(view==="quiz"&&words.length&&(!study.cards.length||study.index>=study.cards.length||study.mode!=="quiz"))startSession("quiz")}

$("statsStartLearning").addEventListener("click",()=>startSession("flash"));
function resumeStudyViewAfterVocabularyLoad(){if(!words.length)return;if(activeView==="learn"&&(!study.cards.length||study.index>=study.cards.length))startSession("flash");else if(activeView==="quiz"&&(!study.cards.length||study.index>=study.cards.length||study.mode!=="quiz"))startSession("quiz")}
function startSession(mode="flash",specified=null){if(!words.length){if(vocabularyLoading){changeView(mode==="quiz"?"quiz":"learn");return}toast("دریافت واژگان ناموفق بود. اتصال اینترنت را بررسی و دوباره بارگذاری کن.");return}const currentDue=dueWords().length;let pool;if(Array.isArray(specified)){pool=[...specified]}else if(mode==="saved"){pool=shuffleItems(savedWords())}else{const overdue=[...dueWords()].sort((a,b)=>(Number(pFor(a).due)||0)-(Number(pFor(b).due)||0));const unseen=shuffleItems(getDerivedWordSets().unseen);pool=[...overdue,...unseen];if(!pool.length)pool=shuffleItems(getDerivedWordSets().learning);if(!pool.length)pool=shuffleItems(words)}const unique=new Set();pool=pool.filter(w=>{const id=String(w.id);if(unique.has(id))return false;unique.add(id);return true});if(!pool.length)pool=shuffleItems(words);study.mode=mode;study.cards=pool.slice(0,mode==="single"?1:12);study.index=0;study.revealed=false;study.correct=0;study.answered=0;study.locked=false;study.maxVisitedIndex=0;const dueCount=$("studyDueCount");if(dueCount)dueCount.textContent=currentDue?faNum(currentDue)+" واژه موعد مرور دارند":"فعلاً واژه‌ی موعددار برای مرور نیست";changeView(mode==="quiz"?"quiz":"learn");renderStudy()}
function renderStudy(){
  const shell=document.querySelector(study.mode==="quiz"?"#view-quiz .study-shell":"#view-learn .study-shell");
  const content=studyNode("studyContent");
  if(!study.cards.length){
    content.innerHTML='<div class="fc-empty"><h3>برای این مرحله واژه‌ای باقی نمانده است.</h3><p>واژه‌ای برای نمایش در این جلسه پیدا نشد. از واژه‌نامه می‌توانی مسیر تازه‌ای انتخاب کنی.</p><button class="btn-primary" id="goDict" type="button">رفتن به واژه‌نامه</button></div>';
    $("goDict").onclick=()=>changeView("dictionary");
    studyNode("studyCounter").textContent="کارت ۰ از ۰";
    studyNode("studyProgress").style.width="100%";
    studyNode("studyProgress").parentElement?.setAttribute("aria-valuenow","100");
    return;
  }
  const w=study.cards[study.index];
  const current=study.index+1,total=study.cards.length;
  studyNode("studyCounter").textContent="کارت "+faNum(current)+" از "+faNum(total);
  const pct=Math.round(current/total*100);
  studyNode("studyProgress").style.width=pct+"%";
  studyNode("studyProgress").parentElement?.setAttribute("aria-valuenow",String(pct));
  if(study.mode==="quiz"){shell?.classList.remove("is-revealed");renderQuiz(w);return}

  const p=pFor(w),example=firstExample(w),grammar=wordGrammarHtml(w);
  const type=typeLabel(w.word_type)+(w.record_section==="G"?" · گروه موضوعی":"");
  const maxVisited=Number.isInteger(study.maxVisitedIndex)?study.maxVisitedIndex:study.index;
  const lastCard=study.index===study.cards.length-1;

  content.innerHTML=
    '<div class="fc-stage">'+
      '<button class="fc-nav fc-nav-prev" id="studyPrev" type="button" aria-label="کارت قبلی" '+(study.index===0?"disabled":"")+'><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'+
      '<article class="fc-card flashcard" id="flashcard" aria-label="فلش‌کارت '+safe(w.word)+'">'+
        '<div class="fc-card-content">'+
          '<div class="fc-meta">'+
            '<span class="fc-type-pill">'+safe(type)+'</span>'+
            '<button class="fc-star" id="studyStar" type="button" aria-label="ذخیره در واژگان من" aria-pressed="'+String(!!p.saved)+'"><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7 .6-5.3 4.7 1.6 7.2-6.3-3.7-6.3 3.7 1.6-7.2L2 9.6 9 9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></button>'+
          '</div>'+
          '<div class="fc-card-main">'+
            '<div class="fc-word flash-word" lang="de" dir="ltr">'+dailyWordTitleHtml(w.word)+'</div>'+
            '<div class="fc-word-subline"><span>'+safe(type)+'</span><button class="fc-audio" id="studyAudio" type="button" aria-label="شنیدن تلفظ آلمانی" aria-pressed="false"><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l5 4V6l-5 4H3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>'+
            '<div class="fc-divider"></div>'+
            (example?'<p class="fc-example" lang="de" dir="ltr">'+safe(example)+'</p>':'<p class="fc-example fc-example-empty">برای این واژه مثالی در دیتابیس ثبت نشده است.</p>')+
            '<p class="fc-meaning" lang="fa">'+safe(w.meaning_fa||"معنی فارسی ثبت نشده است.")+'</p>'+
            (grammar?'<div class="fc-grammar-wrap">'+grammar+'</div>':'')+
          '</div>'+
          '<div class="fc-card-footer"><span>WORTIN</span><span>'+safe(typeLabel(w.word_type))+'</span></div>'+
        '</div>'+
      '</article>'+
      '<button class="fc-nav fc-nav-next" id="studyNext" type="button" aria-label="کارت بعدی" '+(study.index>=maxVisited?"disabled":"")+'><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'+
    '</div>'+
    '<div class="study-card-actions" id="study-card-actions" role="group" aria-label="ارزیابی یادگیری واژه">'+
      '<button class="fc-later" id="studyLater" type="button" '+(lastCard?'aria-describedby="studyLaterHint"':'')+'><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15 6.7L3 16M3 12a9 9 0 0 1 15-6.7L21 8M3 21v-5h5M21 3v5h-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>بعداً</span></button>'+
      '<button class="fc-review" id="studyReview" type="button"><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>نیاز به مرور</span></button>'+
      '<button class="fc-know" id="studyKnow" type="button"><svg class="fc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>بلدم</span></button>'+
    '</div>'+
    (lastCard?'<p class="fc-due-note" id="studyLaterHint">برای آخرین کارت، «نیاز به مرور» یا «بلدم» را انتخاب کن.</p>':'');
  const previous=$("studyPrev"),next=$("studyNext");
  if(previous)previous.onclick=()=>navigateStudy(-1);
  if(next)next.onclick=()=>navigateStudy(1);
  $("studyStar").onclick=()=>{
    toggleSaved(w);
    const saved=!!pFor(w).saved,button=$("studyStar");
    button.setAttribute("aria-pressed",String(saved));
    button.classList.toggle("is-saved",saved);
    toast(saved?"به واژگان من اضافه شد.":"از واژگان من حذف شد.");
  };
  $("studyAudio").onclick=()=>speak(w);
  $("studyLater").onclick=()=>deferStudyCard();
  $("studyReview").onclick=()=>gradeWord(w,"again");
  $("studyKnow").onclick=()=>gradeWord(w,"known");

  const card=$("flashcard");
  if(card){
    let startX=0,startY=0,touching=false;
    card.addEventListener("touchstart",e=>{if(e.touches.length!==1)return;startX=e.touches[0].clientX;startY=e.touches[0].clientY;touching=true},{passive:true});
    card.addEventListener("touchend",e=>{
      if(!touching)return;touching=false;
      const point=e.changedTouches[0],dx=point.clientX-startX,dy=point.clientY-startY;
      if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)navigateStudy(dx<0?1:-1);
    },{passive:true});
    card.addEventListener("touchcancel",()=>{touching=false},{passive:true});
  }
}
function navigateStudy(direction){
  if(study.mode==="quiz"||!study.cards.length)return;
  const maxVisited=Number.isInteger(study.maxVisitedIndex)?study.maxVisitedIndex:study.index;
  const next=study.index+direction;
  if(next<0||next>maxVisited||next>=study.cards.length)return;
  study.index=next;study.revealed=false;study.locked=false;renderStudy();
}
function deferStudyCard(){
  if(!study.cards.length||study.mode==="quiz")return;
  if(study.index>=study.cards.length-1){toast("این آخرین کارت است؛ «بلدم» یا «نیاز به مرور» را انتخاب کن.");return}
  const [deferred]=study.cards.splice(study.index,1);
  study.cards.push(deferred);study.revealed=false;study.locked=false;renderStudy();
}
function buildQuizOptions(w){const targetMeaning=String(w.meaning_fa||"").trim(),pool=shuffleItems(words.filter(x=>String(x.id)!==String(w.id)&&String(x.meaning_fa||"").trim()&&String(x.meaning_fa).trim()!==targetMeaning)),sameType=pool.filter(x=>x.word_type===w.word_type),others=[],usedIds=new Set([String(w.id)]),usedMeanings=new Set(targetMeaning?[targetMeaning]:[]);for(const candidate of [...sameType,...pool]){if(others.length>=3)break;const id=String(candidate.id),meaning=String(candidate.meaning_fa||"").trim();if(usedIds.has(id)||!meaning||usedMeanings.has(meaning))continue;usedIds.add(id);usedMeanings.add(meaning);others.push(candidate)}return shuffleItems([w,...others])}
function renderQuiz(w){
  const options=buildQuizOptions(w);
  const isLast=study.index>=study.cards.length-1;
  const count=study.cards.length||12;
  const rail=Array.from({length:count},(_,i)=>'<span class="quiz-rail-step '+(i<study.index?'is-done':i===study.index?'is-current':'')+'" '+(i===study.index?'aria-current="step"':'')+'><i></i></span>').join("");
  studyNode("studyContent").innerHTML=
    '<div class="quiz-stage">'+
      '<aside class="quiz-step-rail" aria-hidden="true">'+rail+'</aside>'+
      '<section class="quiz-prompt-card">'+
        '<div class="quiz-prompt-header"><span class="quiz-prompt-label">معنی این واژه چیست؟</span><button class="quiz-audio-button" id="studyAudio" type="button" aria-label="پخش تلفظ آلمانی"><span class="quiz-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="quiz-audio-play" aria-hidden="true">▶</span></button></div>'+
        '<div class="quiz-word-panel"><span class="quiz-word-accent" aria-hidden="true"></span><h2 class="quiz-question" lang="de" dir="auto">'+safe(w.word)+'</h2></div>'+
        '<div class="quiz-answer-grid">'+
          options.map((o,i)=>'<button class="quiz-option" data-quiz-id="'+safe(o.id)+'" type="button"><span class="quiz-option-index">'+faNum(i+1)+'</span><span class="quiz-option-text">'+safe(o.meaning_fa||"—")+'</span><span class="quiz-option-mark" aria-hidden="true"></span></button>').join("")+
        '</div>'+
        '<p class="quiz-instruction" id="quizFeedback" role="status" aria-live="polite"></p>'+
        '<div class="quiz-next-wrap"><button class="btn-primary quiz-next-button" id="quizNext" type="button" hidden>'+ (isLast?"پایان آزمون":"سؤال بعدی") +'<span aria-hidden="true">←</span></button></div>'+
      '</section>'+
    '</div>';
  const audioButton=$("studyAudio");
  let activeUtterance=null;
  audioButton.onclick=()=>{
    if(!("speechSynthesis" in window)){toast("قابلیت تلفظ در این مرورگر پشتیبانی نمی‌شود.");return}
    if(speechSynthesis.speaking&&activeUtterance){speechSynthesis.cancel();activeUtterance=null;audioButton.classList.remove("is-speaking");audioButton.setAttribute("aria-pressed","false");return}
    const text=pronunciationText(w);if(!text)return;
    speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(text);utterance.lang="de-DE";utterance.rate=.84;activeUtterance=utterance;
    const stop=()=>{if(activeUtterance!==utterance)return;activeUtterance=null;audioButton.classList.remove("is-speaking");audioButton.setAttribute("aria-pressed","false")};
    utterance.onstart=()=>{audioButton.classList.add("is-speaking");audioButton.setAttribute("aria-pressed","true")};
    utterance.onend=stop;utterance.onerror=stop;speechSynthesis.speak(utterance);
  };
  $("quizNext").onclick=()=>{if(!study.locked)return;nextCard()};
  document.querySelectorAll("[data-quiz-id]").forEach(btn=>btn.onclick=()=>{
    if(study.locked)return;
    study.locked=true;study.answered++;progress.quizTotal++;
    const correct=String(w.id)===btn.dataset.quizId;
    if(correct){
      study.correct++;progress.quizCorrect++;btn.classList.add("correct","quiz-correct-pop");
      btn.querySelector(".quiz-option-mark").textContent="✓";
      $("quizFeedback").textContent="پاسخ درست";$("quizFeedback").classList.add("quiz-feedback-correct");
      saveWordState(w,scheduleReview(pFor(w),true));
    }else{
      btn.classList.add("wrong");btn.querySelector(".quiz-option-mark").textContent="×";
      const answer=[...document.querySelectorAll("[data-quiz-id]")].find(x=>x.dataset.quizId===String(w.id));
      if(answer){answer.classList.add("correct");answer.querySelector(".quiz-option-mark").textContent="✓"}
      $("quizFeedback").textContent="پاسخ نادرست";$("quizFeedback").classList.add("quiz-feedback-wrong");
      saveWordState(w,scheduleReview(pFor(w),false));
    }
    document.querySelectorAll("[data-quiz-id]").forEach(x=>x.disabled=true);
    $("quizNext").hidden=false;
    persistProgress();
  });
}
function addLocalDays(timestamp,days){const date=new Date(timestamp);date.setDate(date.getDate()+days);return date.getTime()}
function scheduleReview(p,correct,now=Date.now()){const seen=Math.max(0,Number(p.seen)||0)+1;const ease=Math.min(3.2,Math.max(1.3,Number(p.easeFactor)||2.5));if(!correct){const nextEase=Math.max(1.3,ease-0.2);return{known:false,interval:Math.max(1,Math.round((Number(p.interval)||1)*0.2)),repetitions:0,easeFactor:nextEase,lapses:Math.max(0,Number(p.lapses)||0)+1,due:now+10*60000,seen,lastReviewedAt:now,lastAnswerCorrect:false}}const repetitions=Math.max(0,Number(p.repetitions)||0)+1;let interval;if(repetitions===1)interval=1;else if(repetitions===2)interval=3;else if(repetitions===3)interval=7;else interval=Math.min(180,Math.max(14,Math.round((Number(p.interval)||7)*ease)));return{known:repetitions>=5&&interval>=21,interval,repetitions,easeFactor:ease,lapses:Math.max(0,Number(p.lapses)||0),due:addLocalDays(now,interval),seen,lastReviewedAt:now,lastAnswerCorrect:true}}
function formatReviewDate(timestamp){return new Date(timestamp).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"})}
function sessionReviewSummary(cards){const uniqueDue=new Map(cards.map(w=>[String(w.id),Number(pFor(w).due)||0]));const scheduled=[...uniqueDue.values()].filter(t=>t>Date.now()).sort((a,b)=>a-b);if(!scheduled.length)return'<div class="session-review-summary" role="status">برای واژه‌های این جلسه زمان مرور بعدی ثبت نشده است.</div>';return'<div class="session-review-summary" role="status"><span>نوبت مرور بعدی</span><strong>'+safe(formatReviewDate(scheduled[0]))+'</strong><small>'+faNum(scheduled.length)+' کارت زمان‌بندی شد؛ کارت‌های موعددار را در جلسه‌ی بعد مرور کن.</small></div>'}
function gradeWord(w,grade){saveWordState(w,scheduleReview(pFor(w),grade!=="again"));nextCard()}
function nextCard(){if(study.index<study.cards.length-1){study.index++;study.maxVisitedIndex=Math.max(Number(study.maxVisitedIndex)||0,study.index);study.revealed=false;study.locked=false;renderStudy()}else{study.index=study.cards.length;studyNode("studyContent").innerHTML='<div class="review-empty"><svg><use href="#i-spark"/></svg><h3>جلسه به پایان رسید.</h3><p>'+faNum(study.cards.length)+' کارت بررسی شد. پاسخ‌های درست این آزمون: '+(study.mode==="quiz"?faNum(study.correct)+" از "+faNum(study.cards.length):"فلش‌کارت‌ها مرور شدند")+'. استمرار، حافظه را می‌سازد.</p>'+sessionReviewSummary(study.cards)+'<button class="btn-primary" id="sessionAgain">یک جلسه‌ی دیگر</button> <button class="btn-secondary" id="sessionHome">بازگشت به خانه</button></div>';$("sessionAgain").onclick=()=>startSession(study.mode==="quiz"?"quiz":"flash");$("sessionHome").onclick=()=>changeView("home");studyNode("studyCounter").textContent=faNum(study.cards.length)+" / "+faNum(study.cards.length);studyNode("studyProgress").style.width="100%";progress.sessions++;recordActivity();persistProgress();renderAll()}}
let modalReturnFocus=null;
function setModalBackgroundInert(open){const app=document.querySelector(".app"),footer=document.querySelector(".site-footer");if(app){app.inert=open;app.setAttribute("aria-hidden",String(open))}if(footer){footer.inert=open;footer.setAttribute("aria-hidden",String(open))}document.body.classList.toggle("modal-open",open)}
function hasOpenModal(){return!!document.querySelector(".detail-overlay.open,.command-overlay.open,.auth-overlay.open")}
function closeModal(id){const el=$(id);if(!el)return;el.classList.remove("open");el.setAttribute("aria-hidden","true");const stillOpen=hasOpenModal();setModalBackgroundInert(stillOpen);if(!stillOpen&&modalReturnFocus?.isConnected)modalReturnFocus.focus();if(!stillOpen)modalReturnFocus=null}
function openCommand(){modalReturnFocus=document.activeElement;$("commandOverlay").classList.add("open");$("commandOverlay").setAttribute("aria-hidden","false");setModalBackgroundInert(true);$("commandSearch").value="";renderCommand("");setTimeout(()=>$("commandSearch").focus(),0)}
function renderCommand(query){const q=query.trim(),results=(q?words.filter(w=>searchMatches(wordSearchIndex.get(String(w.id))||"",q)):words.filter(w=>pFor(w).saved||isDue(w))).slice(0,9);$("commandResults").innerHTML=results.length?results.map(w=>'<button class="command-result" data-cmd-id="'+safe(w.id)+'"><span>'+safe(w.word)+'<small>'+safe(w.meaning_fa)+'</small></span>'+svg("arrow")+'</button>').join(""):'<div class="empty">نتیجه‌ای پیدا نشد.</div>';document.querySelectorAll("[data-cmd-id]").forEach(b=>b.onclick=()=>{closeModal("commandOverlay");const w=wordById.get(b.dataset.cmdId);changeView("dictionary");openDetail(w)})}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>changeView(b.dataset.view)));
function syncViewFromLocation(){const next=viewFromHash();if(next!==activeView)changeView(next,{historyMode:"none"})}
window.addEventListener("popstate",syncViewFromLocation);
window.addEventListener("hashchange",syncViewFromLocation);
document.querySelectorAll(".view").forEach(el=>{const active=el.id==="view-"+activeView;el.inert=!active;el.setAttribute("aria-hidden",String(!active))});
if(location.hash)syncViewFromLocation();
const mobileMoreToggle=$("mobileMoreToggle"),mobileMorePanel=$("mobileMorePanel");
const sidebarClose=$("sidebarClose"),sidebarOpen=$("sidebarOpen");
if(sidebarOpen)sidebarOpen.addEventListener("click",()=>{document.body.classList.add("sidebar-open");sidebarOpen.setAttribute("aria-expanded","true")});
if(sidebarClose){sidebarClose.addEventListener("click",()=>{document.body.classList.remove("sidebar-open");if(sidebarOpen)sidebarOpen.setAttribute("aria-expanded","false")})}
document.addEventListener("keydown",e=>{if(e.key==="Escape")document.body.classList.remove("sidebar-open")});
document.querySelectorAll(".sidebar [data-view]").forEach(el=>el.addEventListener("click",()=>document.body.classList.remove("sidebar-open")));
if(mobileMoreToggle&&mobileMorePanel){mobileMoreToggle.addEventListener("click",()=>{const opening=mobileMorePanel.hidden;mobileMorePanel.hidden=!opening;mobileMoreToggle.setAttribute("aria-expanded",String(opening))});mobileMorePanel.addEventListener("click",e=>{if(e.target.closest("[data-view]"))closeMobileMore(false)});document.addEventListener("click",e=>{if(!mobileMorePanel.hidden&&!mobileMorePanel.contains(e.target)&&e.target!==mobileMoreToggle&&!mobileMoreToggle.contains(e.target))closeMobileMore(false)})}
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&mobileMorePanel&&!mobileMorePanel.hidden){e.preventDefault();closeMobileMore(true)}});
document.querySelectorAll("[data-mode]").forEach(b=>{const run=()=>startSession(b.dataset.mode==="saved"?"saved":b.dataset.mode);b.addEventListener("click",run);b.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();run()}})});

$("heroStart").onclick=()=>startSession("flash");$("homeEmptyStart").onclick=()=>startSession("flash");$("heroDictionary").onclick=()=>changeView("dictionary");$("homeReviewStart").onclick=()=>{const due=dueWords();if(due.length)startSession("flash",due);else toast("در حال حاضر واژه‌ای برای مرور زمان‌بندی نشده است.")};$("flashThemeLight").addEventListener("click",()=>setTheme("light"));$("flashThemeDark").addEventListener("click",()=>setTheme("dark"));$("reviewSavedBtn").onclick=()=>{if(savedWords().length)startSession("saved");else toast("هنوز کلمه‌ای نشان نشده است.")};
let dictSearchDebounce=null;$("dictSearch").addEventListener("input",()=>{dictPage=0;clearTimeout(dictSearchDebounce);dictSearchDebounce=setTimeout(renderDictionary,90)});$("typeFilter").onchange=()=>{dictPage=0;renderDictionary()};$("groupFilter").onchange=()=>{dictPage=0;renderDictionary()};$("prevPage").onclick=()=>{dictPage=Math.max(0,dictPage-1);renderDictionary()};$("nextPage").onclick=()=>{dictPage++;renderDictionary()};
$("wordList").addEventListener("click",e=>{const save=e.target.closest("[data-save-id]");if(save){e.stopPropagation();const w=wordById.get(save.dataset.saveId);if(w)toggleSaved(w);return}const row=e.target.closest("[data-word-id]");if(row)openDetail(wordById.get(row.dataset.wordId))});
$("savedList").addEventListener("click",e=>{const pageButton=e.target.closest("[data-saved-page]");if(pageButton){const maxPage=Math.max(0,Math.ceil(savedWords().length/SAVED_PAGE_SIZE)-1);savedPage=Math.max(0,Math.min(maxPage,savedPage+(pageButton.dataset.savedPage==="next"?1:-1)));renderSaved();return}const save=e.target.closest("[data-save-id]");if(save){e.stopPropagation();const w=wordById.get(save.dataset.saveId);if(w)toggleSaved(w);return}const row=e.target.closest("[data-word-id]");if(row)openDetail(wordById.get(row.dataset.wordId))});
$("openSearch").onclick=openCommand;$("closeSearch").onclick=()=>closeModal("commandOverlay");let commandSearchDebounce=null;$("commandSearch").addEventListener("input",e=>{const value=e.target.value;clearTimeout(commandSearchDebounce);commandSearchDebounce=setTimeout(()=>renderCommand(value),75)});$("commandOverlay").addEventListener("click",e=>{if(e.target===$("commandOverlay"))closeModal("commandOverlay")});$("detailOverlay").addEventListener("click",e=>{if(e.target===$("detailOverlay"))closeModal("detailOverlay")});
function setTheme(t){
  document.documentElement.dataset.theme=t;
  try{localStorage.setItem(THEME_KEY,t)}catch(err){console.warn("Theme preference could not be saved.",err)}
  const themeColor=document.querySelector('meta[name="theme-color"]');
  if(themeColor)themeColor.content=t==="dark"?"#0f0e24":"#f3f4ff";
  $("themeToggle").innerHTML=svg(t==="dark"?"sun":"moon");
  $("themeToggle").setAttribute("aria-label",t==="dark"?"تغییر به پوسته روشن":"تغییر به پوسته تاریک");
  const light=$("flashThemeLight"),dark=$("flashThemeDark");
  if(light)light.setAttribute("aria-pressed",String(t==="light"));
  if(dark)dark.setAttribute("aria-pressed",String(t==="dark"));
}
$("themeToggle").onclick=()=>setTheme(document.documentElement.dataset.theme==="dark"?"light":"dark");
$("exitStudy").onclick=()=>changeView("home");
$("exitQuiz").onclick=()=>changeView("home");
document.addEventListener("keydown",e=>{if(activeView==="learn"&&study.mode!=="quiz"&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.target.closest("input,textarea,select")){if(e.key==="ArrowLeft"){e.preventDefault();navigateStudy(1)}else if(e.key==="ArrowRight"){e.preventDefault();navigateStudy(-1)}}});
document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();openCommand()}const modal=document.querySelector(".detail-overlay.open,.command-overlay.open,.auth-overlay.open");if(e.key==="Escape"&&modal){e.preventDefault();closeModal(modal.id);return}if(e.key==="Tab"&&modal){const items=[...modal.querySelectorAll("button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex=\"-1\"])")].filter(el=>el.offsetWidth||el.offsetHeight||el===document.activeElement);if(!items.length){e.preventDefault();modal.focus();return}const first=items[0],last=items[items.length-1];if(e.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){e.preventDefault();last.focus()}else if(!e.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){e.preventDefault();first.focus()}}});
$("authOpen").addEventListener("click",openAuth);$("authSignOutTop").addEventListener("click",()=>signOutWortin($("authSignOutTop")));$("authClose").addEventListener("click",()=>closeModal("authOverlay"));$("authOverlay").addEventListener("click",e=>{if(e.target===$("authOverlay"))closeModal("authOverlay")});$("authLoginTab").addEventListener("click",()=>{authMode="login";renderAuthMode()});$("authSignupTab").addEventListener("click",()=>{authMode="signup";renderAuthMode()});$("authForgot").addEventListener("click",()=>{authMode="recovery";renderAuthMode();$("authEmail").focus()});$("authPasswordToggle").addEventListener("click",()=>togglePasswordVisibility("authPassword","authPasswordToggle"));$("authConfirmToggle").addEventListener("click",()=>togglePasswordVisibility("authConfirm","authConfirmToggle"));$("authForm").addEventListener("submit",submitAuth);$("authSignOut").addEventListener("click",signOutWortin);renderAuthControls();renderAuthMode();
if(authClient){authClient.auth.onAuthStateChange((event,session)=>{if(event==="PASSWORD_RECOVERY"){authMode="updatePassword";setTimeout(()=>{renderAuthControls();renderAuthMode();$("authOverlay").classList.add("open");$("authOverlay").setAttribute("aria-hidden","false");setModalBackgroundInert(true);$("authPassword").focus()},0)}setTimeout(()=>{activateAuthSession(session)},0)});authClient.auth.getSession().then(({data,error})=>{if(error)throw error;return activateAuthSession(data.session)}).catch(err=>{console.warn("Could not initialize auth session.",err)})}else{console.error("Supabase Auth client unavailable; login is disabled.")}
function flushPendingProgressForLifecycle(){if(!authUser||!cloudSyncPending)return;clearTimeout(cloudSyncTimer);cloudSyncTimer=null;flushCloudSync().catch(err=>console.warn("Progress remains cached locally until sync can retry.",err))}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")flushPendingProgressForLifecycle();else refreshVocabularyVersion().catch(err=>console.warn("Visibility vocabulary recheck failed.",err))});
window.addEventListener("pagehide",flushPendingProgressForLifecycle);window.addEventListener("online",()=>{if(authUser&&cloudSyncPending)flushPendingProgressForLifecycle();refreshVocabularyVersion({force:true}).catch(err=>console.warn("Online vocabulary recheck failed.",err))});
const today=new Date();setTheme(storageGet(THEME_KEY)||(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"));renderWeekChart();renderGoal();loadWords();
