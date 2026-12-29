"use strict";

const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const fs=require("node:fs");

const BASE_URL=(process.env.WORTIN_TEST_URL||"http://127.0.0.1:4173/").replace(/\/?$/,"/");
const fa=value=>String(value).replace(/[0-9]/g,digit=>"۰۱۲۳۴۵۶۷۸۹"[digit]);
const latin=value=>String(value).replace(/[۰-۹]/g,digit=>"۰۱۲۳۴۵۶۷۸۹".indexOf(digit)).replace(/[٠-٩]/g,digit=>"٠١٢٣٤٥٦٧٨٩".indexOf(digit));
const VIEWPORTS=[320,360,390,430,680,720,768,900,1024,1100,1180,1181,1280,1440,1920];
const EXPECTED_MENU=["داشبورد","یادگیری","فلش‌کارت‌ها","دیکشنری","آزمون واژگان","یادگیری روزانه","شنیداری","نوشتن متن","آزمون","واژگان من","پیشرفت من","تنظیمات","پروفایل"];

async function assertSharedSidebar(page,activeLabel){
  const sidebar=page.locator(".nv");
  assert.equal(await sidebar.count(),1,"Every page must render exactly one shared sidebar.");

  const labels=await sidebar.locator(".nv-i, .nv-s").evaluateAll(nodes=>
    nodes.map(node=>node.innerText.trim().replace(/\s+/g," "))
  );
  assert.deepEqual(labels,EXPECTED_MENU,"Sidebar labels and order must match the shared navigation.");

  const current=sidebar.locator('[aria-current="page"]');
  assert.equal(await current.count(),1,"Exactly one route must be active.");
  assert.equal((await current.innerText()).trim(),activeLabel);
  assert.equal(await current.evaluate(node=>node.classList.contains("is-active")),true);

  const width=page.viewportSize()?.width||1440;
  const toggle=sidebar.locator(".nv-g > button");
  assert.equal(await toggle.getAttribute("aria-expanded"),"true");

  if(width>1180){
    const boxes=await page.evaluate(()=>({
      sidebar:document.querySelector(".nv").getBoundingClientRect().toJSON(),
      main:document.querySelector(".app > .main").getBoundingClientRect().toJSON()
    }));
    assert.ok(boxes.sidebar.left>=boxes.main.right,"Desktop sidebar must remain to the right of the content.");
    assert.ok(boxes.sidebar.right<=width+1,"Desktop sidebar must stay inside the viewport.");
    assert.equal(await sidebar.evaluate(node=>getComputedStyle(node).position),"sticky");
    assert.equal(await page.locator("#nvOpen").evaluate(node=>getComputedStyle(node).display),"none");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"),"false");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"),"true");
  }else{
    assert.equal(await sidebar.evaluate(node=>getComputedStyle(node).position),"fixed");
    assert.equal(await sidebar.getAttribute("aria-hidden"),"true");
    assert.equal(await sidebar.evaluate(node=>node.inert),true);
    assert.notEqual(await page.locator(".nv-mobile-bar").evaluate(node=>getComputedStyle(node).display),"none");
    await page.locator("#nvOpen").click();
    await page.waitForFunction(()=>document.body.classList.contains("nv-open"));
    assert.equal(await sidebar.getAttribute("aria-hidden"),"false");
    assert.equal(await sidebar.evaluate(node=>node.inert),false);
    await page.waitForFunction(()=>{const r=document.querySelector(".nv").getBoundingClientRect();return r.left>=-1&&r.right<=window.innerWidth+1;},null,{timeout:4000});
    const opened=await sidebar.evaluate(node=>node.getBoundingClientRect().toJSON());
    assert.ok(opened.left>=-1&&opened.right<=width+1,"Opened mobile drawer must fit inside the viewport.");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"),"false");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"),"true");
    await page.locator("#nvBack").click({position:{x:8,y:200}});
    await page.waitForFunction(()=>!document.body.classList.contains("nv-open"));
    assert.equal(await sidebar.getAttribute("aria-hidden"),"true");
    assert.equal(await sidebar.evaluate(node=>node.inert),true);
  }
}

async function assertResponsiveLayout(page,width,name){
  await page.setViewportSize({width,height:844});
  await page.waitForTimeout(25);
  const metrics=await page.evaluate(()=>({
    viewport:document.documentElement.clientWidth,
    document:document.documentElement.scrollWidth,
    app:document.querySelector(".app.wortin-layout")?.getBoundingClientRect().toJSON(),
    main:document.querySelector(".app.wortin-layout > .main")?.getBoundingClientRect().toJSON(),
    sidebar:document.querySelector(".nv")?.getBoundingClientRect().toJSON(),
    sidebarPosition:getComputedStyle(document.querySelector(".nv")).position,
    mobileBar:getComputedStyle(document.querySelector(".nv-mobile-bar")).display,
    burger:getComputedStyle(document.querySelector("#nvOpen")).display,
    mainChildren:Array.from(document.querySelector(".app.wortin-layout > .main").children).map(node=>{
      const r=node.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};
    })
  }));
  assert.ok(metrics.document<=metrics.viewport+1,
    name+" has horizontal document overflow at "+width+"px: "+JSON.stringify(metrics));
  assert.ok(metrics.main&&metrics.main.left>=-1&&metrics.main.right<=width+1,
    name+" main container is outside the viewport at "+width+"px: "+JSON.stringify(metrics));
  for(const child of metrics.mainChildren){
    assert.ok(child.left>=-1&&child.right<=width+1,
      name+" has a top-level section outside the viewport at "+width+"px: "+JSON.stringify({child,metrics}));
  }
  if(width<=1180){
    assert.ok(metrics.main.width>=width-40,
      name+" must use nearly the full mobile/tablet width at "+width+"px: "+JSON.stringify(metrics));
    assert.equal(metrics.sidebarPosition,"fixed",name+" must use a drawer at "+width+"px.");
    assert.notEqual(metrics.mobileBar,"none",name+" must show the mobile menu control at "+width+"px.");
    assert.notEqual(metrics.burger,"none",name+" mobile menu button must be visible at "+width+"px.");
  }else{
    assert.equal(metrics.sidebarPosition,"sticky",name+" must use the desktop sidebar at "+width+"px.");
    assert.equal(metrics.mobileBar,"none",name+" must hide the mobile menu control at "+width+"px.");
    assert.ok(metrics.sidebar.left>=metrics.main.right,
      name+" desktop columns overlap at "+width+"px: "+JSON.stringify(metrics));
  }
}

async function testResponsiveWidths(page,name){
  for(const width of VIEWPORTS)await assertResponsiveLayout(page,width,name);
}

async function testQuiz(browser,failures){
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  page.on("pageerror",error=>failures.push("Quiz page error: "+error.message));
  await page.goto(BASE_URL+"quiz.html",{waitUntil:"domcontentloaded"});
  assert.match(await page.title(),/آزمون واژگان/);
  await assertSharedSidebar(page,"آزمون واژگان");
  assert.equal(await page.locator("#opts .opt").count(),4,"Each question must have four choices.");

  for(let question=0;question<10;question++){
    const options=page.locator("#opts .opt");
    assert.equal(await options.count(),4);
    await options.nth(question%4).click();
    assert.equal(await page.locator("#opts .opt.sel").count(),1,"Exactly one answer should be selected.");
    await page.locator("#btn:not(:disabled)").waitFor();
    await page.locator("#btn").click();
    await page.locator("#opts.lock").waitFor();
    assert.equal(await page.locator("#opts .opt.ok, #opts .opt.bad").count(),1,
      "The checked answer must show one selected result.");
    if(question<9){
      await page.locator("#btn").click();
      await page.waitForFunction(expected=>document.querySelector("#count")?.textContent.includes(expected),fa(question+2));
      assert.equal(await page.locator("#opts .opt").count(),4);
    }else{
      await page.locator("#btn").click();
      await page.locator("#result").waitFor({state:"visible"});
    }
  }

  await page.locator("#result").waitFor({state:"visible"});
  assert.notEqual(await page.locator("#correct-count").innerText(),"");
  assert.notEqual(await page.locator("#wrong-count").innerText(),"");
  const score=Number(latin(await page.locator("#rbig").innerText()));
  assert.ok(score>=0&&score<=100,"Final score must be within 0–100.");

  await page.locator("#again").click();
  await page.locator("#quiz").waitFor({state:"visible"});
  assert.equal(await page.locator("#opts .opt").count(),4,"Restart must create a new question set.");
  await page.keyboard.press("1");
  assert.equal(await page.locator("#opts .opt.sel").count(),1,"Number keys must select an option.");
  await page.keyboard.press("Enter");
  await page.locator("#opts.lock").waitFor();
  await page.locator('[data-t="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
  await testResponsiveWidths(page,"Quiz");
  await page.close();
}

async function testFlashcards(browser,failures){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.on("pageerror",error=>failures.push("Flashcards page error: "+error.message));
  await page.route("**/rest/v1/vocabulary_manifest*",async route=>{
    await new Promise(resolve=>setTimeout(resolve,700));
    await route.continue();
  });
  await page.goto(BASE_URL+"flashcards.html",{waitUntil:"domcontentloaded"});
  await page.locator(".wfc-gate").waitFor({state:"visible",timeout:10000});
  const gateImage=page.locator(".wfc-gate img");
  await gateImage.evaluate(image=>image.decode());
  const gateVisual=await gateImage.evaluate(image=>({complete:image.complete,width:image.naturalWidth,height:image.naturalHeight,src:image.currentSrc}));
  assert.equal(gateVisual.complete,true,"The supplied loading artwork must finish loading.");
  assert.equal(gateVisual.width,560,"The Brandenburg Gate SVG must render at its native width.");
  assert.equal(gateVisual.height,420,"The Brandenburg Gate SVG must render at its native height.");
  assert.match(gateVisual.src,/wortin-gate\.svg\?v=/,"The loader must use the content-versioned supplied animation asset.");
  const gateResponse=await page.request.get(gateVisual.src);
  assert.equal(gateResponse.status(),200,"The production build must serve the supplied animated SVG.");
  assert.match(await gateResponse.text(),/@keyframes wg-up/,"The original SVG animation keyframes must remain intact.");
  assert.match(await page.title(),/فلش کارت/);
  await assertSharedSidebar(page,"فلش‌کارت‌ها");
  await page.locator("#fc").waitFor();
  await page.waitForFunction(()=>document.querySelector("#word")?.textContent.trim().length>0,{timeout:30000});
  assert.match(await page.locator("#deckinfo").innerText(),/۳۴۰۰|3400/,"Flashcards must load the complete Supabase vocabulary dataset.");
  const firstWord=(await page.locator("#word").innerText()).trim();
  await page.locator("#show").click();
  assert.equal(await page.locator("#reveal").evaluate(node=>node.classList.contains("show")),true);
  await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open("wortin-flashcards-cache",4);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const rows=await new Promise((resolve,reject)=>{
      const tx=db.transaction("cards","readonly");
      const request=tx.objectStore("cards").getAll();
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      tx.oncomplete=()=>db.close();
    });
    const longest=rows.reduce((best,row)=>String(row.meaning_fa||"").length>String(best?.meaning_fa||"").length?row:best,null);
    if(!longest)throw new Error("No cached vocabulary rows available for long-text regression.");
    const meaning=document.querySelector("#mean");
    meaning.replaceChildren();
    (Array.isArray(longest.meaning_parts_fa)&&longest.meaning_parts_fa.length?longest.meaning_parts_fa:[longest.meaning_fa]).forEach(part=>{
      const line=document.createElement("span");
      line.className="fc-meaning-part";
      line.textContent=part;
      meaning.append(line);
    });
    window.dispatchEvent(new Event("resize"));
  });
  await page.waitForTimeout(80);
  const cardFit=await page.evaluate(()=>{
    const back=document.querySelector("#reveal");
    const meaning=document.querySelector("#mean");
    const example=document.querySelector("#ex");
    const meta=document.querySelector("#bmeta");
    const b=back.getBoundingClientRect(),m=meaning.getBoundingClientRect(),e=example.getBoundingClientRect(),tags=meta.getBoundingClientRect();
    return {meaningFont:getComputedStyle(meaning).fontSize,exampleFont:getComputedStyle(example).fontSize,
      meaningBottom:m.bottom,exampleTop:e.top,exampleBottom:e.bottom,metaTop:tags.top,backBottom:b.bottom,
      scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth};
  });
  assert.ok(parseFloat(cardFit.meaningFont)<=38,"Meaning typography must scale to the responsive card.");
  assert.ok(cardFit.meaningBottom<=cardFit.exampleTop+2,"Meaning and example must not overlap.");
  assert.ok(cardFit.exampleBottom<=cardFit.metaTop+2,"Example must not overlap the category tags.");
  assert.ok(cardFit.scrollWidth<=cardFit.clientWidth+1,"Long card content must not create horizontal page overflow.");
  await page.locator("#next").click();
  const secondWord=(await page.locator("#word").innerText()).trim();
  assert.notEqual(secondWord,firstWord,"Next must navigate to a different database vocabulary record.");
  assert.equal(await page.locator("#reveal").evaluate(node=>node.classList.contains("show")),false);
  await page.locator("#bm").click();
  assert.equal(await page.locator("#bm").getAttribute("aria-pressed"),"true");
  await page.locator('[data-theme-choice="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
  await testResponsiveWidths(page,"Flashcards");
  await page.close();
}
async function testDictionary(browser,failures){
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  page.on("pageerror",error=>failures.push("Dictionary page error: "+error.stack));
  const rows=[{
    id:910001,word:"das Haus",word_type:"Nomen",meaning_fa:"خانه",
    meaning_parts_fa:["خانه","منزل"],example_de:"Das Haus ist groß.",
    examples_de:["Das Haus ist groß.","Wir wohnen in einem Haus."],
    grammar_category:"Substantiv",topic_category:"Alltag",article:"das"
  }];
  await page.route("**/rest/v1/vocabulary*",async route=>{
    const cors={
      "access-control-allow-origin":"*",
      "access-control-allow-methods":"GET, OPTIONS",
      "access-control-allow-headers":"apikey, content-type",
      "content-type":"application/json"
    };
    if(route.request().method()==="OPTIONS"){
      await route.fulfill({status:204,headers:cors,body:""});
      return;
    }
    await route.fulfill({status:200,headers:cors,body:JSON.stringify(rows)});
  });
  const dictionaryResponses=[];
  page.on("response",response=>{
    if(response.url().includes("/rest/v1/vocabulary"))dictionaryResponses.push(response.status());
  });
  await page.goto(BASE_URL+"dictionary.html",{waitUntil:"domcontentloaded"});
  assert.match(await page.title(),/دیکشنری/);
  await assertSharedSidebar(page,"دیکشنری");
  await page.locator("#q").fill("Haus");
  await page.locator("#list .item").first().waitFor({state:"visible",timeout:10000});
  assert.match(await page.locator("#list .item").first().innerText(),/Haus/);
  await page.locator("#list .item").first().click();
  assert.equal((await page.locator("#card .word").innerText()).trim(),"das Haus");
  assert.equal((await page.locator("#card .fa").innerText()).trim(),"خانه");
  assert.equal(await page.locator("#card .ex").count(),2,"Dictionary examples must remain available.");
  assert.equal(await page.locator("#card .say").isVisible(),true,"German pronunciation control must remain available.");
  assert.ok(dictionaryResponses.some(status=>status===200),"Dictionary must retrieve vocabulary from Supabase.");
  await page.setViewportSize({width:390,height:844});
  await assertSharedSidebar(page,"دیکشنری");
  await testResponsiveWidths(page,"Dictionary");
  await page.close();
}
async function testWriting(browser,failures){
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  page.on("pageerror",error=>failures.push("Writing page error: "+error.stack));
  const editorResponses=[];
  page.on("response",response=>{if(/writing-editor\.(?:js|css)/.test(response.url()))editorResponses.push({status:response.status(),url:response.url()})});
  await page.goto(BASE_URL+"writing.html",{waitUntil:"domcontentloaded"});
  assert.ok(editorResponses.some(response=>response.status===200&&/writing-editor\.js/.test(response.url)),"Writing editor script must load successfully: "+JSON.stringify(editorResponses));
  assert.ok(editorResponses.some(response=>response.status===200&&/writing-editor\.css/.test(response.url)),"Writing editor stylesheet must load successfully: "+JSON.stringify(editorResponses));
  await page.waitForFunction(()=>window.WortinWritingEditorReady===true,{timeout:5000});
  assert.match(await page.title(),/نوشتن متن/);
  await assertSharedSidebar(page,"نوشتن متن");
  const levels=page.locator(".levels .lv");
  assert.equal(await levels.count(),3,"Writing must show exactly three levels.");
  assert.deepEqual(await levels.locator(".hd b").allTextContents(),["A1","A2","B1"]);
  assert.deepEqual(await levels.evaluateAll(cards=>cards.map(card=>card.getAttribute("href"))),
    ["#/writing/a1","#/writing/a2","#/writing/b1"],"Writing level routes must remain unchanged.");
  await page.locator('[data-t="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
  await testResponsiveWidths(page,"Writing level selection");
  await page.setViewportSize({width:1440,height:950});

  await levels.nth(0).click();
  await page.locator("#writing-editor").waitFor({state:"visible"});
  assert.equal(await page.locator("#w-topics button").count(),4,"A1 must show three prompts and a free topic.");
  assert.equal((await page.locator("#w-title").innerText()).trim(),"Meine Familie");
  assert.match(latin(await page.locator("#w-count").innerText()),/30.*کلمه تا بررسی/);
  assert.equal(await page.locator("#w-check").isDisabled(),true);
  const draft=Array(30).fill("Ich lerne Deutsch jeden Tag.").join(" ");
  await page.locator("#w-text").fill(draft);
  assert.equal(await page.locator("#w-check").isDisabled(),false,"The review button must unlock at the level word minimum.");
  assert.match(latin(await page.locator("#w-count").innerText()),/150.*آماده‌ی بررسی/);
  await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.WortinWritingEditorReady===true,{timeout:5000});
  await page.locator("#writing-editor").waitFor({state:"visible"});
  await page.setViewportSize({width:1440,height:950});
  await page.locator("#w-focus").scrollIntoViewIfNeeded();
  await page.locator("#w-focus").waitFor({state:"visible"});
  assert.equal((await page.locator("#w-text").inputValue()).split(/\s+/).filter(Boolean).length,150,
    "Writing draft must persist after reload.");
  await page.locator("#w-topics button").nth(1).click();
  assert.equal((await page.locator("#w-title").innerText()).trim(),"Mein Tag");
  await page.locator("#w-focus").click();
  assert.equal(await page.locator("#w-focus").getAttribute("aria-pressed"),"true");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#w-focus").getAttribute("aria-pressed"),"false");
  await page.locator("#w-timer").click();
  assert.equal((await page.locator("#w-timer").innerText()).trim(),"توقف");
  await page.locator("#w-timer").click();
  assert.equal((await page.locator("#w-timer").innerText()).trim(),"شروع");
  await testResponsiveWidths(page,"Writing editor");
  await page.evaluate(()=>{location.hash="";});
  await page.waitForFunction(()=>!document.querySelector("#writing-editor").checkVisibility());
  assert.equal(await page.locator(".levels .lv").first().isVisible(),true,"Back navigation must return to level selection.");
  await page.close();
}

async function captureFirstScreenScreenshots(browser){
  fs.mkdirSync("artifacts",{recursive:true});
  for(const spec of [
    {name:"1440",width:1440,height:900,mobile:false,columns:12,margin:72},
    {name:"390",width:390,height:844,mobile:true,columns:4,margin:20}
  ]){
    const page=await browser.newPage({
      viewport:{width:spec.width,height:spec.height},
      isMobile:spec.mobile,
      hasTouch:spec.mobile
    });
    await page.goto(BASE_URL,{waitUntil:"domcontentloaded"});
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all(Array.from(document.images,image=>image.decode().catch(()=>{})));
    });
    assert.equal(await page.locator(".hero").count(),0,"The dashboard must not render the removed introductory hero.");
    assert.equal(await page.locator(".topbar").count(),1,"The account and theme controls must appear in the top bar.");
    assert.equal(await page.locator(".topbar .user").count(),1,"The account control must remain available.");
    assert.equal(await page.locator(".topbar #theme").count(),1,"The dark/light control must remain available.");
    assert.ok(await page.locator(".topbar").evaluate(node=>node.compareDocumentPosition(document.querySelector(".row2"))&Node.DOCUMENT_POSITION_FOLLOWING),
      "The top bar must appear before the dashboard content.");
    await page.screenshot({path:"artifacts/dashboard-"+spec.name+".png"});

    const developmentHost=["localhost","127.0.0.1","::1"].includes(new URL(BASE_URL).hostname);
    if(!developmentHost){
      assert.equal(await page.locator(".wortin-grid-debug").count(),0,
        "The grid overlay must not be injected on the public production hostname.");
      await page.close();
      continue;
    }
    await page.keyboard.press("g");
    assert.equal(await page.locator("body").evaluate(node=>node.classList.contains("wortin-grid-debug-on")),true,
      "G must toggle the development grid overlay.");
    const grid=await page.evaluate(()=>{
      const overlay=document.querySelector(".wortin-grid-debug");
      const cells=Array.from(overlay.children).map(node=>node.getBoundingClientRect().toJSON());
      const style=getComputedStyle(document.querySelector(".app.wortin-layout"));
      return {
        cells,
        gap:parseFloat(getComputedStyle(overlay).columnGap),
        marginLeft:parseFloat(style.paddingLeft),
        marginRight:parseFloat(style.paddingRight),
        brand:document.querySelector(".nv-brand svg").getBoundingClientRect().toJSON(),
        main:document.querySelector(".main").getBoundingClientRect().toJSON(),
        topbar:document.querySelector(".topbar").getBoundingClientRect().toJSON(),
        account:document.querySelector(".topbar .user").getBoundingClientRect().toJSON(),
        theme:document.querySelector(".topbar .theme").getBoundingClientRect().toJSON(),
        sections:Array.from(document.querySelectorAll(".main > *:not(.nv-mobile-bar):not(.sr)")).map(node=>({name:node.className||node.tagName,box:node.getBoundingClientRect().toJSON()})),
        cards:Array.from(document.querySelectorAll(".row2 > *, .row3 > *")).map(node=>({name:node.className||node.tagName,box:node.getBoundingClientRect().toJSON()}))
      };
    });
    assert.equal(grid.cells.length,spec.columns,"The overlay must show the correct column count.");
    assert.equal(grid.gap,24,"Grid gutter must be 24px.");
    assert.equal(grid.marginLeft,spec.margin,"Left page margin must match the grid specification.");
    assert.equal(grid.marginRight,spec.margin,"Right page margin must match the grid specification.");
    const lines=[...new Set(grid.cells.flatMap(cell=>[cell.left,cell.right]).map(value=>Math.round(value)))];
    const offGrid=[];
    const aligned=(value)=>lines.some(line=>Math.abs(line-value)<=2);
    if(!spec.mobile&&!aligned(grid.brand.left))offGrid.push("sidebar wordmark left edge");
    if(!aligned(grid.topbar.left)||!aligned(grid.topbar.right))offGrid.push("top bar edges");
    if(!aligned(grid.account.right))offGrid.push("account control start edge");
    if(!aligned(grid.theme.left)||!aligned(grid.theme.right))offGrid.push("theme control edges");
    for(const section of grid.sections){
      if(!aligned(section.box.left)||!aligned(section.box.right))offGrid.push("section "+section.name);
    }
    for(const card of grid.cards){
      if(!aligned(card.box.left)||!aligned(card.box.right))offGrid.push("card "+card.name);
    }
    console.log("GRID AUDIT "+spec.name+"px: "+(offGrid.length?offGrid.join(", "):"No tested elements are off-grid."));
    assert.deepEqual(offGrid,[],"Grid audit found off-grid elements: "+offGrid.join(", "));
    await page.screenshot({path:"artifacts/dashboard-"+spec.name+"-grid.png"});
    await page.keyboard.press("g");
    assert.equal(await page.locator("body").evaluate(node=>node.classList.contains("wortin-grid-debug-on")),false,
      "G must turn the grid overlay off.");
    await page.close();
  }
}

async function run(){
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  const failures=[];
  try{
    await captureFirstScreenScreenshots(browser);
    const dashboard=await browser.newPage({viewport:{width:1440,height:950}});
    dashboard.on("pageerror",error=>failures.push("Dashboard page error: "+error.message));
    await dashboard.goto(BASE_URL,{waitUntil:"domcontentloaded"});
    await assertSharedSidebar(dashboard,"داشبورد");
    await testResponsiveWidths(dashboard,"Dashboard");
    await dashboard.close();

    await testQuiz(browser,failures);
    await testFlashcards(browser,failures);
    await testDictionary(browser,failures);
    await testWriting(browser,failures);

    const mobileQuiz=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    mobileQuiz.on("pageerror",error=>failures.push("Mobile quiz page error: "+error.message));
    await mobileQuiz.goto(BASE_URL+"quiz.html",{waitUntil:"domcontentloaded"});
    await assertSharedSidebar(mobileQuiz,"آزمون واژگان");
    await testResponsiveWidths(mobileQuiz,"Mobile quiz");
    await mobileQuiz.close();

    assert.deepEqual(failures,[],"Pages must not emit uncaught browser errors.");
    console.log("Wortin browser tests passed across 15 widths (320–1920px): shared navigation, mobile drawer, desktop columns, horizontal overflow, quiz, flashcards, dictionary and writing.");
  }finally{
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
