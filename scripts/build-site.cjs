"use strict";
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");

const root=path.resolve(__dirname,"..");
const output=path.join(root,"_site");
const pages=["index.html","flashcards.html","quiz.html","writing.html"];
const publicAssets=["assets/wortin-sidebar.css","assets/wortin-sidebar.js"];
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const sidebar=read("components/wortin-sidebar.html");
const menuTargets=[...sidebar.matchAll(/data-page=["']([^"']+)["']/g)].map(match=>match[1]);
if(!menuTargets.length||new Set(menuTargets).size!==menuTargets.length)throw new Error("Shared navigation routes must be unique and non-empty.");
for(const target of menuTargets){
  if(!pages.includes(target))throw new Error("Shared navigation points to a page that is not built: "+target);
}
const startMarker="<!-- WORTIN_SHARED_SIDEBAR:BEGIN -->";
const endMarker="<!-- WORTIN_SHARED_SIDEBAR:END -->";
const assetUrl=file=>{
  const hash=crypto.createHash("sha256").update(read(file)).digest("hex").slice(0,12);
  return "./"+file+"?v="+hash;
};

for(const file of [...pages,"components/wortin-sidebar.html",...publicAssets]){
  if(!fs.existsSync(path.join(root,file)))throw new Error("Missing required site file: "+file);
}
fs.rmSync(output,{recursive:true,force:true});
fs.mkdirSync(output,{recursive:true});

function syncSidebar(html,page){
  const starts=html.split(startMarker).length-1;
  const ends=html.split(endMarker).length-1;
  if(starts!==1||ends!==1)throw new Error(page+" must contain exactly one pair of shared sidebar markers.");
  const start=html.indexOf(startMarker)+startMarker.length;
  const end=html.indexOf(endMarker);
  if(end<start)throw new Error(page+" has malformed shared sidebar markers.");
  return html.slice(0,start)+"\n"+sidebar+"\n"+html.slice(end);
}
function inlineSharedStylesheet(html,page){
  const tags=[...html.matchAll(/<link\b[^>]*>/gi)]
    .filter(match=>/href=["'][^"']*wortin-sidebar\.css(?:\?[^"']*)?["']/i.test(match[0]));
  if(tags.length>1)throw new Error(page+" has duplicated shared CSS links.");
  const style='<style id="wortin-shared-layout">\n'+read("assets/wortin-sidebar.css")+'\n</style>';
  if(tags.length===1)return html.replace(tags[0][0],style);
  if(!html.includes("</head>"))throw new Error(page+" is missing </head>.");
  return html.replace("</head>","  "+style+"\n</head>");
}
function upsertAsset(html,kind,url,page){
  const isCss=kind==="css";
  const tags=[...html.matchAll(isCss?/<link\b[^>]*>/gi:/<script\b[^>]*>[^<]*<\/script>/gi)]
    .filter(match=>isCss?/href=["'][^"']*wortin-sidebar\.css(?:\?[^"']*)?["']/i.test(match[0]):/src=["'][^"']*wortin-sidebar\.js(?:\?[^"']*)?["']/i.test(match[0]));
  if(tags.length>1)throw new Error(page+" has duplicated shared "+kind+" assets.");
  const tag=isCss?'<link rel="stylesheet" href="'+url+'">':'<script src="'+url+'" defer></script>';
  if(tags.length===1)return html.replace(tags[0][0],tag);
  const close=isCss?"</head>":"</body>";
  if(!html.includes(close))throw new Error(page+" is missing "+close+".");
  return html.replace(close,"  "+tag+"\n"+close);
}
for(const page of pages){
  let html=read(page);
  html=syncSidebar(html,page);
  const appTags=[...html.matchAll(/<div\\b[^>]*class=["'][^"']*\\bapp\\b[^"']*\\bwortin-layout\\b[^"']*["'][^>]*>/gi)];
  if(appTags.length!==1)throw new Error(page+" must contain exactly one shared application layout.");
  const appTag=appTags[0][0];
  const taggedApp=/\\bdata-page=["'][^"']*["']/i.test(appTag)
    ?appTag.replace(/\\bdata-page=["'][^"']*["']/i,'data-page="'+page+'"')
    :appTag.replace(/>$/,' data-page="'+page+'">');
  html=html.replace(appTag,taggedApp);
  if((html.match(/<main\b/gi)||[]).length!==1)throw new Error(page+" must contain exactly one main element.");
  if((html.match(/<aside\b(?=[^>]*\bid=["']nv["'])[^>]*>/gi)||[]).length!==1)throw new Error(page+" must render exactly one shared sidebar.");
  if((html.match(/\bid=["']nvBack["']/gi)||[]).length!==1)throw new Error(page+" must render exactly one sidebar backdrop.");
  const burgerCount=(html.match(/\bid=["']nvOpen["']/gi)||[]).length;
  if(burgerCount===0)html=html.replace(/(<main\b[^>]*>)/i,"$1\n"+'__MOBILE_BAR__');
  else if(burgerCount!==1)throw new Error(page+" must render exactly one mobile menu button.");
  html=html.replace("__MOBILE_BAR__",'<header class="nv-mobile-bar"><button class="nv-burger" id="nvOpen" type="button" aria-label="باز کردن منو" aria-expanded="false" aria-controls="nv"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#n-menu"/></svg></button></header>');
  html=inlineSharedStylesheet(html,page);
  html=upsertAsset(html,"js",assetUrl("assets/wortin-sidebar.js"),page);
  if(!html.includes("</head>")||!html.includes("</body>"))throw new Error(page+" has an incomplete document.");
  fs.writeFileSync(path.join(output,page),html,"utf8");
}
for(const asset of publicAssets){
  const destination=path.join(output,asset);
  fs.mkdirSync(path.dirname(destination),{recursive:true});
  fs.copyFileSync(path.join(root,asset),destination);
}
for(const optional of ["404.html","robots.txt","sitemap.xml"]){
  const source=path.join(root,optional);
  if(fs.existsSync(source))fs.copyFileSync(source,path.join(output,optional));
}
console.log("Built "+pages.length+" pages with embedded shared navigation, responsive drawer controls and content-hashed assets.");
