import test from "node:test";
import assert from "node:assert/strict";
import { JOBS, daySlots, findSlots, checkSlot } from "./schedule.mjs";
import { makeShopTools } from "./tools.mjs";
import { withCallLog } from "../llm.mjs";

const at = (iso) => new Date(iso);              // Vancouver is UTC-8 in January
const MON_9AM = at("2027-01-11T17:00:00Z");
const day = (s) => new Date(s + "T00:00:00Z");

test("every slot follows the shop's rules, for every job over four weeks", () => {
  for (const key of Object.keys(JOBS)) for (let i = 1; i < 28; i++) {
    const d = new Date(day("2027-01-11").getTime() + i * 86400000), wd = d.getUTCDay();
    const slots = daySlots(d, JOBS[key], MON_9AM);
    if (wd === 0) { assert.equal(slots.length, 0); continue; }
    const [open, close] = wd === 6 ? [540, 960] : [480, 1080];
    for (const s of slots.filter((x) => x.open)) {
      const end = s.start + JOBS[key].minutes;
      assert.ok(s.start >= open && end <= close - 30, `${key} ${s.slot}`);
      assert.ok(JOBS[key].bays.includes(s.bay));
      assert.ok(!(s.bay === 2 && s.start < 840 && end > 720), `walk-in bay used: ${s.slot}`);
    }
  }
});
test("every job can be offered two times from any day", () => {
  for (const key of Object.keys(JOBS)) for (let i = 0; i < 14; i++) {
    const r = findSlots({ job: key }, new Date(MON_9AM.getTime() + i * 86400000));
    assert.equal(r.offered.length, 2, `${key} day ${i}`);
  }
});
test("same-day needs two hours' notice", () => {
  for (const s of daySlots(day("2027-01-11"), JOBS["flat repair"], MON_9AM)) assert.ok(s.start >= 660);
  assert.equal(daySlots(day("2027-01-11"), JOBS["flat repair"], at("2027-01-12T01:00:00Z")).length, 0); // 5 PM
});
test("day and time requests are respected", () => {
  for (const s of findSlots({ job: "oil change", preferred_day: "Thursday" }, MON_9AM).offered) assert.match(s.slot, /^Thursday, Jan 14/);
  const sun = findSlots({ job: "oil change", preferred_day: "sunday" }, MON_9AM);
  assert.match(sun.note, /closed on Sunday/); assert.match(sun.offered[0].slot, /^Monday, Jan 18/);
  for (const s of findSlots({ job: "flat repair", time_of_day: "afternoon", not_before: "15:00" }, MON_9AM).offered) assert.ok(s.start >= 900);
  assert.ok(findSlots({ job: "flat repair", preferred_day: "2026-12-01" }, MON_9AM).error);
  assert.ok(findSlots({ job: "engine rebuild" }, MON_9AM).error);
  assert.match(findSlots({ job: "flat repair", preferred_day: "next week" }, MON_9AM).offered[0].slot, /Jan 18/);
});
test("closed on holidays", () => {
  assert.equal(daySlots(day("2027-01-01"), JOBS["oil change"], at("2026-12-30T17:00:00Z")).length, 0);
  assert.match(findSlots({ job: "oil change", preferred_day: "today" }, at("2027-01-01T17:00:00Z")).offered[0].slot, /^Saturday, Jan 2/);
});
test("offered slots can be booked; taken, closed and invented ones are refused", async () => {
  const run = makeShopTools({ now: () => MON_9AM });
  const { data } = await run("check_schedule", { job: "changeover on rims" });
  const ok = await run("book_appointment", { job: "changeover on rims", slot: data.open_slots[0], customer_name: "Megan Clarke", vehicle: "2019 RAV4" });
  assert.equal(ok.data.booked, true); assert.equal(ok.step.booking.service, "Tire changeover, on rims");
  const busy = daySlots(day("2027-01-14"), JOBS["oil change"], MON_9AM).find((s) => !s.open);
  for (const slot of [busy.slot, "Sunday, Jan 17 at 10:00 AM", "Thursday, Jan 14 at 7:00 PM", "whenever"]) {
    const r = await run("book_appointment", { job: "oil change", slot, customer_name: "A", vehicle: "B" });
    assert.equal(r.data.booked, false, slot); assert.equal(r.step, undefined);
  }
  assert.equal((await run("book_appointment", { job: "oil change", slot: data.open_slots[0], customer_name: "", vehicle: "B" })).data.booked, false);
  assert.ok(checkSlot("changeover on rims", data.open_slots[1], MON_9AM));
});
test("new tires never get a price, and after-hours transfers become messages", async () => {
  assert.doesNotMatch((await makeShopTools()("lookup_shop_info", { topic: "new tires price" })).data.answer, /\$\d/);
  assert.equal((await makeShopTools({ now: () => at("2027-01-12T04:00:00Z") })("transfer_to_person", { reason: "x" })).data.transferring, false);
  assert.equal((await makeShopTools({ now: () => MON_9AM })("transfer_to_person", { reason: "x" })).data.transferring, true);
});
test("the call log reaches the agent on the caller's latest turn only", () => {
  const m = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "bye" }];
  const out = withCallLog(m, ["BOOKED: x", 5, null]);
  assert.match(out[2].content, /- BOOKED: x\n?\]/); assert.ok(out[2].content.endsWith("bye"));
  assert.equal(out[0].content, "a"); assert.equal(m[2].content, "bye");
  assert.equal(withCallLog(m, undefined), m); assert.equal(withCallLog(m, "junk"), m);
});
