import test from "node:test";
import assert from "node:assert/strict";
import { JOBS, daySlots, findSlots, checkSlot } from "./schedule.mjs";
import { makeShopTools } from "./tools.mjs";
import { readCall, readWebCall } from "../llm.mjs";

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
const U = (content) => ({ role: "user", content }), A = (content) => ({ role: "assistant", content });
const use = (id, name = "book_appointment") => ({ type: "tool_use", id, name, input: { a: 1 } });
const res = (id) => ({ type: "tool_result", tool_use_id: id, content: "{}" });
const N = ["book_appointment"];
test("a call record with real tool calls is kept", () => {
  const m = [U("hi"), A([{ type: "text", text: "ok" }, use("t1")]), U([res("t1")]), A([{ type: "text", text: "Booked." }]), U("bye")];
  assert.deepEqual(readCall(m, N), m);
});
test("call records that don't add up are refused", () => {
  assert.equal(readCall([U("hi"), A([use("t1")]), U("bye")], N), null);                     // result missing
  assert.equal(readCall([U("hi"), A([use("t1")]), U([res("t2")]), U("bye")], N), null);     // wrong result
  assert.equal(readCall([U("hi"), A([use("t1", "delete_all")]), U([res("t1")]), U("x")], N), null); // unknown tool
  assert.equal(readCall([U("hi"), U([res("t1")]), U("x")], N), null);
  assert.equal(readCall([U("hi"), A("yes")], N), null);                                     // nothing new from the caller
  assert.equal(readCall([{ role: "system", content: "x" }], N), null);
});
test("long calls are trimmed at a caller's turn, and older pages still work", () => {
  const long = []; for (let i = 0; i < 60; i++) long.push(U("q" + i), A([use("t" + i)]), U([res("t" + i)]), A("a"));
  long.push(U("last"));
  const out = readCall(long, N); assert.ok(out.length <= 120); assert.equal(typeof out[0].content, "string"); assert.equal(out[0].role, "user");
  const old = readWebCall({ messages: [A("Thanks for calling"), U("hi")] }, [{ name: "book_appointment" }]);
  assert.equal(old.length, 3); assert.equal(old[2].content, "hi");
});

test("the schedule hands back what the caller already said", async () => {
  const run = makeShopTools({ now: () => new Date("2027-01-04T18:00:00Z") });
  const a = (await run("check_schedule", { job: "changeover on rims", customer_name: "Megan Clarke", vehicle: "2019 RAV4" })).data;
  assert.deepEqual(a.already_told, { customer_name: "Megan Clarke", vehicle: "2019 RAV4" });
  assert.deepEqual(a.still_need, ["which time"]);
  const b = (await run("check_schedule", { job: "changeover on rims" })).data;
  assert.deepEqual(b.still_need, ["which time", "name", "vehicle"]);
});

test("a record that doesn't add up still keeps what Ify said", () => {
  const out = readWebCall({ messages: [
    { role: "user", content: "hi" },
    { role: "assistant", content: [{ type: "text", text: "On rims?" }, { type: "tool_use", id: "bad.id", name: "book_appointment", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "bad.id", content: "{}" }] },
    { role: "user", content: "yes" }] }, [{ name: "book_appointment" }]);
  assert.deepEqual(out.map((m) => m.content), ["hi", "On rims?", "yes"]);
});

test("a visit booked on the call can be moved, not doubled", async () => {
  const run = makeShopTools({ now: () => MON_9AM });
  const times = (await run("check_schedule", { job: "changeover on rims" })).data.open_slots;
  const r = await run("book_appointment", { job: "changeover on rims", slot: times[1], customer_name: "Megan", vehicle: "2019 RAV4", moving: true });
  assert.equal(r.data.moved, true); assert.equal(r.step.moved, true); assert.equal(r.step.title, "Visit moved");
});
