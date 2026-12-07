"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,".."),pages=["index.html","flashcards.html","quiz.html","writing.html"],errors=[];
const fail=m=>errors.push(m),read=p=>fs.existsSync(path.join(root,p))?fs.readFileSync(path.join(root,p),"utf8"):"";
const component=read("components/wortin-sidebar.html"),css=read("assets/wortin-sidebar.css"),js=read("assets/wortin-sidebar.js"),build=read("scripts/build-site.cjs");
for(const p of ["components/wortin-sidebar.html","assets/wortin-sidebar.css","assets/wortin-sidebar.js"])if(!read(p))fail("Missing shared sidebar file: "+p);
for(const label of ["داشبورد","یادگیری","فلش‌کارت‌ها","آزمون واژگان","یادگیری روزانه","شنیداری","نوشتن متن","آزمون","واژگان من","پیشرفت من","تنظیمات","پروفایل"])if(!component.includes(label))fail("Sidebar is missing: "+label);
for(const href of ["./index.html","./flashcards.html","./quiz.html","./writing.html"])if(!component.includes('href="'+href+'"'))fail("Sidebar route missing: "+href);
if(!css.includes(".nv{")||!css.includes("@media(max-width:900px)")||!css.includes(".nv-burger"))fail("Sidebar CSS is missing desktop/mobile styling.");
try{new vm.Script(js,{filename:"assets/wortin-sidebar.js"});new vm.Script(build,{filename:"scripts/build-site.cjs"});}catch(e){fail(e.message);}
for(const page of pages){
 const html=read(page);if(!html)fail("Missing page: "+page);
 if(html.split("<!-- WORTIN_SHARED_SIDEBAR -->").length-1!==1)fail(page+": shared sidebar marker missing or duplicated.");
 if(!html.includes('<div class="app wortin-layout">'))fail(page+": shared app layout missing.");
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/\bsrc\s*=/.test(m[1])||!m[2].trim())continue;try{new vm.Script(m[2],{filename:page+":inline"});}catch(e){fail(page+": "+e.message);}}
}
if(errors.length){errors.forEach(e=>console.error(e));process.exit(1);}
console.log("Validated shared .nv sidebar source and inline JavaScript across all four pages.");
