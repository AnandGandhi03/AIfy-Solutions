// Demo tools for the "Try Ify" call. Nothing is really booked or sent; each result also drives the live view.
export const TRY_TOOLS = [
  { name: "check_schedule", description: "Get open times on a day (demo schedule).", input_schema: { type: "object", properties: { day: { type: "string", description: "e.g. 'tomorrow', 'Friday'" }, part_of_day: { type: "string", enum: ["morning", "afternoon", "evening", "any"] }, service: { type: "string" } }, required: ["day"] } },
  { name: "book_appointment", description: "Book one of the open times.", input_schema: { type: "object", properties: { customer_name: { type: "string" }, service: { type: "string" }, slot: { type: "string", description: "Day and time, e.g. 'Friday 10 AM'" }, phone: { type: "string" } }, required: ["customer_name", "slot"] } },
  { name: "send_confirmation_text", description: "Text the caller their booking details (simulated).", input_schema: { type: "object", properties: { to: { type: "string" }, body: { type: "string", description: "Under 200 characters, starts with the business name" } }, required: ["body"] } },
  { name: "take_message", description: "Leave a message for the team to call back.", input_schema: { type: "object", properties: { caller_name: { type: "string" }, callback: { type: "string" }, reason: { type: "string" }, priority: { type: "string", enum: ["normal", "high"] } }, required: ["reason"] } },
  { name: "end_call", description: "Finish the call with a summary for the owner.", input_schema: { type: "object", properties: { outcome: { type: "string", description: "booked, answered question, message taken, or no action" }, summary: { type: "string" }, follow_up: { type: "string" } }, required: ["outcome", "summary"] } },
];

function dayLabel(day) {
  const d = String(day || "").trim();
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : "Tomorrow";
}
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const TIMES = { morning: ["9:00 AM", "9:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM"], afternoon: ["12:30 PM", "1:00 PM", "2:00 PM", "2:30 PM", "3:30 PM", "4:00 PM"], evening: ["5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"] };

export function makeTryTools(profile) {
  const state = { offered: [] };
  return async function runTool(name, input) {
    if (name === "check_schedule") {
      const part = TIMES[input.part_of_day] ? input.part_of_day : "morning";
      const day = dayLabel(input.day); const h = hash(day + profile.business_name);
      const slots = TIMES[part].map((t, i) => ({ time: t, status: (h >> i) & 1 && i % 3 !== 1 ? "booked" : "open" }));
      const open = slots.filter((s) => s.status === "open").slice(0, 2);
      if (open.length < 2) slots.forEach((s) => { if (open.length < 2 && s.status === "booked") { s.status = "open"; open.push(s); } });
      open.forEach((s) => (s.status = "offered")); state.offered = open.map((s) => `${day} ${s.time}`);
      return { data: { day, open_times: state.offered, note: "Offer these two times." }, step: { step: "schedule", day, slots } };
    }
    if (name === "book_appointment") {
      const conf = (profile.business_name.replace(/[^A-Za-z]/g, "").slice(0, 2) || "IF").toUpperCase() + "-" + String(1000 + (hash(input.slot + input.customer_name) % 9000));
      const booking = { customer_name: input.customer_name, service: input.service || profile.booking_noun, slot: input.slot, phone: input.phone || "", confirmation: conf };
      return { data: { booked: true, ...booking }, step: { step: "booked", booking } };
    }
    if (name === "send_confirmation_text") {
      const to = input.to || "the caller";
      return { data: { sent: true, simulated: true }, step: { step: "text", to, body: String(input.body || "").slice(0, 240), real: false } };
    }
    if (name === "take_message") {
      return { data: { saved: true }, step: { step: "owner", note: { summary: [input.caller_name, input.reason, input.callback && `call back ${input.callback}`].filter(Boolean).join(" · "), priority: input.priority || "normal" } } };
    }
    if (name === "end_call") {
      return { data: { ended: true }, step: { step: "summary", outcome: input.outcome, summary: input.summary, follow_up: input.follow_up || "" } };
    }
    return { data: { error: "unknown tool" } };
  };
}
