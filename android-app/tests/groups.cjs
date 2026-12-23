const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
global.window=global;
for(const name of ["fsrs","daily","groups","topics","spelling"])
  require("../app/src/main/assets/"+name+".js");
const {entries,chapters}=JSON.parse(fs.readFileSync(__dirname+"/../../index.html","utf8")
  .split("window.BOOK_DATA = ")[1].split("\n")[0].replace(/;\s*$/,""));
const date="2026-12-23";
const empty=()=>({cards:{},days:{},goal:20});
test("all groups cover the book once and stay together across columns and pages",()=>{
  const p=Topics.create(empty(),entries,chapters);
  assert.equal(p.units.length,991);
  assert.deepEqual(p.units.flatMap(u=>u.words.map(e=>e.id)),entries.map(e=>e.id));
  assert.equal(new Set(entries.map(e=>e.id)).size,3670);
  assert.deepEqual(p.units.map(u=>[u.words[0].id,u.title]),GROUPS);
  assert.deepEqual(p.units[2].words.map(e=>e.headword),["core","crust","mantle"]);
  assert.deepEqual(p.units[4].words.map(e=>e.headword),["disaster","mishap","catastrophic","calamity"]);
  assert.equal(p.units.filter(g=>g.words[0].pdfPage!==g.words.at(-1).pdfPage).length,178);
});
test("all 22 chapters keep groups whole for every supported duration",()=>{
  const db=empty(),p=Topics.create(db,entries,chapters);
  for(const c of chapters) for(let length=1;length<=30;length++){
    db.lengths[c.number]=length;
    db.focus=c.number;
    const q=p.plan(date,{fresh:0});
    const assigned=[...q.active.assignments];
    assert.equal(assigned.length,q.active.chapterUnits.length);
    assert.deepEqual(q.fresh,assigned.filter(([,d])=>d===1).flatMap(([u])=>u.words));
    assert.equal(assigned.at(-1)[1],Math.min(length,assigned.length));
  }
});
test("partial legacy group, no repeats and fixed quota rounded to group end",()=>{
  const db=empty();
  db.cards.w0001={reps:2};
  db.schedule="fixed";db.goal=3;
  const p=Topics.create(db,entries,chapters);
  assert.deepEqual(p.plan(date,{fresh:0}).fresh.map(e=>e.id),["w0002","w0003","w0004","w0005","w0006","w0007"]);
  db.goal=0;
  assert.equal(p.plan(date,{fresh:0}).fresh.length,0);
});
test("swipe direction and spelling alignment",()=>{
  const {align,direction}=Spelling;
  assert.equal(direction(-65,15),-1);
  assert.equal(direction(120,5),1);
  assert.equal(direction(-65,52),0);
  assert.equal(direction(52,0),0);
  for(const [input,kind] of [["crsut", "change"],["cruust","extra"],["crst","missing"]])
    assert(align(input,"crust").some(e=>e.kind===kind));
  assert(align("  Carbon   Dioxide ","carbon dioxide").every(e=>e.kind==="ok"));
});
test("quota of five remains seven while rating every word, even after reload",()=>{
  const db=empty(),now=new Date(2026,11,23,18);
  db.goal=5;db.schedule="fixed";
  const t={fresh:0,reviews:0};
  db.days[date]=t;
  for(let i=0;i<7;i++){
    const p=Topics.create(db,entries,chapters),q=p.queue(now,t);
    assert.equal(q.fresh.length,7-i);
    p.score(t,q.fresh[0],3,false,Daily.choices(null,"standard",now)[2],now);
  }
  assert.equal(Topics.create(db,entries,chapters).queue(now,t).fresh.length,0);
});
test("every chapter day stays on its initial boundary across 3670 ratings",()=>{
  const db=empty(),p=Topics.create(db,entries,chapters);
  let offset=0;
  for(const c of chapters) {
    db.focus=c.number;
    for(let k=0;k<3;k++){
      const now=new Date(2026,11,23+offset++,17), day=Daily.key(now);
      const t=db.days[day]={fresh:0,reviews:0};
      const all=p.plan(day,t).fresh;
      assert(all.length);
      for(const [i,e] of all.entries()){
        const q=p.plan(day,t);
        assert.equal(q.fresh.length,all.length-i);
        assert.equal(q.fresh[0],e);
        p.score(t,e,3,false,Daily.choices(null,"standard",now)[2],now);
      }
      assert.equal(p.plan(day,t).fresh.length,0);
    }
  }
  assert.equal(Object.keys(db.cards).length,3670);
});

test("swipe keeps drafts, hint and retry history, and targets spelling without double scheduling",()=>{
  const vm=require("node:vm");
  const db=empty();
  db.goal=1; db.schedule="fixed"; db.mode="read"; db.chapter=0; db.stars={};
  let raw=JSON.stringify(db),root;
  const field={value:"",focus(){},setSelectionRange(){}};
  const app={
    Daily,Topics,Spelling,BOOK_DATA:{entries:entries.slice(0,1),chapters:chapters.slice(0,1)},
    IeltsAndroid:{},innerWidth:400,setInterval(){},
    localStorage:{getItem:()=>raw,setItem:(_,v)=>raw=v},
    document:{createElement:()=>({querySelector(id){
      return id==="#guess" && this.innerHTML.includes('id="guess"') ? field:null;
    }}),body:{append(el){root=el},classList:{add(){}}},
      getElementById:()=>({pause(){}}),querySelectorAll:()=>[],addEventListener(){}},
    Audio:class {pause(){}}, MutationObserver:class {observe(){}}
  };
  app.window=app;
  vm.runInNewContext(fs.readFileSync(__dirname+"/../app/src/main/assets/train.js","utf8"),app);
  const click=act=>{
    assert(root.innerHTML.includes('data-act="'+act+'"'),act);
    root.onclick({target:{closest:()=>({dataset:{act}})}});
  };
  function swipe(from,to){
    root.ontouchstart({touches:[{clientX:from,clientY:200}],target:{closest:()=>null}});
    root.ontouchend({touches:[],changedTouches:[{clientX:to,clientY:198}]});
  }
  click("start");swipe(330,60);
  assert(!root.innerHTML.includes("atmosphere"));
  field.value="atmos";swipe(60,330);swipe(330,60);
  assert.equal(field.value,"atmos");
  click("hint");field.value="atmosphare";click("flip");
  assert(root.innerHTML.includes("<mark>a</mark>"));
  click("again");field.value="atmosphere";click("flip");
  assert.deepEqual(JSON.parse(raw).cards,{});
  click("rate:2");
  assert(root.innerHTML.includes('id="guess"'));
  field.value="atmosphere";click("flip");click("rate:3");
  const after=JSON.parse(raw), t=after.days[Daily.key(Date.now())];
  assert.equal(after.cards.w0001.reps,1);
  assert.equal(t.attempts,1);assert.equal(t.correct,0);
  assert.equal(after.skills.w0001.hints,1);
  assert.equal(t.loop.repeats,1);
});
