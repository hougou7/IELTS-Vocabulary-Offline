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
  function groupStats(unit){
    const learned=unit.words.filter(e=>db.cards[e.id]).length;
    const known=unit.words.filter(e=>db.skills?.[e.id]?.known).length;
    const typed=unit.words.filter(e=>db.skills?.[e.id]?.typed!=null);
    const correct=typed.filter(e=>db.skills[e.id].typed).length;
    const graded=unit.words.filter(e=>db.skills?.[e.id]?.known!=null).length;
    return `已学 ${learned}/${unit.words.length}　回忆通过 ${known}/${graded||"—"}　拼对 ${correct}/${typed.length||"—"}`;
  }
  function groupWords(unit){
    return unit.words.map(e=>{
      const skill=db.skills?.[e.id] || {};
      const status=value=>value==null?"—":value?"✓":"×";
      return `<div class="item ${e===current?"currentWord":""}">
        <b>${esc(e.headword)}</b>${esc(e.definition)}
        <small>${db.cards[e.id]?"已学":"未学"}　回忆 ${status(skill.known)}　拼写 ${status(skill.typed)}</small></div>`;
    }).join("");
  }
  function groupMap(number){
    const a=planner.topic(Number(number),day());
    show("groups",btn("map","‹ 专题计划")+`<h1>${esc(titleOf(a.number))}</h1>
      <small>${a.chapterUnits.length} 组 · ${a.total} 词　按词群分配剩余新词</small>
      <small>✓ 通过　× 待练　— 无记录。回忆和拼写显示最近一次结果。</small>`+
      a.chapterUnits.map(u=>{
        const d=a.assignments.get(u);
        return `<section class="panel cluster" id="unit-${u.index}">
          <small>${d?"第 "+d+" 天":"已学完"}　·　${u.words.length} 词</small>
          <h2>${u.number}　${esc(u.title)}</h2>
          <details><summary>${groupStats(u)}</summary>${groupWords(u)}</details>
          ${row(btn("review:"+u.index,"整组回忆"),btn("challenge:"+u.index,"拼写挑战"))}
        </section>`;
      }).join(""));
  }
  let drill;
  function beginDrill(index,spell){
    const unit=planner.units[Number(index)];
    drill={unit,spell,index:0,passed:0,results:[]};
    start("drill",unit.words[0]);
  }
  function nextDrill(pass){
    drill.results.push(pass);
    if(pass) drill.passed++;
    const {unit,spell}=drill;
    if(++drill.index<unit.words.length) return start("drill",unit.words[drill.index]);
    show("result",`<h1>${esc(unit.title)}</h1><section class="panel cluster">
      <h2>${spell?"首拼正确":"回忆通过"} ${drill.passed} / ${unit.words.length}</h2>
      <small>自由练习不改变复习计划</small>
      ${unit.words.map((e,i)=>`<p class="item">${drill.results[i]?"✓":"×"} ${esc(e.headword)}　${esc(e.definition)}</p>`).join("")}</section>`+
      btn("groups:"+unit.chapter,"返回词群","wide primary")+btn("home","今日背词","wide"));
  }
  function groupEnd(unit){
    const q=planner.queue(Date.now(),today());
    show("unitEnd",`<small>本组新词已学完</small><h1>${esc(unit.title)}</h1>
      <section class="panel cluster"><small>${groupStats(unit)}</small>${groupWords(unit)}</section>`+
      btn("start",q.retry?"开始巩固":q.fresh.length?"继续学习":"今日小结","wide primary")+
      row(btn("challenge:"+unit.index,"本组拼写挑战"),btn("bookPage:"+unit.words[0].pdfPage,"查看原页"))+btn("home","返回首页","wide"));
  }
  function bookPage(page){
    book();
    document.getElementById("pageViewButton").click();
    const input=document.getElementById("pageInput");
    input.value=page;
    input.dispatchEvent(new Event("change",{bubbles:true}));
    window.scrollTo(0,0);
  }
  function topicMap(){
    const total=Object.keys(db.cards).length;
    show("map",btn("home","‹ 今日背词")+`<h1>专题计划</h1>
      <section class="panel">
        <h2>全书 · ${total} / ${entries.length}</h2>
        <progress max="${entries.length}" value="${total}"></progress>
        <small>每天按照完整词群均衡分配。只在学了新词的日子计一天。点选专题可切换学习顺序。</small>
      </section>`+chapters.map(c=>{
        const a=planner.topic(c.number,day());
        const active=db.focus===a.number && db.schedule==="topics";
        return `<section class="panel topic">
          <h2>${String(a.number).padStart(2,"0")}　${esc(c.title)}</h2>
          <small>${a.learned} / ${a.total} 词　·　${!a.left.length?"新词已学完":a.learned||active?"第 "+a.day+" / "+a.length+" 天":"未开始"}</small>
          <progress value="${a.learned}" max="${a.total}"></progress>
          ${btn("groups:"+a.number,"查看 "+a.chapterUnits.length+" 个词群","wide")}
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
      <small>回忆通过 ${t.recallPassed||0}/${t.recallTotal||"—"}　·　拼写及听写 ${t.correct}/${t.attempts||"—"}</small>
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
    const extra=q.extraSize;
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
      ${complete && extra?btn("extra","再学一组 · "+extra+" 词","wide"):""}
      ${t.fresh+t.reviews?summary(t,q):""}
      <section class="panel">
        ${row("学习安排",`<select id="schedule" aria-label="学习安排">${options([["topics","按专题"],["fixed","固定每日词量"]],db.schedule)}</select>`)}
        ${fixed?row("每日新词",`<select aria-label="每日新词" id="goal">${options([0,5,10,15,20,30,40,50,80,100].map(n=>[n,n?n+" 词":"只复习"]),db.goal)}</select>`)+
        row("新词范围",`<select aria-label="新词范围" id="chapter">${options([[0,"全书顺序"],...chapters.map(c=>[c.number,c.number+" · "+c.title])],db.chapter)}</select>`):
        row("本专题计划",lengthSelect(a))}
        ${row(...[["read","看词回忆"],["spell","看义拼写"],["listen","听写"]].map(([id,name])=>btn(id,name,id===db.mode?"primary":"")))}
        ${row("学完一组",btn("pause",db.pauseGroups?"查看小结":"自动继续"))}
        <small>新词按整组分配，固定词量也会学到组末。</small>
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
  let view, initial, readOpen, typedOpen, hints, first, failed, missedBoth;
  const {normalize,align,direction}=Spelling;
  const interval=days=>days===1?"明天":days+" 天后";
  function start(kind="daily", item){
    sessionType=kind;
    if(kind==="daily"){
      const t=today(),q=planner.queue(Date.now(),t);
      current=q.due[0] || q.fresh[0];
      if(q.retry) {
        if(planner.begin(t)) save();
        current=byId.get(t.loop.pending[0]);
        sessionType="repeat";
        round=t.loop.round;
      }
    } else current=item;
    if(!current) return home();
    const reason=today().targets?.[current.id];
    const retryReason=sessionType==="repeat"?reason:null;
    missedBoth=retryReason==="both";
    initial=sessionType==="drill"?(drill.spell?"spell":"read"):
      missedBoth?"read":retryReason || db.mode;
    view=initial;
    answer="";
    failed=readOpen=typedOpen=false;
    first=null;
    hints=0;
    card();
    if(view==="listen") play(current.audioWord);
  }
  function rememberInput(){
    const field=root.querySelector("#guess");
    if(field) answer=field.value;
  }
  function switchView(next){
    if(view===next || view==="listen" || sessionType==="drill" && drill.spell) return;
    rememberInput();
    view=next;
    card(true);
  }
  function check(showAnswer=false){
    if(view==="read") readOpen=true;
    else{
      rememberInput();
      const right=!showAnswer && normalize(answer)===normalize(current.headword);
      if(first===null) first=right && !hints;
      if(!right || hints) failed=true;
      typedOpen=true;
    }
    card();
  }
  function feedback(){
    if(!answer.trim()) return "<p>已查看答案</p>";
    const edits=align(answer,current.headword);
    if(edits.every(e=>e.kind==="ok")) return "<p>拼写正确 ✓</p>";
    const chars=edits.map(e=>{
      if(e.kind==="ok") return esc(e.x);
      if(e.kind==="extra") return "<s>"+esc(e.x)+"</s>";
      if(e.kind==="missing") return "<ins>"+esc(e.y)+"</ins>";
      return "<mark>"+esc(e.x)+"</mark>";
    }).join("");
    return `<div class="diff">${chars}</div><small>红底为错字，删除线为多写，下划线为漏写</small>`;
  }
  function card(animate=false){
    const e=current,old=db.cards[e.id],typing=view!=="read",unit=planner.unitOf(e);
    const repeat=sessionType==="repeat", free=["list","stuck"].includes(sessionType);
    const challenge=sessionType==="drill", stubborn=repeat && planner.loop(today()).misses[e.id]>=3;
    revealed=typing?typedOpen:readOpen;
    const label=challenge?"本组练习 "+(drill.index+1)+"/"+unit.words.length:free?"自由自测":
      repeat?"第 "+round+" 轮巩固":old?"到期复习":"学习新词";
    const title=revealed||!typing?esc(e.headword):view==="spell"?esc(e.definition):"听音写词";
    const groupLabel=`词群 ${unit.number} · ${esc(unit.title)}　${unit.words.indexOf(e)+1}/${unit.words.length}`;
    let body=`<h1>${title}</h1>${btn("word","▶ 单词")}`;
    if(revealed){
      const now=new Date();
      if(sessionType==="daily") preview=Daily.choices(old,db.plan,now);
      if(typing) body+=feedback()+btn("again","重新拼写");
      body+=`<h2>${esc(e.definition)}</h2><p class="example">${esc(e.example)}</p>
        ${e.audioExample?btn("example","▶ 例句"):""}
        <details ${stubborn?"open":""}><summary>查看原书词条</summary><img width="100%" src="${e.cardImage}" alt="原书词条"></details>`;
    } else if(typing) {
      const mask=Array.from(e.headword).map((ch,i)=>i<hints||ch===" "?esc(ch):"_").join(" ");
      body+=`<input id="guess" lang="en" inputmode="text" enterkeyhint="done" maxlength="128"
        placeholder="输入英文，回车核对" aria-label="拼写答案" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
        ${hints?`<p class="diff">${mask}</p>`:""}
        ${row(btn("hint","提示"+(hints?" · "+hints:"")),btn("answer","显示答案"))}`;
    }
    const back=free?sessionType:challenge?"groups:"+unit.chapter:"home";
    const modes=view==="listen" || challenge&&drill.spell?"":`<div class="row cardModes">
      ${btn("read",typing?"右滑回忆":"看词回忆",typing?"":"primary")}
      ${btn("spell",typing?"拼写练习":"左滑拼写",typing?"primary":"")}</div>`;
    let bottom="";
    if(!revealed) bottom=btn("flip",typing?"核对答案":"查看释义","wide primary");
    else if(free) bottom=btn(sessionType,"返回列表","wide");
    else if(challenge) bottom=drill.spell?btn("nextSpell","继续 →","wide primary"):
      row(btn("unknown","还不会"),btn("known","记得","primary"));
    else if(missedBoth && !typing && first===null) bottom=btn("spell","下一步 · 拼写","wide primary");
    else {
      const suggest=first===null?0:failed?2:3;
      const prompt=suggest?(failed?"本次有错误或使用了提示，建议选「困难」":"首拼正确，建议选「记得」"):"";
      bottom='<div class="ratings">'+(prompt?"<small>"+prompt+"</small>":"")+row(...["忘记","困难","记得","轻松"].map((name,i)=>{
        const hint=i<2?"下一轮":repeat?"本次通过":interval(preview[i].scheduled_days);
        return btn("rate:"+(i+1),name+"<small>"+hint+"</small>",suggest===i+1?"suggest":"");
      }))+"<small>"+(repeat?"巩固不改变长期复习日期。":"忘记或困难的词将在本轮结束后再练，明天复习。")+"</div>";
    }
    const showGroup=!typing || revealed;
    show("card",row(btn(back,"‹ 返回"),btn("star",db.stars[e.id]?"★ 已收藏":"☆ 收藏","star"))+
      `<small>${label}　/　第 ${e.chapter} 章 · ${esc(e.chapterTitle)}</small>
      ${modes}
      ${showGroup?`<details class="cluster"><summary>${groupLabel} ▾</summary>${groupWords(unit)}</details>`:""}
      ${stubborn?`<p class="hint">顽固词 · 已有 ${planner.loop(today()).misses[e.id]} 次未通过</p>`:""}
      <section class="panel face ${typing?"typing":""} ${animate?(typing?"enterSpell":"enterRead"):""}">${body}<small id="notice"></small></section>`+
      bottom+(stubborn?btn("defer","暂停这个词，明天继续","wide"):""));
    const field=root.querySelector("#guess");
    if(field){
      field.value=answer;
      field.focus();
      field.setSelectionRange(answer.length,answer.length);
    }
  }
  function rate(grade){
    if(!revealed || !current || !["daily","repeat"].includes(sessionType)) return;
    if(shownDay!==day()) return home();
    const t=today(), repeat=sessionType==="repeat", id=current.id, old=db.cards[id];
    if(!repeat && old && Daily.dueAt(old)>Date.now()) return home();
    const unit=planner.unitOf(current);
    if(!db.skills) db.skills={};
    const skill=db.skills[id] || (db.skills[id]={});
    if(readOpen){
      skill.known=grade>2;
      if(!repeat) {
        t.recallTotal=(t.recallTotal||0)+1;
        t.recallPassed=(t.recallPassed||0)+Number(skill.known);
      }
    }
    if(first!==null){
      skill.typed=first;
      skill.hints=(skill.hints||0)+hints;
      if(!repeat){
        t.attempts++;
        if(first) t.correct++;
      }
    }
    if(!t.targets) t.targets={};
    if(grade<=2){
      t.targets[id]=first===null?"read":view==="listen"?"listen":grade===1 && readOpen?"both":"spell";
    }else delete t.targets[id];
    planner.score(t,current,grade,repeat,repeat?null:preview[grade-1],new Date());
    db.days[day()]=t;
    save();
    if(!old && db.pauseGroups && unit.words.every(e=>db.cards[e.id])) return groupEnd(unit);
    start();
  }
  function extra(){
    const t=today(), q=planner.queue(Date.now(),t);
    const slot=q.fixed?"fixed":q.active.number;
    if(!t.extra) t.extra={};
    t.extra[slot]=Math.max(0,q.done-q.baseGoal)+q.extraSize;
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
    extra, inspect:id=>start("stuck",byId.get(id)), open:id=>start("list",byId.get(id)),
    word:()=>play(current.audioWord), example:()=>play(current.audioExample), rate:n=>rate(Number(n)),
    star:()=>{toggle(current.id);root.querySelector('[data-act="star"]').textContent=db.stars[current.id]?"★ 已收藏":"☆ 收藏"},
    flip:()=>check(),answer:()=>check(true),
    hint:()=>{rememberInput(); hints=Math.min(hints+1,current.headword.length);card()},
    again:()=>{answer="";typedOpen=false;card()},
    groups:groupMap, review:i=>beginDrill(i,false),challenge:i=>beginDrill(i,true),
    nextSpell:()=>nextDrill(first), known:()=>nextDrill(true),unknown:()=>nextDrill(false),bookPage,
    pause:()=>{db.pauseGroups=!db.pauseGroups;save();home()}
  };
  let touch=null;
  root.ontouchstart=event=>{
    touch=null;
    if(screen!=="card" || event.touches.length!==1 || event.target.closest("input,details,select,.ratings")) return;
    const {clientX:x,clientY:y}=event.touches[0];
    if(x>26 && x<window.innerWidth-26) touch={x,y};
  };
  root.ontouchcancel=()=>{touch=null};
  root.ontouchend=event=>{
    const start=touch;
    touch=null;
    if(!start || screen!=="card" || event.touches.length || !event.changedTouches.length) return;
    const end=event.changedTouches[0];
    const move=direction(end.clientX-start.x,end.clientY-start.y);
    if(!move) return;
    if(event.cancelable) event.preventDefault();
    switchView(move<0?"spell":"read");
  };
  root.onclick=event=>{
    const button=event.target.closest("[data-act]");
    if(!button)return;
    if(shownDay!==day())return home();
    const [action,arg]=button.dataset.act.split(":");
    if(["read","spell","listen"].includes(action)){
      if(screen==="card") switchView(action);
      else {db.mode=action;save();home()}
    } else actions[action](arg);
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
    if(screen==="card" && view==="spell" && initial==="read"){switchView("read");return true}
    if(screen==="groups"){topicMap();return true}
    if(screen==="card" && sessionType==="drill"){groupMap(drill.unit.chapter);return true}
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
