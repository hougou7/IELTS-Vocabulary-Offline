const assert = require("node:assert/strict");
const test = require("node:test");
global.window = global;
const base = "../app/src/main/assets/";
require(base+"fsrs.js");
const at = new Date(2026, 11, 23, 17, 35);
const legacy = JSON.parse(JSON.stringify(scheduler.next(newCard(at),at,3).card));
require(base+"daily.js");
require(base+"topics.js");
require(base+"spelling.js");

test("legacy learning step stays out until the next 04:00 without rewriting memory",()=>{
  const snapshot=JSON.stringify(legacy);
  assert.equal(Daily.dueAt(legacy), +new Date(2026,11,24,4));
  assert.equal(Daily.key(new Date(2026,11,24,3,59)), "2026-12-23");
  assert.equal(Daily.key(new Date(2026,11,24,4)), "2026-12-24");
  assert.deepEqual(Daily.forecast({legacy},at), [1,0,0,0,0,0,0]);
  const choices=Daily.choices(legacy,"standard",new Date(2026,11,24,4));
  assert(choices.every(c=>c.reps===2 && c.state===2 && c.scheduled_days>=1));
  assert.equal(JSON.stringify(legacy),snapshot);
});

test("first ratings and forecast match all plans",()=>{
  for(const [plan,expected] of Object.entries({sprint:[1,1,2,4],standard:[1,1,3,7],long:[1,2,4,10]})){
    const cards=Daily.choices(null,plan,at);
    assert.deepEqual(cards.map(c=>c.scheduled_days),expected);
    cards.forEach((c,i)=>assert.equal(+c.due, +Daily.boundary(at,expected[i])));
    if(plan==="standard") assert.deepEqual(Daily.forecast(cards,at),[2,0,1,0,0,0,1]);
  }
});
test("FSRS subsequent intervals and 4am boundary through DST and year change",()=>{
  for(const when of [new Date(2026,2,7,12),new Date(2026,9,31,17),new Date(2026,11,31,21)]){
    const first=Daily.choices(null,"standard",when)[2];
    const options=Daily.choices(JSON.parse(JSON.stringify(first)),"standard",first.due);
    assert(options.every(c=>c.due.getHours()===4 && c.due>first.due && c.state===2));
    assert(options[2].scheduled_days>3);
  }
});

test("old data, daily completion, repeat rounds and extra words",()=>{
  const vm = require("node:vm");
  const fs = require("node:fs");
  const now = new Date();
  const entries = Array.from({length:12},(_,i)=>({
    id:"w"+i, headword:"word"+i, definition:"meaning", chapter:1
  }));
  const old = scheduler.next(newCard(now),now,3).card;
  old.scheduled_days=0;
  old.due=new Date(+now+600000);
  old.state=1;
  const original = {schedule:"fixed",goal:5,chapter:0,mode:"read",cards:{w0:old},stars:{w0:true},
    days:{[Daily.key(now)]:{fresh:1,reviews:0,correct:0,attempts:0}}};
  let raw=JSON.stringify(original);
  const root={};
  const app={
    Daily, Topics, Spelling, BOOK_DATA:{entries,chapters:[{number:1,title:"Test"}]}, IeltsAndroid:{}, setInterval(){},
    localStorage:{getItem:()=>raw,setItem:(k,v)=>{assert.equal(k,"ielts-practice-1");raw=v}},
    document:{createElement:()=>({querySelector:()=>null}),body:{append(el){Object.assign(root,{el})},classList:{add(){}}},
      getElementById:()=>({pause(){}}),querySelectorAll:()=>[],addEventListener(){}},
    Audio:class {pause(){}}, MutationObserver:class {observe(){}}
  };
  app.window=app;
  vm.runInNewContext(fs.readFileSync(__dirname+"/"+base+"train.js","utf8"),app);
  const click=act=>{
    assert(root.el.innerHTML.includes('data-act="'+act+'"'),act);
    root.el.onclick({target:{closest:()=>({dataset:{act}})}});
  };
  assert.equal(raw,JSON.stringify(original));
  click("start");
  for(let rating=1;rating<=4;rating++){
    assert(root.el.innerHTML.includes("word"+rating));
    click("flip");
    assert(!root.el.innerHTML.includes("分钟"));
    click("rate:"+rating);
  }
  const before=JSON.parse(raw);
  for(const i of [1,2,1,1]){
    assert(root.el.innerHTML.includes("word"+i));
    click("flip");
    if(i===1 && JSON.parse(raw).days[Daily.key(now)].loop.misses.w1<3) click("rate:2");
    else click("rate:3");
  }
  const after=JSON.parse(raw);
  assert.deepEqual(before.cards,after.cards);
  assert.equal(after.days[Daily.key(now)].loop.repeats,4);
  assert.match(root.el.innerHTML,/今日任务已完成/);
  assert.match(root.el.innerHTML,/顽固词 1/);
  click("extra");
  click("flip");click("rate:3");
  const result=JSON.parse(raw);
  assert.equal(result.days[Daily.key(now)].fresh,6);
  assert.equal(result.goal,5);
  assert.deepEqual(result.stars,original.stars);
  assert.deepEqual(result.cards.w0,JSON.parse(JSON.stringify(old)));
  assert.match(root.el.innerHTML,/今日任务已完成/);
});

function fixture(size=167) {
  const entries=Array.from({length:size+6},(_,i)=>({chapter:i<size?1:2,id:"word"+i}));
  const chapters=[{number:1},{number:2}];
  const db={goal:20,days:{},cards:{}};
  const create=()=>Topics.create(db,entries,chapters);
  const planner=create();
  const day=n=>new Date(2026,11,23+n,16);
  const log=n=>db.days[Daily.key(day(n))] ||= {fresh:0,reviews:0};
  function learn(index,n,g=3) {
    const e=entries[index],now=day(n);
    planner.score(log(n),e,g,false,Daily.choices(db.cards[e.id],"standard",now)[g-1],now);
  }
  return {planner,db,entries,chapters,day,log,learn};
}

test("quota recalculates after partial/extra days, skips inactivity and advances chapters",()=>{
  const {planner,db,day,log,learn}=fixture();
  const q=n=>planner.queue(day(n),log(n));
  assert.equal(q(0).fresh.length,56);
  for(let i=0;i<40;i++) learn(i,0);
  assert.equal(q(0).fresh.length,16);
  assert.equal(q(3).fresh.length,64);
  assert.equal(q(3).fresh[0].id,"word40");
  assert.equal(q(3).active.day,2);
  for(let i=40;i<110;i++)learn(i,3);
  assert.equal(q(4).fresh.length,57);
  for(let i=110;i<167;i++)learn(i,4);
  assert.equal(q(4).next.number,2);
  db.lengths[2]=2;
  assert.equal(q(5).fresh.length,3);
  assert.equal(q(5).active.number,2);
});

test("resume mid-round; postpone a stubborn word until next day without another FSRS score",()=>{
  const {planner,entries,chapters,db,log,day,learn}=fixture(3);
  learn(0,0,2);learn(1,0,1);
  const t=log(0);
  planner.score(t,entries[0],2,true,null,day(0));
  const copy=JSON.parse(JSON.stringify(db));
  const resumed=Topics.create(copy,entries,chapters);
  const today=copy.days[Daily.key(day(0))];
  const queue=()=>resumed.queue(day(0),today);
  assert.equal(queue().retry.id,entries[1].id);
  resumed.score(today,entries[1],3,true,null,day(0));
  assert.equal(queue().round,2);
  resumed.score(today,entries[0],1,true,null,day(0));
  assert.equal(queue().round,3);
  resumed.defer(today,entries[0].id);
  assert.equal(queue().count,0);
  assert.deepEqual(today.loop.paused,["word0"]);
  assert.equal(copy.cards.word0.reps,1);
  assert.equal(resumed.queue(day(1),log(1)).due.length,2);
  const old=copy.cards.word0;
  resumed.score(log(1),entries[0],2,false,Daily.choices(old,"standard",day(1))[1],day(1));
  assert.equal(copy.cards.word0.reps,2);
  assert.equal(Daily.dueAt(copy.cards.word0),+Daily.boundary(day(2)));
});
