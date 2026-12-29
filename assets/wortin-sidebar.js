"use strict";
(()=>{
  const $=(selector,root=document)=>root.querySelector(selector);
  const $$=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
  const sidebar=$("#nv"),backdrop=$("#nvBack"),trigger=$("#nvOpen");
  if(!sidebar)return;

  const media=window.matchMedia("(max-width:1180px)");
  const current=location.pathname.split("/").pop()||"index.html";

  $$(".nv [data-page]").forEach(link=>{
    if(link.dataset.page===current){
      link.classList.add("is-active");
      link.setAttribute("aria-current","page");
      const group=link.closest(".nv-g");
      if(group){
        group.classList.add("is-open");
        const button=$(":scope > button",group);
        if(button)button.setAttribute("aria-expanded","true");
      }
    }
  });

  $$(".nv-g > button").forEach(button=>{
    button.addEventListener("click",()=>{
      const group=button.parentElement;
      const isOpen=!group.classList.contains("is-open");
      group.classList.toggle("is-open",isOpen);
      button.setAttribute("aria-expanded",String(isOpen));
    });
  });

  let drawerOpen=false;
  const setDrawer=open=>{
    const next=Boolean(open&&media.matches);
    const wasOpen=drawerOpen;
    drawerOpen=next;
    document.body.classList.toggle("nv-open",next);
    sidebar.inert=media.matches&&!next;
    sidebar.setAttribute("aria-hidden",String(media.matches&&!next));
    if(backdrop)backdrop.setAttribute("aria-hidden",String(!next));
    if(trigger){
      trigger.setAttribute("aria-expanded",String(next));
      trigger.setAttribute("aria-label",next?"بستن منو":"باز کردن منو");
    }
    if(next){
      const first=$("a[href],button:not([disabled])",sidebar);
      if(first)first.focus({preventScroll:true});
    }else if(wasOpen&&trigger&&media.matches){
      trigger.focus({preventScroll:true});
    }
  };

  if(trigger)trigger.addEventListener("click",()=>setDrawer(!drawerOpen));
  if(backdrop)backdrop.addEventListener("click",()=>setDrawer(false));
  $$(".nv a[href]").forEach(link=>link.addEventListener("click",()=>setDrawer(false)));
  $$(".nv-disabled").forEach(item=>{item.setAttribute("tabindex","-1");item.setAttribute("aria-disabled","true")});

  document.addEventListener("keydown",event=>{
    if(!drawerOpen)return;
    if(event.key==="Escape"){
      event.preventDefault();
      const themeMeta=document.querySelector('meta[name="theme-color"]');
  const syncThemeColor=()=>{if(themeMeta)themeMeta.setAttribute("content",document.documentElement.dataset.theme==="light"?"#F4F6F2":"#101614")};
  syncThemeColor();
  new MutationObserver(syncThemeColor).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});

  const themeMeta=document.querySelector('meta[name="theme-color"]');
  const syncThemeColor=()=>{if(themeMeta)themeMeta.setAttribute("content",document.documentElement.dataset.theme==="light"?"#F4F6F2":"#101614")};
  syncThemeColor();
  new MutationObserver(syncThemeColor).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});

  setDrawer(false);
      return;
    }
    if(event.key==="Tab"){
      const focusable=$$("a[href],button:not([disabled])",sidebar).filter(el=>!el.hidden);
      if(!focusable.length)return;
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });

  const onBreakpointChange=()=>setDrawer(false);
  if(typeof media.addEventListener==="function")media.addEventListener("change",onBreakpointChange);
  else if(typeof media.addListener==="function")media.addListener(onBreakpointChange);

  setDrawer(false);
})();
