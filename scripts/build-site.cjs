"use strict";
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),output=path.join(root,"_site");
const pages=["index.html","flashcards.html","quiz.html","writing.html"];
const sidebarPath=path.join(root,"components","wortin-sidebar.html");
const publicAssets=["assets/wortin-sidebar.css","assets/wortin-sidebar.js"];
if(!fs.existsSync(sidebarPath))throw new Error("Missing shared sidebar component.");
const sidebar=fs.readFileSync(sidebarPath,"utf8");
for(const file of [...pages,...publicAssets])if(!fs.existsSync(path.join(root,file)))throw new Error("Missing required site file: "+file);
fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
for(const page of pages){
 let html=fs.readFileSync(path.join(root,page),"utf8");
 const marker="<!-- WORTIN_SHARED_SIDEBAR -->";
 if(html.split(marker).length-1!==1)throw new Error(page+" must contain exactly one sidebar marker.");
 html=html.replace(marker,sidebar);
 if(!html.includes("</head>")||!html.includes("</body>"))throw new Error(page+" has an incomplete document.");
 html=html.replace("</head>",'  <link rel="stylesheet" href="./assets/wortin-sidebar.css">\n</head>');
 html=html.replace("</body>",'  <script src="./assets/wortin-sidebar.js" defer></script>\n</body>');
 html=html.replace(/(<main\b[^>]*>)/i,'$1\n<header class="nv-mobile-bar"><button class="nv-burger" id="nvOpen" type="button" aria-label="باز کردن منو" aria-expanded="false"><svg viewBox="0 0 24 24"><use href="#n-menu"/></svg></button></header>');
 if((html.match(/class="nv"/g)||[]).length!==1)throw new Error(page+" must contain one sidebar.");
 fs.writeFileSync(path.join(output,page),html,"utf8");
}
for(const asset of publicAssets){const dest=path.join(output,asset);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,asset),dest);}
for(const optional of ["404.html","robots.txt","sitemap.xml"])if(fs.existsSync(path.join(root,optional)))fs.copyFileSync(path.join(root,optional),path.join(output,optional));
console.log("Built pages with the supplied shared .nv sidebar: "+pages.join(", "));
