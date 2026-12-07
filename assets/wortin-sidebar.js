"use strict";
(()=>{
 const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
 const current=location.pathname.split("/").pop()||"index.html";
 $$(".nv [data-page]").forEach(a=>{
   if(a.dataset.page===current){a.classList.add("is-active");a.setAttribute("aria-current","page");const g=a.closest(".nv-g");if(g){g.classList.add("is-open");const b=$("button",g);b.setAttribute("aria-expanded","true")}}
 });
 $$(".nv-g>button").forEach(b=>b.addEventListener("click",()=>{
   const g=b.parentElement,open=!g.classList.contains("is-open");
   g.classList.toggle("is-open",open);b.setAttribute("aria-expanded",String(open));
 }));
 const setDrawer=open=>{document.body.classList.toggle("nv-open",open);const b=$("#nvOpen");if(b)b.setAttribute("aria-expanded",String(open));};
 const open=$("#nvOpen"),back=$("#nvBack");
 if(open)open.addEventListener("click",()=>setDrawer(true));
 if(back)back.addEventListener("click",()=>setDrawer(false));
 addEventListener("keydown",e=>{if(e.key==="Escape")setDrawer(false)});
 $$(".nv a").forEach(a=>a.addEventListener("click",()=>setDrawer(false)));
 matchMedia("(min-width:901px)").addEventListener("change",()=>setDrawer(false));
})();
