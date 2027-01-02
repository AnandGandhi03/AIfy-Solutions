// Tools for the Kestrel Tire & Auto demo. Sample data only: nothing is booked and no text is sent.
// Every tool returns { data } for the model and { step } for the live "what the shop sees" view.
import { JOBS, findSlots, checkSlot, dayLabel, isOpen } from "./schedule.mjs";

const jobEnum = { type: "string", enum: Object.keys(JOBS) };
export const SHOP_TOOLS = [
  { name: "check_schedule", description: "Find open times for a job. Returns two times to offer. Call it again with another day or time if neither suits.",
    input_schema: { type: "object", properties: {
      job: jobEnum,
      preferred_day: { type: "string", description: "today, tomorrow, a weekday, 'next week', or a date as YYYY-MM-DD. Leave out for the soonest." },
      time_of_day: { type: "string", enum: ["morning", "afternoon", "any"] },
      not_before: { type: "string", description: "Earliest start in 24-hour HH:MM, if the caller gave one, e.g. 15:00" },
      customer_name: { type: "string", description: "The caller's name, if they've said it at any point" },
      vehicle: { type: "string", description: "Year, make and model, if they've said it at any point" } }, required: ["job"] } },
  { name: "book_appointment", description: "Book one of the times returned by check_schedule. Also moves a visit booked earlier in this call: set moving to true with the new time.",
    input_schema: { type: "object", properties: {
      job: jobEnum, slot: { type: "string", description: "Exactly as returned by check_schedule" },
      customer_name: { type: "string" }, vehicle: { type: "string", description: "Year, make and model" },
      notes: { type: "string", description: "Tire size, symptoms, arriving by tow, on the spare" },
      moving: { type: "boolean", description: "True only when this replaces the visit already booked on this call" } }, required: ["job", "slot", "customer_name", "vehicle"] } },
  { name: "send_confirmation_text", description: "Text the confirmation. Only after a booking, and only if the caller said yes to a text.",
    input_schema: { type: "object", properties: { message: { type: "string", description: "Under 250 characters, starting with 'Kestrel Tire & Auto:'. Day, time, job, vehicle, price, what to bring. End with 'Reply C to change or cancel.'" } }, required: ["message"] } },
  { name: "lookup_shop_info", description: "Look up hours, prices, job lengths, what the shop does, winter tire rules, payment, location.",
    input_schema: { type: "object", properties: { topic: { type: "string" } }, required: ["topic"] } },
  { name: "notify_shop", description: "Leave something for the shop: a quote request, a callback, an unsafe car, or a message.",
    input_schema: { type: "object", properties: {
      kind: { type: "string", enum: ["quote", "callback", "unsafe", "message"] },
      summary: { type: "string", description: "One line the owner can act on" }, customer_name: { type: "string" }, vehicle: { type: "string" } }, required: ["kind", "summary"] } },
  { name: "transfer_to_person", description: "Put the caller through to someone at the shop.",
    input_schema: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] } },
  { name: "end_call", description: "End the call after saying goodbye, with a summary for the owner.",
    input_schema: { type: "object", properties: {
      summary: { type: "string", description: "One or two sentences: who called, what they needed, what was done." },
      outcome: { type: "string", enum: ["booked", "answered", "quote", "callback", "transferred", "other"] } }, required: ["summary", "outcome"] } },
];

const KB = [
  { keys: ["hour", "open", "close", "weekend", "saturday", "sunday", "holiday"], answer: "Monday to Friday 8 AM to 6 PM, Saturday 9 AM to 4 PM, closed Sundays, New Year's Day, Canada Day, Remembrance Day and Christmas Day." },
  { keys: ["changeover", "swap", "switch", "change over", "rims"], answer: "Tire changeover: $80 plus tax if the other set is on rims, about 30 minutes. $120 plus tax if the tires are off rims, about an hour." },
  { keys: ["flat", "puncture", "nail", "patch", "plug"], answer: "Flat repair is $40 plus tax if the tire can be repaired, about 30 minutes. Some damage can't be repaired safely; the technician checks first." },
  { keys: ["oil", "lube"], answer: "Oil change: $95 plus tax, about 45 minutes." },
  { keys: ["brake"], answer: "Brake inspection: $60 plus tax, about an hour. Any brake repair is quoted after the inspection." },
  { keys: ["winter tire", "winter tires", "snow tire", "m+s", "snowflake", "legal", "law"], answer: "Most BC highways require winter tires from October 1 to March 31, and mountain passes to April 30. They need the M+S or mountain-snowflake symbol and at least 3.5 mm of tread. Follow the signs on your route, and check DriveBC before you go." },
  { keys: ["new tire", "buy", "all-season", "all season", "quote", "brand", "price of tires"], answer: "New tire prices depend on size and brand, so they aren't given on the call. Take the size from the sidewall and any brand or budget, and the shop sends a quote." },
  { keys: ["walk", "without appointment", "drop in"], answer: "Walk-ins are welcome when a bay is free, and one bay is held for them from noon to 2 PM." },
  { keys: ["pay", "card", "debit", "credit", "cash"], answer: "Visa, Mastercard, debit and cash, when you pick up the car." },
  { keys: ["where", "address", "location", "direction", "park"], answer: "This is a sample shop, so there is no real address. A real shop's agent would give the address and parking directions." },
  { keys: ["make", "model", "european", "truck", "electric", "hybrid", "tesla"], answer: "The shop works on most cars and light trucks. For electric or specialty vehicles, take a message so the shop can confirm." },
];

export const CALLER_ID = "604-555-0199"; // fictional number standing in for the visitor's caller ID
const mask = `•••-•••-${CALLER_ID.slice(-4)}`;

export function makeShopTools({ now = () => new Date() } = {}) {
  return async function runShopTool(name, input = {}) {
    switch (name) {
      case "check_schedule": {
        const r = findSlots(input, now());
        if (r.error) return { data: { error: r.error } };
        if (!r.offered.length) return { data: { open_slots: [], note: "No openings in the next four weeks. Take a message for the shop." } };
        const picks = new Set(r.offered.map((s) => s.slot));
        const shown = r.shown.filter((s) => picks.has(s.slot) || s.start % 60 === 0);
        // Hand back what the caller already gave, so the agent doesn't ask for it twice
        const told = {}, need = ["which time"];
        for (const [k, label] of [["customer_name", "name"], ["vehicle", "vehicle"]]) {
          const v = String(input[k] || "").trim().slice(0, 80);
          if (v) told[k] = v; else need.push(label);
        }
        return {
          data: { already_told: told, still_need: need, open_slots: r.offered.map((s) => s.slot), price: r.job.price, takes: `${r.job.minutes} minutes`, note: r.note },
          step: { step: "schedule", title: "Checked the bays", day: dayLabel(r.offered[0].day), offered: r.offered.map((s) => s.slot),
            slots: shown.map((s) => ({ time: s.time, status: picks.has(s.slot) ? "offered" : s.open ? "open" : "booked" })) },
        };
      }
      case "book_appointment": {
        if (!String(input.customer_name || "").trim() || !String(input.vehicle || "").trim()) return { data: { booked: false, error: "Ask for the caller's name and vehicle first." } };
        const hit = checkSlot(input.job, input.slot, now());
        if (!hit) return { data: { booked: false, error: "That time isn't open. Call check_schedule and offer the times it returns." } };
        const job = JOBS[input.job];
        const b = { customer_name: input.customer_name, vehicle: input.vehicle, service: job.label, slot: hit.slot, bay: `Bay ${hit.bay}`, length: `${job.minutes} min`, price: `${job.price}, plus tax`, notes: input.notes };
        return { data: { booked: true, ...(input.moving === true ? { moved: true, note: "The earlier time was released." } : {}), slot: hit.slot, job: job.label, price: b.price }, step: { step: "booked", title: input.moving === true ? "Visit moved" : "Visit booked", moved: input.moving === true, booking: b } };
      }
      case "send_confirmation_text":
        return { data: { sent: true }, step: { step: "text", title: "Confirmation text", to: mask, body: String(input.message || "").slice(0, 300), real: false } };
      case "lookup_shop_info": {
        const q = String(input.topic || "").toLowerCase();
        const hits = KB.filter((k) => k.keys.some((w) => q.includes(w)));
        const answer = hits.length ? hits.slice(0, 2).map((h) => h.answer).join(" ") : "Not on file. Don't guess: offer to have the shop call back, and use notify_shop.";
        return { data: { answer }, step: hits.length ? { step: "kb", title: "Answered a question", topic: input.topic, answer } : undefined };
      }
      case "notify_shop":
        return { data: { delivered: true }, step: { step: "advisor", title: "Note for the shop", note: { ...input, priority: input.kind === "unsafe" ? "high" : "normal" } } };
      case "transfer_to_person": {
        const open = isOpen(now());
        return {
          data: open
            ? { transferring: true, note: "Demo: nobody is really on the other end. Say you're putting them through now, then explain in one short sentence that on a real shop's line it would ring through, and offer to keep helping." }
            : { transferring: false, note: "The shop is closed. Ask for their name and what it's about, then use notify_shop with kind callback." },
          step: { step: "transfer", title: open ? "Put through to the shop" : "Asked for a person after hours", reason: input.reason, open },
        };
      }
      case "end_call":
        return { data: { ok: true }, step: { step: "summary", title: "Owner summary", ...input } };
      default:
        return { data: { error: "unknown tool" } };
    }
  };
}
