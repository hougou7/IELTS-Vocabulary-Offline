(() => {
  "use strict";

  // Minimize squared daily word counts with contiguous, indivisible units.
  // In a tie prefer a fuller first day.
  function partition(weights, days) {
    const n=weights.length, k=Math.min(n,days);
    const sum=[0];
    for(const w of weights) sum.push(sum[sum.length-1]+w);
    const best=Array.from({length:k+1},()=>Array(n+1).fill(Infinity));
    const cut=best.map(()=>[]);
    best[0][n]=0;
    for(let d=1;d<=k;d++){
      for(let i=n-d;i>=0;i--){
        for(let j=i+1;j<=n-d+1;j++){
          const cost=(sum[j]-sum[i])**2+best[d-1][j];
          if(cost<=best[d][i]){best[d][i]=cost;cut[d][i]=j}
        }
      }
    }
    const result=[];
    for(let d=k,i=0;d>0;d--){
      result.push(cut[d][i]-i);
      i=cut[d][i];
    }
    return result;
  }

  // Only days with newly rated words consume a topic day. For legacy cards
  // with multiple reviews the original learning date cannot be reconstructed.
  function create(db, entries, chapters) {
    const groups = new Map(chapters.map(c => [c.number, []]));
    const ids = new Map();
    for (const e of entries) {
      groups.get(e.chapter).push(e);
      ids.set(e.id,e);
    }
    const starts=new Map(window.GROUPS || []);
    const units=[], unitById=new Map(), perChapter=new Map();
    for(const [number,words] of groups){
      const chapterUnits=[];
      perChapter.set(number,chapterUnits);
      for(const e of words){
        if(!chapterUnits.length || starts.has(e.id) || !starts.size){
          const unit={index:units.length,number:chapterUnits.length+1,chapter:number,
            title:starts.get(e.id)||e.headword,words:[]};
          units.push(unit);
          chapterUnits.push(unit);
        }
        const u=chapterUnits[chapterUnits.length-1];
        u.words.push(e);
        unitById.set(e.id,u);
      }
    }
    const unitOf=e=>unitById.get(e.id);
    if (!db.schedule) db.schedule = db.goal === 0 ? "fixed" : "topics";
    if (!db.lengths) db.lengths = {};
    if (!db.focus) db.focus = db.chapter || chapters[0].number;
    if (!db.topicHistory) {
      db.topicHistory = {};
      for (const [id,c] of Object.entries(db.cards)) {
        if (!ids.has(id) || c.reps !== 1 || !c.last_review) continue;
        const date = Daily.key(c.last_review);
        if (db.days[date]?.fresh) record(ids.get(id),date);
      }
    }
    function record(entry,date) {
      const history = db.topicHistory[entry.chapter] || (db.topicHistory[entry.chapter]={});
      history[date] = (history[date] || 0) + 1;
    }
    function topic(number,date) {
      const words = groups.get(number);
      const left = words.filter(e => !db.cards[e.id]);
      const history = db.topicHistory[number] || {};
      const done = history[date] || 0;
      const length = db.lengths[number] || 3;
      const prior = Object.keys(history).length - (done ? 1 : 0);
      const remaining = Math.max(1,length-prior);
      const chapterUnits=perChapter.get(number);
      const scheduled=chapterUnits.map(unit=>{
        const words=unit.words.filter(e=>{
          const c=db.cards[e.id];
          return !c || (done && c.reps===1 && c.last_review && Daily.key(c.last_review)===date);
        });
        return {unit,size:words.length};
      }).filter(g=>g.size);
      const days=[];
      let start=0;
      for(const count of partition(scheduled.map(g=>g.size),remaining)){
        days.push(scheduled.slice(start,start+count));
        start+=count;
      }
      // If a legacy day stopped inside a unit, finish that unit first.
      let goal=days[0]?.reduce((n,g)=>n+g.size,0) || done;
      if(!starts.size) goal=Math.ceil((left.length+done)/remaining);
      const assignments=new Map();
      days.forEach((list,i)=>list.forEach(g=>assignments.set(g.unit,Math.min(length,prior+i+1))));
      return {number, left, done, length, goal, chapterUnits,assignments, day:Math.min(length,prior+1),
        total:words.length, learned:words.length-left.length};
    }
    function plan(date,t) {
      const fixed = db.schedule==="fixed";
      let active = topic(db.focus,date);
      const next = chapters.find(c => c.number>db.focus && groups.get(c.number).some(e=>!db.cards[e.id]))
        || chapters.find(c => groups.get(c.number).some(e=>!db.cards[e.id]));
      // A completed chapter ends today's task. The next one starts on demand
      // or automatically on the next study day.
      if (!fixed && !active.left.length && !active.done && next) {
        db.focus = next.number;
        active = topic(db.focus,date);
      }
      const pool = fixed ? entries.filter(e=>!db.cards[e.id] && (!db.chapter || e.chapter===db.chapter)) : active.left;
      const goal = fixed ? db.goal : active.goal;
      const done = fixed ? t.fresh : active.done;
      const extra = t.extra?.[fixed?"fixed":active.number] || 0;
      let count=Math.min(pool.length,Math.max(0,goal+extra-done));
      // Fixed quotas and older saved extensions can stop inside a group.
      if(!count && pool.length && (goal || extra)) {
        const started=unitOf(pool[0]).words.some(e=>{
          const c=db.cards[e.id];
          return c?.reps===1 && c.last_review && Daily.key(c.last_review)===date;
        });
        if(started) count=1;
      }
      while(count>0 && count<pool.length && unitOf(pool[count-1])===unitOf(pool[count])) count++;
      const fresh=pool.slice(0,count);
      const extraSize=pool.length ? unitOf(pool[0]).words.filter(e=>!db.cards[e.id]).length : 0;
      return {active, fixed, goal:Math.max(goal,done+count), extraSize, baseGoal:goal, done, pool, fresh, next:!fixed && !pool.length ? next : null};
    }
    function loop(t) {
      if (!t.loop) {
        const waiting = Object.keys(t.weak || {}).filter(id=>ids.has(id));
        t.loop={round:0, pending:[], waiting, misses:Object.fromEntries(waiting.map(id=>[id,1])),
          paused:[], repeats:0};
      }
      return t.loop;
    }
    function queue(now,t) {
      const p = plan(Daily.key(now),t);
      const due = Object.entries(db.cards)
        .map(([id,card])=>({entry:ids.get(id), due:Daily.dueAt(card)}))
        .filter(x=>x.entry && x.due<=now)
        .sort((a,b)=>a.due-b.due).map(x=>x.entry);
      const l=loop(t);
      const retry = l.pending[0] || (!due.length && !p.fresh.length && l.waiting[0]);
      return {...p, due, retry:ids.get(retry), count:l.pending.length+l.waiting.length,
        round:l.round+(l.pending.length?0:1)};
    }
    function begin(t) {
      const l=loop(t);
      if(l.pending.length || !l.waiting.length) return false;
      l.pending=l.waiting;
      if(!l.round) l.pending.sort((a,b)=>unitById.get(a).index-unitById.get(b).index);
      else for(let i=l.pending.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [l.pending[i],l.pending[j]]=[l.pending[j],l.pending[i]];
      }
      l.waiting=[];
      l.round++;
      return true;
    }
    function score(t,entry,grade,repeat,card,now) {
      const id=entry.id, l=loop(t);
      if (repeat) {
        begin(t);
        if (l.pending[0]!==id) throw new Error("Unexpected repeat order");
        l.pending.shift();
        l.repeats++;
      } else {
        if (!db.cards[id]) {
          record(entry,Daily.key(now));
          t.fresh++;
        } else t.reviews++;
        if (grade<=2) {
          if (!t.weak) t.weak={};
          t.weak[id]=grade;
          card={...card,scheduled_days:1,due:Daily.boundary(now,1)};
        }
        db.cards[id]={...card,last_review:now};
      }
      if (grade<=2) {
        l.misses[id]=(l.misses[id]||0)+1;
        l.waiting.push(id);
      }
    }
    function defer(t,id) {
      const l=loop(t);
      const list=l.pending.length ? l.pending : l.waiting;
      if (list[0]!==id || !(l.misses[id]>=3)) return;
      list.shift();
      l.paused.push(id);
    }
    return {record, topic, plan, loop, queue, score, defer, units, unitOf, begin};
  }
  window.Topics={create,partition};
})();
