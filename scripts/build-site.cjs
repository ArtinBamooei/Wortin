"use strict";
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");

const root=path.resolve(__dirname,"..");
const output=path.join(root,"_site");
const pages=["index.html","flashcards.html","quiz.html","writing.html"];
const sidebarPath=path.join(root,"components","wortin-sidebar.html");
const publicAssets=["assets/wortin-sidebar.css","assets/wortin-sidebar.js"];

const read=file=>fs.readFileSync(path.join(root,file),"utf8");
for(const file of [...pages,sidebarPath.replace(root+path.sep,""),...publicAssets]){
  if(!fs.existsSync(path.join(root,file)))throw new Error("Missing required site file: "+file);
}
const sidebar=read("components/wortin-sidebar.html");
const assetUrl=file=>{
  const hash=crypto.createHash("sha256").update(read(file)).digest("hex").slice(0,12);
  return "./"+file+"?v="+hash;
};

fs.rmSync(output,{recursive:true,force:true});
fs.mkdirSync(output,{recursive:true});

for(const page of pages){
  let html=read(page);
  const marker="<!-- WORTIN_SHARED_SIDEBAR -->";
  if(html.split(marker).length-1!==1)throw new Error(page+" must contain exactly one sidebar marker.");
  if((html.match(/<main\b/gi)||[]).length!==1)throw new Error(page+" must contain exactly one main element.");
  if(!html.includes("</head>")||!html.includes("</body>"))throw new Error(page+" has an incomplete document.");

  html=html.replace(marker,sidebar);
  if(/<meta\b[^>]*name=["']viewport["']/i.test(html)){
    html=html.replace(/<meta\b[^>]*name=["']viewport["'][^>]*>/i,
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
  }else{
    html=html.replace("</head>",'  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n</head>');
  }

  html=html.replace("</head>",
    '  <link rel="stylesheet" href="'+assetUrl("assets/wortin-sidebar.css")+'">\n</head>');
  html=html.replace("</body>",
    '  <script src="'+assetUrl("assets/wortin-sidebar.js")+'" defer></script>\n</body>');

  html=html.replace(/(<main\b[^>]*>)/i,
    '$1\n<header class="nv-mobile-bar"><button class="nv-burger" id="nvOpen" type="button" aria-label="باز کردن منو" aria-expanded="false" aria-controls="nv"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#n-menu"/></svg></button></header>');
  if((html.match(/class="nv"/g)||[]).length!==1)throw new Error(page+" must render one shared sidebar.");
  if(!html.includes('id="nvOpen"')||!html.includes('id="nvBack"'))throw new Error(page+" is missing mobile navigation controls.");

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
console.log("Built "+pages.length+" pages with a shared responsive sidebar and content-hashed assets.");
