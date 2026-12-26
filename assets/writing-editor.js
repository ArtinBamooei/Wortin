(function(){
"use strict";
const API_URL="https://gfsghvyotfkchjwqhorl.supabase.co/functions/v1/evaluate-writing";
const SUPABASE_PUBLIC_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdmc2dodnlvdGZrY2hqd3Fob3JsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI2NTA1MDcsImV4cCI6MjEwODIyNjUwN30.U7kVPyTG-HBKgc_4xYvc-SLLiCcIp8Ig2js0P2ukP2s";
const DATA={
 a1:{min:30,topics:[
  ["Meine Familie","خانواده‌ات را معرفی کن: چند نفرند و چه کار می‌کنند؟"],
  ["Mein Tag","یک روز معمولی خودت را از صبح تا شب بنویس."],
  ["Meine Wohnung","خانه‌ات و اتاق مورد علاقه‌ات را توصیف کن."]]},
 a2:{min:60,topics:[
  ["Mein letzter Urlaub","درباره‌ی آخرین سفرت با Perfekt بنویس."],
  ["Eine Einladung","دوستت را به تولدت دعوت کن: زمان، مکان و برنامه."],
  ["Beim Arzt","در ایمیلی وقت دکترت را جابه‌جا کن."]]},
 b1:{min:80,topics:[
  ["Soziale Medien","نظرت و دلیل‌هایت را درباره‌ی شبکه‌های اجتماعی بنویس."],
  ["Stadt oder Land?","زندگی در شهر و روستا را مقایسه کن."],
  ["Eine Beschwerde","درباره‌ی یک خرید خراب، ایمیل شکایت بنویس."]]}
};
const ICONS={a1:["👨‍👩‍👧","☀️","🏠"],a2:["🧳","🎉","🩺"],b1:["📱","🌳","📮"]};
const $=id=>document.getElementById(id);
const stage=$("writing-editor");
if(!stage)return;
const calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
let level=null,topic=0,busy=false;
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text||"";if(cls)e.className=cls;return e};
const key=()=>`wortin-writing:${level}:${topic}`;
const list=()=>[...DATA[level].topics,["Freies Thema","موضوع دلخواهت را بنویس."]];
const words=()=> $("w-text").value.trim().split(/\s+/).filter(Boolean).length;
function restart(node,cls){node.classList.remove(cls);void node.offsetWidth;node.classList.add(cls)}
function count(){
 const n=words(),min=DATA[level].min;
 $("w-count").textContent=`${n} از حداقل ${min} کلمه`;
 $("w-progress").style.strokeDashoffset=100-Math.min(100,n/min*100);
 $("w-check").disabled=busy||n<min;
}
function render(){
 $("w-topics").replaceChildren(...list().map((item,i)=>{
  const b=el("button",item[0],"w-de");
  b.type="button";b.prepend(el("span",ICONS[level][i]||"✍"));
  b.setAttribute("aria-pressed",String(i===topic));
  b.addEventListener("click",()=>{saveCurrent();topic=i;render()});
  return b;
 }));
 $("w-title").textContent=list()[topic][0];
 $("w-task").textContent=list()[topic][1];
 $("w-own").hidden=topic!==list().length-1;
 try{$("w-text").value=localStorage.getItem(key())||""}catch{$("w-text").value=""}
 $("w-result").replaceChildren();
 count();
 restart($("w-title"),"w-in");
 restart($("w-task"),"w-in");
}
function saveCurrent(){
 if(!level)return;
 try{localStorage.setItem(key(),$("w-text").value)}catch{}
}
function setLevel(next){
 level=next;topic=0;
 $("writing-editor").hidden=false;
 $("writing-editor").classList.add("is-active");
 document.querySelector(".banner").hidden=true;
 document.querySelector(".levels").hidden=true;
 render();
}
function showLevels(){
 saveCurrent();
 level=null;
 $("writing-editor").classList.remove("is-active");
 $("writing-editor").hidden=true;
 document.querySelector(".banner").hidden=false;
 document.querySelector(".levels").hidden=false;
}
function route(){
 const match=location.hash.match(/^#\/writing\/(a1|a2|b1)$/i);
 if(match){const next=match[1].toLowerCase();if(level!==next){setLevel(next)}else if(stage.hidden){setLevel(next)}}
 else showLevels();
}
function save(){
 if(!level)return;
 saveCurrent();restart($("w-count"),"w-in");count();$("w-result").replaceChildren();
}
function message(text){$("w-result").replaceChildren(el("div",text,"w-box"))}
function burst(x,y){
 if(calm)return;
 for(let i=0;i<24;i++){
  const p=document.createElement("i"),a=Math.random()*6.28,d=45+Math.random()*110;
  p.style.cssText=`position:fixed;left:${x}px;top:${y}px;width:7px;height:7px;border-radius:2px;pointer-events:none;z-index:9999;background:${["#c8f31d","#10d9a0","#fff"][i%3]}`;
  document.body.append(p);
  p.animate([{transform:"none"},{transform:`translate(${Math.cos(a)*d}px,${Math.sin(a)*d+55}px) rotate(${d*3}deg)`,opacity:0}],{duration:700+Math.random()*400,easing:"cubic-bezier(.2,.7,.4,1)"}).onfinish=()=>p.remove();
 }
}
function show(result){
 if(!result||!Array.isArray(result.errors)||typeof result.corrected!=="string")throw new Error("Invalid review response format");
 const score=Math.max(0,Math.min(100,Math.round(Number(result.score)||0)));
 const summary=el("div","","w-box w-in");
 summary.innerHTML='<svg class="w-ring w-score" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/><circle class="v" cx="20" cy="20" r="16" pathLength="100"/></svg>';
 const num=el("h3","۰");num.style.textAlign="center";
 summary.append(num,el("p",String(result.feedback||"")));
 const nodes=[summary];

 if(result.criteria&&typeof result.criteria==="object"){
  const criteriaBox=el("div","","w-box w-in");
  criteriaBox.append(el("h3","جزئیات نمره‌دهی"));
  Object.entries(result.criteria).forEach(([key,item])=>{
   if(!item||typeof item!=="object")return;
   const row=el("div","","w-criterion-row");
   row.append(el("span",String(item.label||key)),el("strong",String(Number(item.score)||0).toLocaleString("fa")+" از "+String(Number(item.max)||0).toLocaleString("fa")));
   criteriaBox.append(row);
  });
  nodes.push(criteriaBox);
 }

 const errors=result.errors.map(item=>{
  const card=el("div","","w-box w-in"),line=el("div","","w-de");
  line.append(el("del",String(item.wrong||""))," → ",el("ins",String(item.right||"")));
  card.append(line,el("p",String(item.why||"")));return card;
 });
 nodes.push(...errors);

 const notes=Array.isArray(result.notes)?result.notes:[];
 if(notes.length){
  const noteBox=el("div","","w-box w-in");
  noteBox.append(el("h3","نکته‌های بهبود"));
  notes.forEach(item=>{
   const note=el("div","","w-note-item");
   note.append(el("p",String(item.phrase||""),"w-de w-note-phrase"));
   note.append(el("p","پیشنهاد: "+String(item.suggestion||""),"w-de w-note-suggestion"));
   note.append(el("p",String(item.why||"")));
   noteBox.append(note);
  });
  nodes.push(noteBox);
 }

 const fixed=el("div","","w-box w-in");
 fixed.append(el("h3","متن اصلاح‌شده"),el("div",result.corrected,"w-de"));
 nodes.push(fixed);
 nodes.forEach((node,i)=>node.style.setProperty("--i",Math.min(i,8)));
 $("w-result").replaceChildren(...nodes);

 const arc=summary.querySelector(".v");arc.getBoundingClientRect();arc.style.strokeDashoffset=100-score;
 let start;
 requestAnimationFrame(function tick(t){
  start??=t;const k=Math.min(1,(t-start)/1200);
  num.textContent=Math.round(score*k).toLocaleString("fa")+" از ۱۰۰";
  if(k<1)requestAnimationFrame(tick);
  else if(summary.isConnected){const r=arc.getBoundingClientRect();burst(r.x+r.width/2,r.y+r.height/2)}
 });
}
$("w-text").addEventListener("input",save);
$("w-own").addEventListener("input",()=>{try{localStorage.setItem(key()+":custom",$("w-own").value)}catch{}});
document.querySelectorAll("[data-w-char]").forEach(button=>button.addEventListener("click",()=>{
 const input=$("w-text");input.setRangeText(button.dataset.wChar,input.selectionStart,input.selectionEnd,"end");input.focus();save();
}));
$("writing-back").addEventListener("click",()=>{location.hash="#/writing"});
$("w-demo").addEventListener("click",()=>show({score:72,feedback:"این یک نمونه‌ی ثابت است و متن تو بررسی نشده.",criteria:{content_task:{label:"انجام وظیفه و محتوا",score:15,max:20},register:{label:"تناسب ارتباطی و نوع متن",score:8,max:10},coherence:{label:"انسجام و ساختار متن",score:16,max:20},vocabulary:{label:"دامنه و دقت واژگان",score:12,max:20},grammar:{label:"صحت و کنترل گرامر",score:14,max:20},orthography:{label:"املا و نشانه‌گذاری",score:7,max:10}},errors:[{wrong:"Ich habe nach Berlin gefahren.",right:"Ich bin nach Berlin gefahren.",why:"Perfekt فعل‌های حرکتی در این کاربرد با sein ساخته می‌شود."}],notes:[],corrected:"Ich bin nach Berlin gefahren."}));
$("w-check").addEventListener("click",async()=>{
 if(!API_URL)return message("سرویس بررسی هوشمند هنوز به این صفحه متصل نشده است.");
 const sent=key()+$("w-text").value;
 busy=true;count();document.body.classList.add("w-scanning");message("در حال بررسی متن…");
 try{
  const response=await fetch(API_URL,{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_PUBLIC_KEY,"Authorization":"Bearer "+SUPABASE_PUBLIC_KEY},signal:AbortSignal.timeout(125000),body:JSON.stringify({level,topic:$("w-own").hidden?list()[topic][0]:$("w-own").value,task:$("w-task").textContent,minimum_words:DATA[level].min,text:$("w-text").value})});
  const raw=await response.text();
  let data;
  try{data=JSON.parse(raw)}catch{
   throw new Error(`پاسخ سرور قابل‌خواندن نبود (HTTP ${response.status}). احتمالاً ارتباط با سرویس هوش مصنوعی بیش از حد طول کشیده است.`);
  }
  if(!response.ok)throw new Error(data.error||"خطای ارتباط با سرویس بررسی");
  if(sent===key()+$("w-text").value)show(data);
 }catch(error){message("بررسی انجام نشد: "+(error.message||"خطای نامشخص"))}
 finally{busy=false;count();document.body.classList.remove("w-scanning")}
});
document.querySelectorAll(".levels .lv").forEach(card=>card.addEventListener("click",event=>{
 const match=card.getAttribute("href").match(/^#\/writing\/(a1|a2|b1)$/i);
 if(!match)return;
 event.preventDefault();
 history.pushState(null,"",card.getAttribute("href"));
 const next=match[1].toLowerCase();
 if(level!==next)setLevel(next);
}));
window.addEventListener("hashchange",route);
window.addEventListener("popstate",route);
window.WortinWritingEditorReady=true;
route();
})();