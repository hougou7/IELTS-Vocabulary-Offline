(() => {
  "use strict";

  // Only days with newly rated words consume a topic day. For legacy cards
  // with multiple reviews the original learning date cannot be reconstructed.
  function create(db, entries, chapters) {
    const groups = new Map(chapters.map(c => [c.number, []]));
    const ids = new Map();
    for (const e of entries) {
      groups.get(e.chapter).push(e);
      ids.set(e.id,e);
    }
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
      const goal = Math.ceil((left.length+done)/remaining);
      return {number, left, done, length, goal, day:Math.min(length,prior+1),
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
      const fresh = pool.slice(0, Math.max(0,goal+extra-done));
      return {active, fixed, goal, done, pool, fresh, next:!fixed && !pool.length ? next : null};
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
    function score(t,entry,grade,repeat,card,now) {
      const id=entry.id, l=loop(t);
      if (repeat) {
        if (!l.pending.length) {
          l.pending=l.waiting;
          l.waiting=[];
          l.round++;
        }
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
    return {record, topic, plan, loop, queue, score, defer};
  }
  window.Topics={create};
})();
