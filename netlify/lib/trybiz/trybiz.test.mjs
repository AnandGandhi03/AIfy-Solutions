import test from "node:test";
import assert from "node:assert/strict";
import { normalizeUrl, isPrivateIp, extract, pickSubpages, fetchPage } from "./site.mjs";
import { cleanProfile, parseJson } from "./profile.mjs";
import { makeTryTools } from "./tools.mjs";
import { tryPrompt, greeting } from "./prompt.mjs";

test("url rules", () => {
  assert.equal(normalizeUrl("example.com").href, "https://example.com/");
  for (const bad of ["ftp://x.com", "http://localhost", "http://127.0.0.1", "http://10.0.0.1/", "https://a.com:8080", "http://user:pw@a.com", "printer.local", "nodot", ""]) assert.equal(normalizeUrl(bad), null, bad);
});
test("private ips", () => {
  for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "0.0.0.0"]) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ["8.8.8.8", "142.250.1.1", "2606:4700::1111"]) assert.ok(!isPrivateIp(ip), ip);
});
test("extract", () => {
  const html = `<html><head><title>Glow Salon | Surrey</title><meta name="description" content="Cuts &amp; colour"><script type="application/ld+json">{"@type":"HairSalon","telephone":"604-555-0100"}</script><style>.x{}</style></head>
  <body><nav><a href="/services">Services</a><a href="/contact-us">Contact</a><a href="https://other.com/x">x</a><a href="/menu.pdf">pdf</a></nav><h1>Welcome</h1><p>Open Tue&ndash;Sat</p><a href="tel:+16045550100">Call</a><script>alert(1)</script></body></html>`;
  const e = extract(html, new URL("https://glowsalon.ca/"));
  assert.equal(e.title, "Glow Salon | Surrey"); assert.equal(e.description, "Cuts & colour");
  assert.deepEqual(e.phones, ["+16045550100"]); assert.equal(e.jsonld.length, 1);
  assert.ok(!e.text.includes("alert")); assert.ok(e.text.includes("## Welcome"));
  assert.deepEqual(e.links.map((l) => l.path), ["/services", "/contact-us"]);
  assert.deepEqual(pickSubpages(e.links).map((l) => l.path), ["/contact-us", "/services"]);
});
test("redirect to private address is refused", async () => {
  const fake = async () => ({ status: 302, ok: false, headers: new Headers({ location: "http://169.254.169.254/latest" }) });
  await assert.rejects(fetchPage(new URL("https://a.com/"), { fetchImpl: fake, check: async () => {} }), /bad_redirect/);
});
test("profile cleaning", () => {
  const p = cleanProfile(parseJson('Here: {"business_name":"Glow Salon","business_type":"hair salon","services":[{"name":"Cut","price":"$45"}],"booking_noun":"Appointment!","sample_questions":["Can I get a cut Friday?"]}'), "glowsalon.ca");
  assert.equal(p.business_name, "Glow Salon"); assert.equal(p.booking_noun, "appointment"); assert.equal(p.sample_questions.length, 3);
  assert.equal(cleanProfile({}, "x.ca").business_name, "x.ca");
});
test("tools drive the live view", async () => {
  const run = makeTryTools({ business_name: "Glow Salon", booking_noun: "appointment" });
  const s = await run("check_schedule", { day: "friday", part_of_day: "morning" });
  assert.equal(s.step.step, "schedule"); assert.equal(s.data.open_times.length, 2);
  const b = await run("book_appointment", { customer_name: "Sam", slot: s.data.open_times[0] });
  assert.match(b.step.booking.confirmation, /^GL-\d{4}$/);
  assert.equal((await run("end_call", { outcome: "booked", summary: "x" })).step.step, "summary");
});
test("prompt keeps website facts as data", () => {
  const p = { business_name: "Glow Salon", business_type: "hair salon", booking_noun: "appointment", services: [] };
  assert.match(tryPrompt(p), /<business_facts>/); assert.match(greeting(p), /Glow Salon, this is Ify/);
});
