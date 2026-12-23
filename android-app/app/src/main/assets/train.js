(() => {
  "use strict";
  const { entries, chapters } = window.BOOK_DATA;
  const byId = new Map(entries.map(e => [e.id, e]));
  const key = "ielts-practice-1";
  const db = JSON.parse(localStorage.getItem(key) || "null") ||
    {goal:20, chapter:0, cards:{}, stars:{}, days:{}, mode:"read"};
  const save = () => localStorage.setItem(key, JSON.stringify(db));
  const day = (offset=0) => {
    const d = new Date();
    d.setDate(d.getDate()+offset);
    return [d.getFullYear(),d.getMonth()+1,d.getDate()].join("-");
  };
  const today = () => db.days[day()] || {fresh:0, reviews:0, correct:0, attempts:0};
  const esc = s => String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const stars = () => entries.filter(e => db.stars[e.id]);
  const queue = () => {
    const due = entries.filter(e => db.cards[e.id] && Date.parse(db.cards[e.id].due)<=Date.now())
      .sort((a,b)=> Date.parse(db.cards[a.id].due)-Date.parse(db.cards[b.id].due));
    const fresh = entries.filter(e => !db.cards[e.id] && (!db.chapter || e.chapter===db.chapter))
      .slice(0,Math.max(0,db.goal-today().fresh));
    return {due,fresh};
  };
  const root = document.createElement("div");
  root.id="train";
  const resume=document.createElement("button");
  resume.id="resume";
  resume.textContent="返回背词";
  document.body.append(root,resume);
  const sound = new Audio();
  const bookAudio = document.getElementById("audioPlayer");
  let screen, current, revealed, practice, answer, preview;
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
    const next=Math.min(...Object.values(db.cards).map(c=>Date.parse(c.due)));
    const metric=(a,b)=>`<div><strong>${a}</strong><small>${b}</small></div>`;
    show("home",`<small>雅思词汇真经　/　${new Date().toLocaleDateString("zh-CN")}</small>
      <h1>今日背词</h1>
      <section class="panel heroBox">
        ${row(metric(due.length,"待复习"),metric(fresh.length,"待新学"),metric(t.fresh+"/"+db.goal,"新词进度"))}
        <progress max="${db.goal}" value="${t.fresh}"></progress>
        ${due.length+fresh.length ? btn("start",due.length?"开始复习 →":"学习新词 →","wide") :
          `<p>当前任务已完成</p><small>下次复习　${isFinite(next)?new Date(next).toLocaleString("zh-CN"):"暂无"}</small>${btn("home","刷新任务","wide")}`}
      </section>
      <section class="panel">
        ${row("每日新词",`<select aria-label="每日新词" id="goal">${options([0,5,10,15,20,30,40,50,80,100].map(n=>[n,n?n+" 词":"只复习"]),db.goal)}</select>`)}
        ${row("新词范围",`<select aria-label="新词范围" id="chapter">${options([[0,"全书顺序"],...chapters.map(c=>[c.number,c.number+" · "+c.title])],db.chapter)}</select>`)}
        <small>到期词优先，跨章节复习。新词按全书合计。</small>
        ${row(...[["read","看词回忆"],["spell","看义拼写"],["listen","听写"]].map(([id,name])=>btn(id,name,id===db.mode?"primary":"")))}
      </section>
      ${row(btn("list","★ 生词本 "+stars().length),btn("book","查词与原书"))}
      <section class="panel"><h2>学习记录</h2>
        <small>累计已学 ${n} / ${entries.length}　·　今日复习 ${t.reviews} 次</small>
        ${chart()}
        <small>近七天评分次数　·　今日拼写及听写答对 ${t.correct} / ${t.attempts}</small>
      </section>`);
  }
  function chart(){
    const days=Array.from({length:7},(_,i)=>day(i-6));
    const counts=days.map(d=>{const t=db.days[d];return t?t.fresh+t.reviews:0});
    return '<div class="row bars">'+counts.map((n,i)=>
      `<span>${n}<i style="height:${Math.max(2,n*60/Math.max(1,...counts))}px"></i>${i===6?"今天":days[i].split("-").pop()+"日"}</span>`).join("")+"</div>";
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
  function start(item){
    practice=!!item;
    const {due,fresh}=queue();
    current=item || due[0] || fresh[0];
    if(!current) return home();
    answer="";
    revealed=false;
    card();
    if(db.mode==="listen") play(current.audioWord);
  }
  const normalize=s=>s.trim().toLowerCase().replace(/\s+/g," ").replace(/[’‘]/g,"'");
  const interval=ms=>ms>=86400000?Math.round(ms/86400000)+" 天":ms>=3600000?Math.round(ms/3600000)+" 小时":Math.max(1,Math.round(ms/60000))+" 分钟";
  function card(){
    const e=current, old=db.cards[e.id], typing=db.mode!=="read";
    const correct=normalize(answer)===normalize(e.headword);
    const title=revealed||!typing?esc(e.headword):db.mode==="spell"?esc(e.definition):"听音写词";
    let body=`<h1>${title}</h1>${btn("word","▶ 单词")}`;
    if(revealed){
      const now=new Date();
      preview=scheduler.repeat(old||newCard(now),now);
      body+=`<p class="hint">${typing?(correct?"拼写正确":answer?"你的拼写　"+esc(answer):"未填写"):""}</p>
        <h2>${esc(e.definition)}</h2>
        <p class="example">${esc(e.example)}</p>
        ${e.audioExample?btn("example","▶ 例句"):""}
        <details><summary>查看原书词条</summary><img width="100%" src="${e.cardImage}" alt="原书词条"></details>`;
    } else if(typing) body+='<input id="guess" placeholder="输入英文，按回车核对" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">';
    show("card",row(btn(practice?"list":"home","‹ 返回"),btn("star",db.stars[e.id]?"★ 已收藏":"☆ 收藏","star"))+
      `<small>${practice?"生词自测":old?"到期复习":"学习新词"}　/　第 ${e.chapter} 章 · ${esc(e.chapterTitle)}</small>
      <section class="panel face">${body}<small id="notice"></small></section>`+
      (!revealed?btn("flip",typing?"核对答案":"查看释义","wide primary"):practice?btn("list","返回生词本","wide"):
      '<div class="ratings">'+row(...["忘记","困难","记得","轻松"].map((label,i)=>
        btn("rate:"+ (i+1),label+"<small>"+interval(preview[i+1].card.due-preview[i+1].card.last_review)+"</small>")))+"</div>"));
  }
  function rate(grade){
    if(!revealed || practice || !current) return;
    const t=today();
    const id=current.id;
    t[db.cards[id]?"reviews":"fresh"]++;
    if(db.mode!=="read"){
      t.attempts++;
      if(normalize(answer)===normalize(current.headword)) t.correct++;
    }
    db.days[day()]=t;
    db.cards[id]=scheduler.next(db.cards[id]||newCard(),new Date(),Number(grade)).card;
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
  const actions={home, list, book, export:exportAnki, start:()=>start(),
    open:id=>start(byId.get(id)), word:()=>play(current.audioWord),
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
  root.onchange=event=>{if(["chapter","goal"].includes(event.target.id)){
    db[event.target.id]=Number(event.target.value);save();home();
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
    if(screen==="card" && practice)list();else home();
    return true;
  };
  api.pauseForBackground=()=>{sound.pause();pause()};
  setInterval(()=>{if(screen==="home"&&!root.hidden&&!document.hidden&&!root.querySelector("select:focus")){
    const y=root.scrollTop;home();root.scrollTop=y;
  }},30000);
  home();
})();
