"use strict";
const fs=require("node:fs");
const zlib=require("node:zlib");
const path=require("node:path");
const crypto=require("node:crypto");

const root=path.resolve(__dirname,"..");
const output=path.join(root,"_site");
const pages=["index.html","flashcards.html","quiz.html","writing.html","dictionary.html"];
const publicAssets=["assets/wortin-sidebar.css","assets/wortin-sidebar.js","assets/writing-editor.css","assets/writing-editor.js","assets/wortin-loader.js","assets/wortin-gate.svg","assets/brandenburg-gate.svg","favicon.svg"];
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const readPage=file=>file==="dictionary.html"
  ? zlib.gunzipSync(fs.readFileSync(path.join(root,"sources/dictionary.html.gz"))).toString("utf8")
  : read(file);
const sidebar=read("components/wortin-sidebar.html");
const startMarker="<!-- WORTIN_SHARED_SIDEBAR:BEGIN -->";
const endMarker="<!-- WORTIN_SHARED_SIDEBAR:END -->";
const spacingScale=[4,8,16,24,48,96];
function normalizeSpacingScale(source){
  return source.replace(/((?:row-gap|column-gap|gap)\\s*:\\s*)([^;}]+)([;}])/gi,(_,property,value,end)=>{
    const normalized=value.replace(/(-?\\d+(?:\\.\\d+)?)px/gi,(token,raw)=>{
      const amount=Number(raw);
      const nearest=spacingScale.reduce((best,candidate)=>Math.abs(candidate-amount)<Math.abs(best-amount)?candidate:best,spacingScale[0]);
      return nearest+"px";
    });
    return property+normalized+end;
  });
}
const assetUrl=file=>{
  const hash=crypto.createHash("sha256").update(read(file)).digest("hex").slice(0,12);
  return "./"+file+"?v="+hash;
};

for(const file of [...pages.filter(page=>page!=="dictionary.html"),"sources/dictionary.html.gz","components/wortin-sidebar.html",...publicAssets]){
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
function upsertWritingCss(html,page){
  const tags=[...html.matchAll(/<link\b[^>]*>/gi)]
    .filter(match=>/href=["'][^"']*writing-editor\.css(?:\?[^"']*)?["']/i.test(match[0]));
  if(tags.length>1)throw new Error(page+" has duplicated writing editor stylesheets.");
  const tag='<link rel="stylesheet" href="'+assetUrl("assets/writing-editor.css")+'">';
  if(tags.length===1)return html.replace(tags[0][0],tag);
  if(!html.includes("</head>"))throw new Error(page+" is missing </head>.");
  return html.replace("</head>","  "+tag+"\n</head>");
}
function upsertWritingJs(html,page){
  const tags=[...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)]
    .filter(match=>/src=["'][^"']*writing-editor\.js(?:\?[^"']*)?["']/i.test(match[0]));
  if(tags.length!==1)throw new Error(page+" must include exactly one writing editor script.");
  const tag='<script src="'+assetUrl("assets/writing-editor.js")+'" defer></script>';
  return html.replace(tags[0][0],tag);
}
function versionBrandenburgAsset(html){
  const url=assetUrl("assets/brandenburg-gate.svg");
  return html.replace(/(src=["'])\.\/assets\/brandenburg-gate\.svg(?:\?[^"']*)?(["'])/gi,"$1"+url+"$2");
}
function upsertDatabaseLoader(html,page){
  const legacy='<script src="./assets/wortin-gate-loader.js?v=20261224-3"></script>';
  html=html.replace(legacy,"");
  if(html.includes("wortin-gate-loader.js"))throw new Error(page+" still references the legacy database loader.");
  const original='<script src="./assets/wortin-loader.js"></script>';
  const count=html.split(original).length-1;
  if(count!==1)throw new Error(page+" must include exactly one database loader before its inline application script.");
  const tag='<script src="'+assetUrl("assets/wortin-loader.js")+'"></script>';
  return html.replace(original,tag);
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
  let html=readPage(page);
  html=syncSidebar(html,page);
  if((html.match(/<main\b/gi)||[]).length!==1)throw new Error(page+" must contain exactly one main element.");
  if((html.match(/<aside\b(?=[^>]*\bid=["']nv["'])[^>]*>/gi)||[]).length!==1)throw new Error(page+" must render exactly one shared sidebar.");
  if((html.match(/\bid=["']nvBack["']/gi)||[]).length!==1)throw new Error(page+" must render exactly one sidebar backdrop.");
  const burgerCount=(html.match(/\bid=["']nvOpen["']/gi)||[]).length;
  if(burgerCount===0)html=html.replace(/(<main\b[^>]*>)/i,"$1\n"+'__MOBILE_BAR__');
  else if(burgerCount!==1)throw new Error(page+" must render exactly one mobile menu button.");
  html=html.replace("__MOBILE_BAR__",'<header class="nv-mobile-bar"><button class="nv-burger" id="nvOpen" type="button" aria-label="باز کردن منو" aria-expanded="false" aria-controls="nv"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#n-menu"/></svg></button></header>');
  html=upsertAsset(html,"css",assetUrl("assets/wortin-sidebar.css"),page);
  if(page==="writing.html"){html=upsertWritingCss(html,page);html=upsertWritingJs(html,page);}
  if(page==="index.html")html=versionBrandenburgAsset(html);
  if(page==="flashcards.html")html=upsertDatabaseLoader(html,page);
  html=upsertAsset(html,"js",assetUrl("assets/wortin-sidebar.js"),page);
  if(!html.includes("wortin-sidebar.js")){
    html=html.replace("</body>",'  <script src="'+assetUrl("assets/wortin-sidebar.js")+'" defer></script>\n</body>');
  }
  if(!html.includes("wortin-sidebar.js"))throw new Error(page+" is missing the shared navigation controller.");
  if(!html.includes("</head>")||!html.includes("</body>"))throw new Error(page+" has an incomplete document.");
  html=normalizeSpacingScale(html);
  fs.writeFileSync(path.join(output,page),html,"utf8");
}
for(const asset of publicAssets){
  const destination=path.join(output,asset);
  fs.mkdirSync(path.dirname(destination),{recursive:true});
  const content=asset==="assets/wortin-loader.js"
    ? read(asset).replace("__WORTIN_GATE_ASSET_URL__",assetUrl("assets/wortin-gate.svg"))
    : read(asset);
  if(asset.endsWith(".css"))content=normalizeSpacingScale(content);
  fs.writeFileSync(destination,content,"utf8");
}
for(const optional of ["404.html","robots.txt","sitemap.xml"]){
  const source=path.join(root,optional);
  if(fs.existsSync(source))fs.copyFileSync(source,path.join(output,optional));
}
console.log("Built "+pages.length+" pages with embedded shared navigation, responsive drawer controls and content-hashed assets.");
