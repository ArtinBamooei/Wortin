"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),zlib=require("node:zlib");
const root=path.resolve(__dirname,"..");
const pages=["index.html","flashcards.html","quiz.html","writing.html","dictionary.html"];
const errors=[];
const fail=message=>errors.push(message);
const read=file=>fs.existsSync(path.join(root,file))?fs.readFileSync(path.join(root,file),"utf8"):"";
const readPage=file=>file==="dictionary.html"
  ? (read("sources/dictionary.html.gz")?zlib.gunzipSync(fs.readFileSync(path.join(root,"sources/dictionary.html.gz"))).toString("utf8"):"")
  : read(file);

const component=read("components/wortin-sidebar.html");
const css=read("assets/wortin-sidebar.css");
const js=read("assets/wortin-sidebar.js");
const build=read("scripts/build-site.cjs");
const dbLoader=read("assets/wortin-loader.js");
const gateSvg=read("assets/wortin-gate.svg");
const flashcards=read("flashcards.html");
const dictionary=readPage("dictionary.html");
const startMarker="<!-- WORTIN_SHARED_SIDEBAR:BEGIN -->";
const endMarker="<!-- WORTIN_SHARED_SIDEBAR:END -->";
const availablePages=new Set(pages);

for(const file of ["components/wortin-sidebar.html","sources/dictionary.html.gz","assets/wortin-sidebar.css","assets/wortin-sidebar.js","assets/wortin-loader.js","assets/wortin-gate.svg","scripts/build-site.cjs"]){
  if(!read(file))fail("Missing required shared file: "+file);
}
for(const label of ["داشبورد","یادگیری","فلش‌کارت‌ها","آزمون واژگان","یادگیری روزانه","شنیداری","نوشتن متن","دیکشنری","آزمون","واژگان من","پیشرفت من","تنظیمات","پروفایل"]){
  if(!component.includes(label))fail("Sidebar is missing label: "+label);
}
for(const href of ["./index.html","./flashcards.html","./dictionary.html","./quiz.html","./writing.html"]){
  if(!component.includes('href="'+href+'"'))fail("Sidebar route missing: "+href);
}
for(const match of component.matchAll(/href=["']\.\/([^"']+)["']/g)){
  if(!availablePages.has(match[1]))fail("Sidebar links to a page that is not published: "+match[1]);
}
for(const rule of ["grid-template-columns:var(--nv-w) minmax(0,1fr)","@media(max-width:1180px)","@media(max-width:680px)","body.nv-open .app.wortin-layout>.nv"]){
  if(!css.includes(rule))fail("Responsive layout rule missing: "+rule);
}
if(css.includes("inset:auto!important"))fail("Desktop sidebar must not reset sticky offsets with inset:auto.");
if(!dictionary.includes("const URL_=")||!dictionary.includes("meaning_fa")||!dictionary.includes('id="q"')||!dictionary.includes("speechSynthesis"))fail("The Dictionary page must preserve Supabase search, Persian meanings, and pronunciation.");
if(!js.includes("max-width:1180px")||!js.includes("sidebar.inert"))fail("Sidebar behavior is not synchronized with the responsive breakpoint.");
if(!build.includes("createHash")||!build.includes(startMarker)||!build.includes("wortin-sidebar.js"))fail("Build output must synchronize the shared component and version shared assets.");
if(!build.includes('assets/wortin-loader.js')||!build.includes('assets/wortin-gate.svg')||!build.includes('__WORTIN_GATE_ASSET_URL__')||!build.includes('upsertDatabaseLoader'))fail("The database loader and its content-versioned gate animation must be copied into the production build.");
if(!flashcards.includes('wortin-loader.js')||flashcards.includes('wortin-gate-loader.js'))fail("The flashcard page must use the shared database loader without the legacy override.");
if(!dbLoader.includes("className='wfc-gate'")||!dbLoader.includes("__WORTIN_GATE_ASSET_URL__")||dbLoader.includes("wfc-skel"))fail("The supplied Brandenburg Gate animation is not wired into the database loader.");
if(!gateSvg.includes('<svg')||!gateSvg.includes('@keyframes wg-up')||!gateSvg.includes('class="wg-sl"')||!gateSvg.includes('واژه‌هایت دارند آماده می‌شوند'))fail("The original animated Brandenburg Gate SVG is incomplete.");


try{
  new vm.Script(js,{filename:"assets/wortin-sidebar.js"});
  new vm.Script(dbLoader,{filename:"assets/wortin-loader.js"});
  new vm.Script(build,{filename:"scripts/build-site.cjs"});
}catch(error){fail(error.message);}

for(const page of pages){
  const html=readPage(page);
  if(!html){fail("Missing page: "+page);continue;}
  if(html.split(startMarker).length-1!==1||html.split(endMarker).length-1!==1)fail(page+": shared sidebar markers are missing or duplicated.");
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

function validateCssStructure(source,label){
  let depth=0,quote="",comment=false,escaped=false;
  for(let i=0;i<source.length;i++){
    const char=source[i],next=source[i+1];
    if(comment){if(char==="*"&&next==="/"){comment=false;i++;}continue;}
    if(quote){if(escaped){escaped=false;continue;}if(char==="\\\\"){escaped=true;continue;}if(char===quote)quote="";continue;}
    if(char==="/"&&next==="*"){comment=true;i++;continue;}
    if(char==="\\"\\"||char==="\\'"){quote=char;continue;}
    if(char==="{")depth++;
    if(char==="}"){depth--;if(depth<0){fail(label+" has an unexpected closing CSS brace.");return;}}
  }
  if(depth!==0||quote||comment)fail(label+" has an incomplete CSS block, string or comment.");
}

const publishedAssetsMatch=build.match(/const publicAssets=\\[([^\\]]+)\\]/);
const publishedAssets=new Set(publishedAssetsMatch?[...publishedAssetsMatch[1].matchAll(/["']([^"']+)["']/g)].map(match=>match[1]):[]);
if(!publishedAssetsMatch)fail("The production asset manifest is missing.");
if(!publishedAssets.has("assets/brandenburg-gate.svg"))fail("The dashboard Brandenburg Gate SVG must be included in the production asset manifest.");
if(!build.includes("upsertWritingJs")||!build.includes('assetUrl("assets/writing-editor.js")'))fail("The writing editor JavaScript must use content-hashed cache versioning.");

for(const file of ["assets/wortin-sidebar.js","assets/writing-editor.js","assets/wortin-loader.js","assets/wortin-gate-loader.js"]){
  const source=read(file);
  if(!source)continue;
  try{new vm.Script(source,{filename:file});}catch(error){fail(file+": "+error.message);}
}
for(const file of ["assets/wortin-sidebar.css","assets/writing-editor.css"]){
  const source=read(file);
  if(source)validateCssStructure(source,file);
}

for(const page of [...pages,"404.html"]){
  const html=page==="404.html"?read("404.html"):readPage(page);
  if(!html)continue;
  if(!/<meta\\s+name=["']theme-color["']/i.test(html))fail(page+": theme-color metadata is missing.");
  const ids=[...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match=>match[1]);
  const duplicateIds=ids.filter((id,index)=>ids.indexOf(id)!==index);
  if(duplicateIds.length)fail(page+": duplicate IDs: "+[...new Set(duplicateIds)].join(", "));
  for(const style of html.matchAll(/<style\\b[^>]*>([\\s\\S]*?)<\\/style>/gi))validateCssStructure(style[1],page+" inline stylesheet");
  for(const reference of html.matchAll(/(?:src|href)=["'](\\.{1,2}\\/[^"'?#]+)(?:\\?[^"']*)?(?:#[^"']*)?["']/gi)){
    const local=reference[1].replace(/^\\.\\//,"");
    if(local.startsWith("assets/")){
      if(!read(local))fail(page+": references a missing asset: "+local);
      if(!publishedAssets.has(local))fail(page+": references an asset not copied to the production build: "+local);
    }else if(!local.includes("/")&&!availablePages.has(local)&&local!=="favicon.svg"){
      fail(page+": references an unpublished local page: "+local);
    }
  }
}

if(errors.length){errors.forEach(error=>console.error(error));process.exit(1);}
console.log("Validated rendered shared navigation, responsive layout, page routes, assets and inline JavaScript across all five pages.");
