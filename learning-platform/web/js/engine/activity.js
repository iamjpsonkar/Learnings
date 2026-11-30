// Activity-derived helpers: streaks, the daily goal, and the heat-map grid. Pure (the clock is a YYYY-MM-DD string argument).
import { addDays, ymd } from '../core/util.js';

export const GOAL_OPTIONS = [0, 5, 10, 20, 40];

/** Consecutive days with activity ending today (or yesterday if nothing has been done yet today). */
export function streak(activity, today) {
  let n = 0;
  let d = activity[today] ? today : addDays(today, -1);
  while (activity[d]) { n++; d = addDays(d, -1); }
  return n;
}

/** { goal, done, pct, met } for today. A goal of 0 means off. */
export function goalProgress(activity, today, goal) {
  const done = activity[today] || 0;
  if (!goal) return { goal: 0, done, pct: 0, met: false };
  return { goal, done, pct: Math.min(100, Math.round((done / goal) * 100)), met: done >= goal };
}

/** Days in the last `days` days (ending today) on which the goal was met. */
export function goalDaysMet(activity, today, goal, days = 7) {
  if (!goal) return 0;
  let n = 0;
  for (let i = 0; i < days; i++) if ((activity[addDays(today, -i)] || 0) >= goal) n++;
  return n;
}

/** Columns (weeks) of 7 cells {date, n|null, level 0-4} for the heat-map. n is null for future days. */
export function heatmapGrid(activity, today, weeks = 12) {
  const end = new Date(`${today}T00:00:00`);
  const start = new Date(end);
  start.setDate(end.getDate() - (weeks * 7 - 1) - end.getDay());
  const max = Math.max(1, ...Object.values(activity));
  const cols = [];
  for (let w = 0; w <= weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start);
      dt.setDate(start.getDate() + w * 7 + d);
      const date = ymd(dt);
      const n = dt > end ? null : activity[date] || 0;
      col.push({ date, n, level: n === null ? null : n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)) });
    }
    cols.push(col);
  }
  return cols;
}
