"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"..");
const pages=["index.html","flashcards.html","quiz.html","writing.html"];
const errors=[];
const fail=message=>errors.push(message);
const read=file=>fs.existsSync(path.join(root,file))?fs.readFileSync(path.join(root,file),"utf8"):"";

const component=read("components/wortin-sidebar.html");
const css=read("assets/wortin-sidebar.css");
const js=read("assets/wortin-sidebar.js");
const build=read("scripts/build-site.cjs");

for(const file of ["components/wortin-sidebar.html","assets/wortin-sidebar.css","assets/wortin-sidebar.js","scripts/build-site.cjs"]){
  if(!read(file))fail("Missing required shared file: "+file);
}
for(const label of ["داشبورد","یادگیری","فلش‌کارت‌ها","آزمون واژگان","یادگیری روزانه","شنیداری","نوشتن متن","آزمون","واژگان من","پیشرفت من","تنظیمات","پروفایل"]){
  if(!component.includes(label))fail("Sidebar is missing label: "+label);
}
for(const href of ["./index.html","./flashcards.html","./quiz.html","./writing.html"]){
  if(!component.includes('href="'+href+'"'))fail("Sidebar route missing: "+href);
}
for(const rule of ["grid-template-columns:var(--nv-w) minmax(0,1fr)","@media(max-width:1180px)","@media(max-width:680px)","body.nv-open .app.wortin-layout>.nv"]){
  if(!css.includes(rule))fail("Responsive layout rule missing: "+rule);
}
if(!js.includes("max-width:1180px")||!js.includes("sidebar.inert"))fail("Sidebar behavior is not synchronized with the responsive breakpoint.");
if(!build.includes("createHash")||!build.includes("viewport-fit=cover"))fail("Build output must version shared assets and normalize the viewport.");

try{
  new vm.Script(js,{filename:"assets/wortin-sidebar.js"});
  new vm.Script(build,{filename:"scripts/build-site.cjs"});
}catch(error){fail(error.message);}

for(const page of pages){
  const html=read(page);
  if(!html){fail("Missing page: "+page);continue;}
  if(html.split("<!-- WORTIN_SHARED_SIDEBAR -->").length-1!==1)fail(page+": shared sidebar marker missing or duplicated.");
  if(!html.includes('<div class="app wortin-layout">'))fail(page+": shared app layout missing.");
  if(!/<meta\s+name=["']viewport["']\s+content=["']width=device-width/i.test(html))fail(page+": responsive viewport meta is missing.");
  if((html.match(/<main\b/gi)||[]).length!==1)fail(page+": exactly one main element is required.");
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(/\bsrc\s*=/.test(match[1])||!match[2].trim())continue;
    try{new vm.Script(match[2],{filename:page+":inline"});}catch(error){fail(page+": "+error.message);}
  }
}

if(errors.length){errors.forEach(error=>console.error(error));process.exit(1);}
console.log("Validated shared navigation, responsive breakpoints, viewport metadata and inline JavaScript across all four pages.");
