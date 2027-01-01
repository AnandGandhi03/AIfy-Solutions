// Sample schedule for Kestrel Tire & Auto (a made-up shop). The booking rules live here, in code, so the
// agent can only offer and book times that follow them. Everything is deterministic: the web demo keeps no
// state between turns, so a slot offered on one turn can be checked again on the next.
export const JOBS = {
  "changeover on rims": { label: "Tire changeover, on rims", minutes: 30, bays: [1, 2], price: "$80" },
  "changeover off rims": { label: "Tire changeover, off rims", minutes: 60, bays: [1, 2], price: "$120" },
  "flat repair": { label: "Flat repair", minutes: 30, bays: [1, 2], price: "$40 if the tire can be repaired" },
  "oil change": { label: "Oil change", minutes: 45, bays: [3], price: "$95" },
  "brake inspection": { label: "Brake inspection", minutes: 60, bays: [3], price: "$60" },
};
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const HOURS = { 1: [480, 1080], 2: [480, 1080], 3: [480, 1080], 4: [480, 1080], 5: [480, 1080], 6: [540, 960] }; // minutes; closed Sunday
const HOLIDAYS = new Set(["1-1", "7-1", "11-11", "12-25"]); // month-day
const hoursOn = (d) => (HOLIDAYS.has(`${d.getUTCMonth() + 1}-${d.getUTCDate()}`) ? undefined : HOURS[d.getUTCDay()]);
const CLOSE_BUFFER = 30, NOTICE = 120, WALKIN = { bay: 2, from: 720, to: 840 }, DAYS_AHEAD = 28;

export function vancouverNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return { day: new Date(Date.UTC(p.year, p.month - 1, p.day)), minutes: p.hour * 60 + p.minute };
}
export function isOpen(now = new Date()) {
  const t = vancouverNow(now), h = hoursOn(t.day);
  return !!h && t.minutes >= h[0] && t.minutes < h[1];
}
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const time = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "AM" : "PM"}`;
export const dayLabel = (d) => `${DAYS[d.getUTCDay()]}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;

// "Already booked" pattern for the sample shop, per bay and half hour.
function taken(day, bay, m) {
  const n = Math.floor(day.getTime() / 86400000) * 13 + bay * 17 + Math.floor(m / 60) * 7;
  return n % 5 < 2;
}
function freeBay(day, job, start) {
  for (const bay of job.bays) {
    let ok = true;
    for (let m = start; m < start + job.minutes; m += 15) {
      if (taken(day, bay, m) || (bay === WALKIN.bay && m >= WALKIN.from && m < WALKIN.to)) { ok = false; break; }
    }
    if (ok) return bay;
  }
  return null;
}
export function daySlots(day, job, now = new Date()) {
  const h = hoursOn(day); if (!h) return [];
  const t = vancouverNow(now), today = day.getTime() === t.day.getTime(), out = [];
  for (let m = h[0]; m + job.minutes <= h[1] - CLOSE_BUFFER; m += 30) {
    if (today && m < t.minutes + NOTICE) continue;
    const bay = freeBay(day, job, m);
    out.push({ day, start: m, bay, open: bay !== null, time: time(m), slot: `${dayLabel(day)} at ${time(m)}` });
  }
  return out;
}
// preferred: "today", "tomorrow", a weekday, "next week" or YYYY-MM-DD. Returns the first day to search and whether it must be that day.
function resolveDay(preferred, today) {
  const p = String(preferred || "").toLowerCase().trim();
  const iso = p.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return { from: new Date(Date.UTC(+iso[1], iso[2] - 1, +iso[3])), exact: true };
  if (/\btoday\b/.test(p)) return { from: today, exact: true };
  if (/\btomorrow\b/.test(p)) return { from: addDays(today, 1), exact: true };
  const wd = DAYS.findIndex((d) => p.includes(d.toLowerCase()));
  const nextMonday = addDays(today, ((8 - today.getUTCDay()) % 7) || 7);
  if (wd >= 0) {
    let d = /next week/.test(p) ? nextMonday : addDays(today, 1);
    while (d.getUTCDay() !== wd) d = addDays(d, 1);
    return { from: d, exact: true };
  }
  return { from: /next week/.test(p) ? nextMonday : today, exact: false };
}
export function findSlots({ job: key, preferred_day, time_of_day = "any", not_before }, now = new Date()) {
  const job = JOBS[key]; if (!job) return { error: "Not a job you can book. Take a message for the shop instead." };
  const today = vancouverNow(now).day, last = addDays(today, DAYS_AHEAD), want = resolveDay(preferred_day, today);
  if (want.from < today || want.from > last) return { error: `You can only book from today up to ${dayLabel(last)}.` };
  const nb = String(not_before || "").match(/^(\d{1,2}):(\d{2})$/), min = nb ? +nb[1] * 60 + +nb[2] : 0;
  const fits = (s) => s.open && s.start >= min && (time_of_day === "morning" ? s.start < 720 : time_of_day === "afternoon" ? s.start >= 720 : true);
  let note;
  if (want.exact && !hoursOn(want.from)) note = `The shop is closed on ${dayLabel(want.from)}. These are the next openings.`;
  else if (want.exact && !daySlots(want.from, job, now).some(fits)) note = `Nothing fits on ${dayLabel(want.from)}. These are the next openings.`;
  const offered = [];
  for (let d = want.from; d <= last && offered.length < 2; d = addDays(d, 1)) {
    for (const s of daySlots(d, job, now).filter(fits)) {
      // Two useful choices, not two back to back
      if (!offered.length || s.day > offered[0].day || s.start >= offered[0].start + 120) offered.push(s);
      if (offered.length === 2) break;
    }
    if (want.exact && !note && offered.length) break; // they asked for this day and it has room
  }
  const shown = offered.length ? daySlots(offered[0].day, job, now) : [];
  return { job, note, offered, shown };
}
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
// Looks the slot up again right before booking, so a taken, closed or invented time is refused.
export function checkSlot(key, slot, now = new Date()) {
  const job = JOBS[key]; if (!job) return null;
  const today = vancouverNow(now).day;
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const hit = daySlots(addDays(today, i), job, now).find((s) => s.open && norm(s.slot) === norm(slot));
    if (hit) return hit;
  }
  return null;
}
