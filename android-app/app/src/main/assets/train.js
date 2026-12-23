(() => {
  "use strict";
  const { entries, chapters } = window.BOOK_DATA;
  const byId = new Map(entries.map(e => [e.id, e]));
  const key = "ielts-practice-1";
  function readSnapshot(read) {
    try { return JSON.parse(read() || "null"); } catch (_) { return null; }
  }
  const legacy = readSnapshot(()=>localStorage.getItem(key));
  const native = readSnapshot(()=>window.StudyFiles?.readProgress?.());
  const db = native && (native.revision || 0) > (legacy?.revision || 0) ? native :
    legacy || native || {goal:20, chapter:0, cards:{}, stars:{}, days:{}, mode:"read"};
  function save(){
    db.revision=(db.revision || 0)+1;
    const data=JSON.stringify(db);
    let stored=false;
    try { stored=window.StudyFiles?.saveProgress?.(data); } catch (_) {}
    try { localStorage.setItem(key,data); } catch (_) {
      if(!stored) window.alert("无法保存进度，请检查设备存储空间。");
    }
  }
  if(!db.plan) db.plan="standard";
  const day = (offset=0) => Daily.key(Date.now(),offset);
  const today = () => db.days[day()] || {fresh:0, reviews:0, correct:0, attempts:0};
  const esc = s => String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const stars = () => entries.filter(e => db.stars[e.id]);
  const planner = Topics.create(db,entries,chapters);
  const titleOf = number => chapters.find(c=>c.number===number).title;
  function streak(){
    let offset=db.days[day()] ? 0 : -1;
    let count=0;
    while(db.days[day(offset)]?.fresh || db.days[day(offset)]?.reviews){
      count++;
      offset--;
    }
    return count;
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
  let round;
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
  function topicMap(){
    const total=Object.keys(db.cards).length;
    show("map",btn("home","‹ 今日背词")+`<h1>专题计划</h1>
      <section class="panel">
        <h2>全书 · ${total} / ${entries.length}</h2>
        <progress max="${entries.length}" value="${total}"></progress>
        <small>每天按剩余新词和剩余天数分配。只在学了新词的日子计一天。点选专题可切换学习顺序。</small>
      </section>`+chapters.map(c=>{
        const a=planner.topic(c.number,day());
        const active=db.focus===a.number && db.schedule==="topics";
        return `<section class="panel topic">
          <h2>${String(a.number).padStart(2,"0")}　${esc(c.title)}</h2>
          <small>${a.learned} / ${a.total} 词　·　${!a.left.length?"新词已学完":a.learned||active?"第 "+a.day+" / "+a.length+" 天":"未开始"}</small>
          <progress value="${a.learned}" max="${a.total}"></progress>
          ${a.left.length?row(lengthSelect(a),btn("choose:"+a.number,active?"继续本专题":"选择专题",active?"primary":"")):""}
        </section>`;
      }).join(""));
  }
  function lengthSelect(a){
    return `<select aria-label="${esc(titleOf(a.number))}计划天数" data-length="${a.number}">${options(Array.from({length:30},(_,i)=>[i+1,(i+1)+" 天"]),a.length)}</select>`;
  }
  function summary(t,q){
    const l=planner.loop(t), total=t.fresh+t.reviews;
    const weak=Object.keys(l.misses).length, stuck=Object.values(l.misses).filter(n=>n>=3).length;
    const pct=n=>total?Math.round(n/total*100)+"%":"—";
    return `<section class="panel"><h2>今日小结</h2>
      <p>新学 ${t.fresh}　复习 ${t.reviews}　共练习 ${total+l.repeats} 次</p>
      <small>首次掌握 ${pct(total-weak)}　·　${q.count?"当前":"最终"}掌握 ${pct(total-q.count-l.paused.length)}</small>
      <small>巩固 ${l.round} 轮　·　顽固词 ${stuck}　·　留到明天 ${l.paused.length}</small>
      ${stuck?btn("stuck","查看顽固词","wide"):""}
    </section>`;
  }
  function home() {
    current=null;
    const t=today(), now=Date.now(), q=planner.queue(now,t);
    const {due,fresh,active:a,fixed}=q;
    const forecast=Daily.forecast(db.cards,now);
    const complete=!due.length && !fresh.length && !q.count;
    const extra=Math.min(5,q.pool.length);
    const metric=(a,b)=>`<div><strong>${a}</strong><small>${b}</small></div>`;
    const label=q.retry?"第 "+q.round+" 轮巩固":due.length?"复习到期词":q.done?"继续学习":"学习新词";
    const progress=fixed?(db.chapter?titleOf(db.chapter):"固定词量"):titleOf(a.number);
    show("home",`<small>雅思词汇真经　/　${Daily.boundary(now).toLocaleDateString("zh-CN")}　·　连续 ${streak()} 天</small>
      <h1>今日背词</h1>
      <section class="panel heroBox">
        <h2>${esc(progress)}</h2>
        ${fixed?"":`<small>第 ${a.day} / ${a.length} 天　·　专题已学 ${a.learned} / ${a.total} 词</small>
          <progress max="${a.total}" value="${a.learned}"></progress>`}
        ${row(metric(due.length,"待复习"),metric(fresh.length,"待新学"),metric(q.count,"待巩固"))}
        <small>今日${fixed?"":"本专题"}新学 ${q.done}　·　目标 ${q.goal} 词</small>
        ${complete ? `<h2>${t.loop.paused.length?"今日任务已结束":"今日任务已完成"}</h2>
          <small>明天预计复习 ${forecast[0]} 个词</small>` : btn("start",label+" →","wide")}
      </section>
      ${row(btn("map","专题计划"),btn("list","★ 生词本 "+stars().length),btn("book","查词与原书"))}
      ${complete && q.next?btn("choose:"+q.next.number,"提前学习 · "+esc(q.next.title),"wide primary"):""}
      ${complete && extra?btn("extra","额外学 "+extra+" 个新词","wide"):""}
      ${t.fresh+t.reviews?summary(t,q):""}
      <section class="panel">
        ${row("学习安排",`<select id="schedule" aria-label="学习安排">${options([["topics","按专题"],["fixed","固定每日词量"]],db.schedule)}</select>`)}
        ${fixed?row("每日新词",`<select aria-label="每日新词" id="goal">${options([0,5,10,15,20,30,40,50,80,100].map(n=>[n,n?n+" 词":"只复习"]),db.goal)}</select>`)+
        row("新词范围",`<select aria-label="新词范围" id="chapter">${options([[0,"全书顺序"],...chapters.map(c=>[c.number,c.number+" · "+c.title])],db.chapter)}</select>`):
        row("本专题计划",lengthSelect(a))}
        ${row(...[["read","看词回忆"],["spell","看义拼写"],["listen","听写"]].map(([id,name])=>btn(id,name,id===db.mode?"primary":"")))}
        ${row("复习策略",`<select aria-label="复习策略" id="plan">${options([["sprint","冲刺"],["standard","标准"],["long","长期"]],db.plan)}</select>`)}
        <small>每天 04:00 更新。忘记或困难的词在本轮结束后再练，明天再复习。每词每天只更新一次 FSRS。</small>
      </section>
      <section class="panel"><h2>学习记录</h2>
        <small>累计已学 ${Object.keys(db.cards).length} / ${entries.length}　·　今日复习 ${t.reviews} 词</small>
        ${chart(Array.from({length:7},(_,i)=>day(i-6)).map(d=>{
          const log=db.days[d];return log ? log.fresh+log.reviews : 0;
        }),-6)}
        <small>近七天首评次数　·　拼写及听写首答正确 ${t.correct} / ${t.attempts}</small>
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
  function list(stuck=false){
    current=null;
    const items=stuck?entries.filter(e=>planner.loop(today()).misses[e.id]>=3):stars();
    show(stuck?"stuck":"list",btn("home","‹ 今日背词")+`<h1>${stuck?"今日顽固词":"生词本"} · ${items.length}</h1>`+
      (items.length?(stuck?"":btn("export","导出 Anki 词表 (.tsv)","wide primary"))+
      items.map(e=>btn((stuck?"inspect:":"open:")+e.id,esc(e.headword)+"<small>"+esc(e.definition)+"</small>","wide item")).join(""):
      "<p>在背词卡片上点 ☆ 收藏，或在查词页点「加入生词本」。</p>"));
  }
  function play(src){
    sound.src=src;
    sound.play().catch(err=>{if(err.name!=="AbortError") root.querySelector("#notice").textContent="播放失败，请重试"});
  }
  function start(kind="daily", item){
    sessionType=kind;
    if(kind==="daily"){
      const q=planner.queue(Date.now(),today());
      current=q.retry || q.due[0] || q.fresh[0];
      if(q.retry) {
        sessionType="repeat";
        round=q.round;
      }
    } else current=item;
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
    const repeat=sessionType==="repeat";
    const selfTest=sessionType==="list" || sessionType==="stuck";
    const stubborn=repeat && planner.loop(today()).misses[e.id]>=3;
    const label=selfTest?"自由自测":repeat?"第 "+round+" 轮巩固":old?"到期复习":"学习新词";
    const correct=normalize(answer)===normalize(e.headword);
    const title=revealed||!typing?esc(e.headword):db.mode==="spell"?esc(e.definition):"听音写词";
    let body=`<h1>${title}</h1>${btn("word","▶ 单词")}`;
    if(revealed){
      const now=new Date();
      if(sessionType==="daily") preview=Daily.choices(old,db.plan,now);
      body+=`<p class="hint">${typing?(correct?"拼写正确":answer?"你的拼写　"+esc(answer):"未填写"):""}</p>
        <h2>${esc(e.definition)}</h2>
        <p class="example">${esc(e.example)}</p>
        ${e.audioExample?btn("example","▶ 例句"):""}
        <details ${stubborn?"open":""}><summary>查看原书词条</summary><img width="100%" src="${e.cardImage}" alt="原书词条"></details>`;
    } else if(typing) body+='<input id="guess" placeholder="输入英文，按回车核对" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">';
    show("card",row(btn(selfTest?sessionType:"home","‹ 返回"),btn("star",db.stars[e.id]?"★ 已收藏":"☆ 收藏","star"))+
      `<small>${label}　/　第 ${e.chapter} 章 · ${esc(e.chapterTitle)}</small>
      ${stubborn?`<p class="hint">顽固词 · 已有 ${planner.loop(today()).misses[e.id]} 次未通过</p>`:""}
      <section class="panel face">${body}<small id="notice"></small></section>`+
      (!revealed?btn("flip",typing?"核对答案":"查看释义","wide primary"):selfTest?btn(sessionType,"返回列表","wide"):
      '<div class="ratings">'+row(...["忘记","困难","记得","轻松"].map((name,i)=>{
        const hint=i<2?"下一轮":repeat?"本次通过":interval(preview[i].scheduled_days);
        return btn("rate:"+(i+1),name+"<small>"+hint+"</small>");
      }))+"<small>"+(repeat?"仅巩固，明天仍会复习。":"忘记或困难的词将在本轮结束后再练，明天复习。")+"</div>")+
      (stubborn?btn("defer","暂停这个词，明天继续","wide"):""));
  }
  function rate(grade){
    if(!revealed || !current || !["daily","repeat"].includes(sessionType)) return;
    if(shownDay!==day()) return home();
    const t=today(), repeat=sessionType==="repeat";
    if(!repeat && db.cards[current.id] && Daily.dueAt(db.cards[current.id])>Date.now()) return home();
    if(!repeat && db.mode!=="read"){
      t.attempts++;
      if(normalize(answer)===normalize(current.headword)) t.correct++;
    }
    planner.score(t,current,Number(grade),repeat,repeat?null:preview[Number(grade)-1],new Date());
    db.days[day()]=t;
    save();
    start();
  }
  function extra(){
    const t=today(), q=planner.queue(Date.now(),t);
    const slot=q.fixed?"fixed":q.active.number;
    if(!t.extra) t.extra={};
    t.extra[slot]=Math.max(0,q.done-q.goal)+Math.min(5,q.pool.length);
    db.days[day()]=t;
    save();
    start();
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
  const actions={home, list:()=>list(), stuck:()=>list(true), map:topicMap, book, export:exportAnki, start:()=>start(),
    choose:id=>{db.focus=Number(id);db.schedule="topics";save();home()},
    defer:()=>{planner.defer(today(),current.id);save();start()},
    extra, inspect:id=>start("stuck",byId.get(id)),
    open:id=>start("list",byId.get(id)), word:()=>play(current.audioWord),
    example:()=>play(current.audioExample), rate,
    star:()=>{toggle(current.id);root.querySelector('[data-act="star"]').textContent=db.stars[current.id]?"★ 已收藏":"☆ 收藏"},
    flip:()=>{answer=root.querySelector("#guess")?.value||"";revealed=true;card()}
  };
  root.onclick=event=>{
    const button=event.target.closest("[data-act]");
    if(!button)return;
    if(shownDay!==day())return home();
    const [action,arg]=button.dataset.act.split(":");
    if(["read","spell","listen"].includes(action)){db.mode=action;save();home()}
    else actions[action](arg);
  };
  root.onchange=event=>{
    const {id,value,dataset}=event.target;
    if(dataset.length){
      db.lengths[dataset.length]=Number(value);
      save();
      if(screen==="map"){
        const y=root.scrollTop;topicMap();root.scrollTop=y;
      } else home();
    }else if(["chapter","goal","plan","schedule"].includes(id)){
      db[id]=["plan","schedule"].includes(id)?value:Number(value);
      save();home();
    }
  };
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
    if(screen==="card" && ["stuck","list"].includes(sessionType))list(sessionType==="stuck");else home();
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
