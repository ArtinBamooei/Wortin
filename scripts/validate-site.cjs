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
const dbLoader=read("assets/wortin-loader.js");
const flashcards=read("flashcards.html");
const startMarker="<!-- WORTIN_SHARED_SIDEBAR:BEGIN -->";
const endMarker="<!-- WORTIN_SHARED_SIDEBAR:END -->";
const availablePages=new Set(pages);

for(const file of ["components/wortin-sidebar.html","assets/wortin-sidebar.css","assets/wortin-sidebar.js","assets/wortin-loader.js","scripts/build-site.cjs"]){
  if(!read(file))fail("Missing required shared file: "+file);
}
for(const label of ["داشبورد","یادگیری","فلش‌کارت‌ها","آزمون واژگان","یادگیری روزانه","شنیداری","نوشتن متن","آزمون","واژگان من","پیشرفت من","تنظیمات","پروفایل"]){
  if(!component.includes(label))fail("Sidebar is missing label: "+label);
}
for(const href of ["./index.html","./flashcards.html","./quiz.html","./writing.html"]){
  if(!component.includes('href="'+href+'"'))fail("Sidebar route missing: "+href);
}
for(const match of component.matchAll(/href=["']\.\/([^"']+)["']/g)){
  if(!availablePages.has(match[1]))fail("Sidebar links to a page that is not published: "+match[1]);
}
for(const rule of ["grid-template-columns:var(--nv-w) minmax(0,1fr)","@media(max-width:1180px)","@media(max-width:680px)","body.nv-open .app.wortin-layout>.nv"]){
  if(!css.includes(rule))fail("Responsive layout rule missing: "+rule);
}
if(css.includes("inset:auto!important"))fail("Desktop sidebar must not reset sticky offsets with inset:auto.");
if(!js.includes("max-width:1180px")||!js.includes("sidebar.inert"))fail("Sidebar behavior is not synchronized with the responsive breakpoint.");
if(!build.includes("createHash")||!build.includes(startMarker)||!build.includes("wortin-sidebar.js"))fail("Build output must synchronize the shared component and version shared assets.");
if(!build.includes('assets/wortin-loader.js')||!build.includes('upsertDatabaseLoader'))fail("The database loader must be copied and content-versioned in the production build.");
if(!flashcards.includes('wortin-loader.js')||flashcards.includes('wortin-gate-loader.js'))fail("The flashcard page must use the shared shimmer loader without the legacy override.");
if(!dbLoader.includes("className='wfc-skel'")||!dbLoader.includes("@keyframes wfc-sk"))fail("The supplied flashcard shimmer animation is not wired into the database loader.");


try{
  new vm.Script(js,{filename:"assets/wortin-sidebar.js"});
  new vm.Script(dbLoader,{filename:"assets/wortin-loader.js"});
  new vm.Script(build,{filename:"scripts/build-site.cjs"});
}catch(error){fail(error.message);}

for(const page of pages){
  const html=read(page);
  if(!html){fail("Missing page: "+page);continue;}
  if(html.split(startMarker).length-1!==1||html.split(endMarker).length-1!==1)fail(page+": shared sidebar markers are missing or duplicated.");
  else{
    const embedded=html.slice(html.indexOf(startMarker)+startMarker.length,html.indexOf(endMarker)).trim();
    if(embedded!==component.trim())fail(page+": embedded sidebar is out of sync with the shared component.");
  }
  if(html.includes("<!-- WORTIN_SHARED_SIDEBAR -->"))fail(page+": raw sidebar placeholder must not be published.");
  if((html.match(/<aside\b(?=[^>]*\bid=["']nv["'])[^>]*>/gi)||[]).length!==1)fail(page+": exactly one rendered sidebar is required.");
  if((html.match(/\bid=["']nvOpen["']/gi)||[]).length!==1)fail(page+": mobile navigation button is missing or duplicated.");
  if((html.match(/\bid=["']nvBack["']/gi)||[]).length!==1)fail(page+": mobile navigation backdrop is missing or duplicated.");
  if(!/<link[^>]*href=["'][^"']*wortin-sidebar\.css/i.test(html))fail(page+": shared responsive stylesheet is missing.");
  if(!/<script[^>]*src=["'][^"']*wortin-sidebar\.js/i.test(html))fail(page+": shared navigation script is missing.");
  if(!/<meta\s+name=["']viewport["']\s+content=["']width=device-width/i.test(html))fail(page+": responsive viewport meta is missing.");
  if((html.match(/<main\b/gi)||[]).length!==1)fail(page+": exactly one main element is required.");
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(/\bsrc\s*=/.test(match[1])||!match[2].trim())continue;
    try{new vm.Script(match[2],{filename:page+":inline"});}catch(error){fail(page+": "+error.message);}
  }
}

if(errors.length){errors.forEach(error=>console.error(error));process.exit(1);}
console.log("Validated rendered shared navigation, responsive layout, page routes, assets and inline JavaScript across all four pages.");
