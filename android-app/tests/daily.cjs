const assert = require("node:assert/strict");
const test = require("node:test");
global.window = global;
const base = "../app/src/main/assets/";
require(base+"fsrs.js");
const at = new Date(2026, 11, 23, 17, 35);
const legacy = JSON.parse(JSON.stringify(scheduler.next(newCard(at),at,3).card));
require(base+"daily.js");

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

test("old data, daily completion, optional practice and extra words",()=>{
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
  const original = {goal:5,chapter:0,mode:"read",cards:{w0:old},stars:{w0:true},
    days:{[Daily.key(now)]:{fresh:1,reviews:0,correct:0,attempts:0}}};
  let raw=JSON.stringify(original);
  const root={};
  const app={
    Daily, BOOK_DATA:{entries,chapters:[]}, IeltsAndroid:{}, setInterval(){},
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
  assert.match(root.el.innerHTML,/今日任务已完成/);
  const after=raw;
  click("reinforce");
  for(const i of [1,2]){
    assert(root.el.innerHTML.includes("word"+i));
    click("flip");
    click("advance");
  }
  assert.equal(raw,after);
  click("extra");
  for(let i=0;i<5;i++){click("flip");click("rate:3")}
  const result=JSON.parse(raw);
  assert.equal(result.days[Daily.key(now)].fresh,10);
  assert.equal(result.goal,5);
  assert.deepEqual(result.stars,original.stars);
  assert.deepEqual(result.cards.w0,JSON.parse(JSON.stringify(old)));
  assert.match(root.el.innerHTML,/今日任务已完成/);
});
