(() => {
  "use strict";
  const { entries, chapters } = window.BOOK_DATA;
  const byId = new Map(entries.map(e => [e.id, e]));
  const key = "ielts-practice-1";
  const db = JSON.parse(localStorage.getItem(key) || "null") ||
    {goal:20, chapter:0, cards:{}, stars:{}, days:{}, mode:"read"};
  const save = () => localStorage.setItem(key, JSON.stringify(db));
  if(!db.plan) db.plan="standard";
  const day = (offset=0) => Daily.key(Date.now(),offset);
  const today = () => db.days[day()] || {fresh:0, reviews:0, correct:0, attempts:0};
  const esc = s => String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const stars = () => entries.filter(e => db.stars[e.id]);
  const unseen = () => entries.filter(e => !db.cards[e.id] && (!db.chapter || e.chapter===db.chapter));
  function queue() {
    const now = Date.now();
    const due = Object.entries(db.cards)
      .map(([id,card]) => ({entry:byId.get(id), due:Daily.dueAt(card)}))
      .filter(item => item.entry && item.due<=now)
      .sort((a,b) => a.due-b.due)
      .map(item => item.entry);
    return {due, fresh:unseen().slice(0, Math.max(0,db.goal-today().fresh))};
  }
  function weakWords() {
    return Object.keys(today().weak || {}).map(id => byId.get(id)).filter(Boolean);
  }
  const root = document.createElement("div");
  root.id="train";
  const resume=document.createElement("button");
  resume.id="resume";
  resume.textContent="返回背词";
  document.body.append(root,resume);
  const sound = new Audio();
  const bookAudio = document.getElementById("audioPlayer");
  let screen, current, revealed, sessionType, answer, preview, shownDay;
  let batch = [];
  const btn=(action,label,css="")=>`<button type="button" class="${css}" data-act="${action}">${label}</button>`;
  const row=(...parts)=>`<div class="row">${parts.join("")}</div>`;
  function show(name,html) {
    sound.pause();
    bookAudio.pause();
    root.hidden=false;
    resume.hidden=true;
    document.body.classList.add("training");
    root.innerHTML="<main>"+html+"</main>";
    root.scrollTop=0;
    screen=name;
    shownDay=day();
  }
  function book() {
    sound.pause();
    root.hidden=true;
    resume.hidden=false;
    document.body.classList.remove("training");
  }
  const options=(items,value)=>items.map(([id,name])=>`<option value="${id}" ${id===value?"selected":""}>${esc(name)}</option>`).join("");
  function home() {
    current=null;
    const {due,fresh}=queue(), t=today(), n=Object.keys(db.cards).length;
    const now = Date.now(), forecast = Daily.forecast(db.cards,now);
    const weak = weakWords(), extra = Math.min(5,unseen().length);
    const missed = weak.filter(e => t.weak[e.id] === 1).length;
    const complete = !due.length && !fresh.length;
    const plan = Daily.plans[db.plan];
    const metric=(a,b)=>`<div><strong>${a}</strong><small>${b}</small></div>`;
    show("home",`<small>雅思词汇真经　/　${Daily.boundary(now).toLocaleDateString("zh-CN")}</small>
      <h1>今日背词</h1>
      <section class="panel heroBox">
        ${row(metric(due.length,"待复习"),metric(fresh.length,"待新学"),metric(db.goal ? t.fresh+"/"+db.goal : t.fresh,"今日新学"))}
        ${db.goal ? `<progress max="${db.goal}" value="${Math.min(t.fresh,db.goal)}"></progress>` : ""}
        ${complete ? `<h2>今日任务已完成</h2><small>明天预计复习 ${forecast[0]} 个词 · 现在可以结束学习</small>` :
          btn("start",due.length?"开始复习 →":"学习新词 →","wide")}
      </section>
      ${complete || weak.length ? `<section class="panel">
        <h2>今日小结</h2><p>新学 ${t.fresh}　复习 ${t.reviews}　忘记 ${missed}　困难 ${weak.length-missed}</p>
        ${weak.length ? btn("reinforce","强化薄弱词 · "+weak.length,"wide primary")+
          "<small>自愿练习，不改变复习日期和学习统计。</small>" : ""}
        ${complete && extra ? btn("extra","额外学 "+extra+" 个新词","wide") : ""}
      </section>` : ""}
      <section class="panel">
        ${row("每日新词",`<select aria-label="每日新词" id="goal">${options([0,5,10,15,20,30,40,50,80,100].map(n=>[n,n?n+" 词":"只复习"]),db.goal)}</select>`)}
        ${row("新词范围",`<select aria-label="新词范围" id="chapter">${options([[0,"全书顺序"],...chapters.map(c=>[c.number,c.number+" · "+c.title])],db.chapter)}</select>`)}
        ${row("复习策略",`<select aria-label="复习策略" id="plan">${options([["sprint","冲刺"],["standard","标准"],["long","长期"]],db.plan)}</select>`)}
        <small>新词间隔 · ${plan.join(" / ")} 天，之后由 FSRS 调整。<br>每天 04:00 更新，到期词优先，同一词每天只评一次。</small>
        ${row(...[["read","看词回忆"],["spell","看义拼写"],["listen","听写"]].map(([id,name])=>btn(id,name,id===db.mode?"primary":"")))}
      </section>
      ${row(btn("list","★ 生词本 "+stars().length),btn("book","查词与原书"))}
      <section class="panel"><h2>学习记录</h2>
        <small>累计已学 ${n} / ${entries.length}　·　今日复习 ${t.reviews} 次</small>
        ${chart(Array.from({length:7},(_,i)=>day(i-6)).map(d=>{
          const log=db.days[d];return log ? log.fresh+log.reviews : 0;
        }),-6)}
        <small>近七天评分次数　·　今日拼写及听写答对 ${t.correct} / ${t.attempts}</small>
      </section>
      <section class="panel"><h2>未来七天复习</h2>
        <small>明天 ${forecast[0]} 词　·　七天共 ${forecast.reduce((a,b)=>a+b,0)} 词</small>
        ${chart(forecast,1)}
        <small>只统计已经排期的词，后续评分会更新预测。</small>
      </section>`);
  }
  function chart(counts,offset){
    return '<div class="row bars">'+counts.map((n,i)=>
      `<span>${n}<i style="height:${Math.max(2,n*60/Math.max(1,...counts))}px"></i>${i+offset===0?"今天":i+offset===1?"明天":day(i+offset).split("-").pop()+"日"}</span>`).join("")+"</div>";
  }
  function list(){
    current=null;
    const items=stars();
    show("list",btn("home","‹ 今日背词")+`<h1>生词本 · ${items.length}</h1>`+
      (items.length?btn("export","导出 Anki 词表 (.tsv)","wide primary")+
      items.map(e=>btn("open:"+e.id,esc(e.headword)+"<small>"+esc(e.definition)+"</small>","wide item")).join(""):
      "<p>在背词卡片上点 ☆ 收藏，或在查词页点「加入生词本」。</p>"));
  }
  function play(src){
    sound.src=src;
    sound.play().catch(err=>{if(err.name!=="AbortError") root.querySelector("#notice").textContent="播放失败，请重试"});
  }
  function start(kind="daily", items=[]){
    sessionType=kind;
    batch=items;
    if(kind==="daily"){
      const {due,fresh}=queue();
      current=due[0] || fresh[0];
    } else current=batch.shift();
    if(!current) return home();
    shownDay=day();
    answer="";
    revealed=false;
    card();
    if(db.mode==="listen") play(current.audioWord);
  }
  const normalize=s=>s.trim().toLowerCase().replace(/\s+/g," ").replace(/[’‘]/g,"'");
  const interval=days=>days===1?"明天":days+" 天后";
  function card(){
    const e=current, old=db.cards[e.id], typing=db.mode!=="read";
    const correct=normalize(answer)===normalize(e.headword);
    const title=revealed||!typing?esc(e.headword):db.mode==="spell"?esc(e.definition):"听音写词";
    let body=`<h1>${title}</h1>${btn("word","▶ 单词")}`;
    if(revealed){
      const now=new Date();
      if(sessionType==="daily" || sessionType==="extra") preview=Daily.choices(old,db.plan,now);
      body+=`<p class="hint">${typing?(correct?"拼写正确":answer?"你的拼写　"+esc(answer):"未填写"):""}</p>
        <h2>${esc(e.definition)}</h2>
        <p class="example">${esc(e.example)}</p>
        ${e.audioExample?btn("example","▶ 例句"):""}
        <details><summary>查看原书词条</summary><img width="100%" src="${e.cardImage}" alt="原书词条"></details>`;
    } else if(typing) body+='<input id="guess" placeholder="输入英文，按回车核对" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">';
    show("card",row(btn(sessionType==="list"?"list":"home","‹ 返回"),btn("star",db.stars[e.id]?"★ 已收藏":"☆ 收藏","star"))+
      `<small>${sessionType==="list"?"生词自测":sessionType==="weak"?"薄弱词强化":sessionType==="extra"?"额外新词":old?"到期复习":"学习新词"}　/　第 ${e.chapter} 章 · ${esc(e.chapterTitle)}</small>
      <section class="panel face">${body}<small id="notice"></small></section>`+
      (!revealed?btn("flip",typing?"核对答案":"查看释义","wide primary"):sessionType==="list"?btn("list","返回生词本","wide"):
      sessionType==="weak"?btn("advance",batch.length?"下一个 · 剩余 "+batch.length:"完成强化","wide primary"):
      '<div class="ratings">'+row(...["忘记","困难","记得","轻松"].map((label,i)=>
        btn("rate:"+ (i+1),label+"<small>"+interval(preview[i].scheduled_days)+"</small>")))+"</div>"));
  }
  function rate(grade){
    if(!revealed || !current || !["daily","extra"].includes(sessionType)) return;
    if(shownDay!==day()) return home();
    const t=today();
    const id=current.id;
    if(db.cards[id] && Daily.dueAt(db.cards[id])>Date.now()) return home();
    if(Number(grade)<=2){
      if(!t.weak) t.weak={};
      t.weak[id]=Number(grade);
    }
    t[db.cards[id]?"reviews":"fresh"]++;
    if(db.mode!=="read"){
      t.attempts++;
      if(normalize(answer)===normalize(current.headword)) t.correct++;
    }
    db.days[day()]=t;
    db.cards[id]={...preview[Number(grade)-1],last_review:new Date()};
    save();
    start(sessionType,batch);
  }
  function toggle(id){
    if(db.stars[id]) delete db.stars[id]; else db.stars[id]=true;
    save();
    const b=document.querySelector("#"+id+" .bookmark");
    if(b) b.textContent=db.stars[id]?"★ 已收藏":"加入生词本";
  }
  function exportAnki(){
    const clean=s=>String(s||"").replace(/[\t\r\n]+/g," ");
    const text=["#separator:tab","#html:false",...stars().map(e=>
      [e.headword,e.definition+"　"+(e.example||"")].map(clean).join("\t"))].join("\n");
    window.StudyFiles.exportWords(text);
  }
  const actions={home, list, book, export:exportAnki, start:()=>start(),
    reinforce:()=>start("weak",weakWords()),
    advance:()=>start("weak",batch),
    extra:()=>start("extra",unseen().slice(0,5)),
    open:id=>start("list",[byId.get(id)]), word:()=>play(current.audioWord),
    example:()=>play(current.audioExample), rate,
    star:()=>{toggle(current.id);root.querySelector('[data-act="star"]').textContent=db.stars[current.id]?"★ 已收藏":"☆ 收藏"},
    flip:()=>{answer=root.querySelector("#guess")?.value||"";revealed=true;card()}
  };
  root.onclick=event=>{
    const button=event.target.closest("[data-act]");
    if(!button)return;
    const [action,arg]=button.dataset.act.split(":");
    if(["read","spell","listen"].includes(action)){db.mode=action;save();home()}
    else actions[action](arg);
  };
  root.onchange=event=>{if(["chapter","goal","plan"].includes(event.target.id)){
    db[event.target.id]=event.target.id==="plan"?event.target.value:Number(event.target.value);save();home();
  }};
  root.onkeydown=event=>{
    event.stopPropagation();
    if(event.key==="Enter" && event.target.id==="guess" && !event.isComposing){event.preventDefault();actions.flip()}
  };
  function bookmarks(){
    document.querySelectorAll(".word-card").forEach(el=>{
      if(!byId.has(el.id)||el.querySelector(".bookmark"))return;
      const b=document.createElement("button");
      b.className="source-link bookmark";
      b.textContent=db.stars[el.id]?"★ 已收藏":"加入生词本";
      b.onclick=()=>toggle(el.id);
      el.appendChild(b);
    });
  }
  new MutationObserver(bookmarks).observe(document.getElementById("wordGrid"),{childList:true});
  bookmarks();
  resume.onclick=home;
  const api=window.IeltsAndroid, back=api.handleBack, pause=api.pauseForBackground;
  api.handleBack=()=>{
    if(root.hidden) return back() || (home(),true);
    if(screen==="home")return false;
    if(screen==="card" && sessionType==="list")list();else home();
    return true;
  };
  api.pauseForBackground=()=>{sound.pause();pause()};
  function refreshDay(){
    if(!root.hidden && !document.hidden && shownDay!==day()) home();
  }
  document.addEventListener("visibilitychange",refreshDay);
  setInterval(refreshDay,1000);
  home();
})();
