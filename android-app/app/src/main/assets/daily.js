(() => {
  "use strict";
  const plans = {
    sprint: [1, 1, 2, 4],
    standard: [1, 1, 3, 7],
    long: [1, 2, 4, 10]
  };
  scheduler.parameters.enable_short_term = false;

  // Use local calendar arithmetic so a DST change cannot move the 04:00 cutoff.
  function boundary(value, offset = 0) {
    const d = new Date(value);
    return new Date(d.getFullYear(), d.getMonth(),
      d.getDate() + offset - (d.getHours() < 4 ? 1 : 0), 4);
  }
  function key(value, offset = 0) {
    const d = boundary(value, offset);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
  }
  function dueAt(card) {
    const due = new Date(card.due);
    // Legacy minute steps belong to the day after the last rating. Keep
    // overdue reviews due, even if this is the first launch after an update.
    if (!card.last_review) return +boundary(due);
    const earliest = +boundary(card.last_review, 1);
    if (!card.scheduled_days) return earliest;
    return Math.max(earliest, +boundary(due));
  }
  function choices(old, plan, now) {
    const grades = scheduler.repeat(old || newCard(now), now);
    return Object.values(grades).map(({card}, i) => {
      const days = old ? Math.max(1, card.scheduled_days) : plans[plan][i];
      return {...card, scheduled_days: days, due: boundary(now, days)};
    });
  }
  function forecast(cards, now) {
    const dates = Array.from({length:7}, (_, i) => +boundary(now, i + 1));
    const counts = dates.map(() => 0);
    for (const card of Object.values(cards)) {
      const index = dates.indexOf(dueAt(card));
      if (index >= 0) counts[index]++;
    }
    return counts;
  }
  window.Daily = {plans, boundary, key, dueAt, choices, forecast};
})();
