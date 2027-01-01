/* "Try Ify with your website": reads the visitor's site via /api/try, then a browser voice call
   where Ify answers as their business, with a live "what you'd see" view and the lead form. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var callEl = $("#demo-call"); if (!callEl) return;
  var ENDPOINT = "/api/try";
  var GREETING = "Thanks for calling, this is Ify. How can I help you today?";
  var BIZ = null, BIZ_ID = "", BIZ_URL = "";

  var ui = {
    status: $("[data-demo-status-text]"), light: $("[data-demo-light]"), timer: $("[data-demo-timer]"),
    scroll: $("[data-demo-scroll]"), log: $("[data-demo-log]"), intro: $("[data-demo-intro]"),
    start: $("[data-demo-start]"), talk: $("[data-demo-talk]"), talkLabel: $("[data-demo-talk-label]"), end: $("[data-demo-end]"),
    type: $("[data-demo-type]"), input: $("[data-demo-input]"), note: $("[data-demo-note]"),
    feed: $("[data-demo-feed]"), steps: $("[data-demo-steps]"), form: $("[data-demo-form]"), formMsg: $("[data-demo-form-msg]"), after: $("[data-demo-after]")
  };
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var synth = window.speechSynthesis || null;

  var call = null; // { messages, startedAt, timerId, busy, ended, summary, bookings, firstUser }

  if (!SR) {
    ui.note.textContent = "Voice input isn't available in this browser, so type what you'd say (replies are still spoken where supported). Demo schedule: nothing is really booked, texts are simulated.";
  }

  // ---------- call lifecycle ----------
  ui.start.addEventListener("click", startCall);
  ui.end.addEventListener("click", function () { endCall("You ended the call."); });
  ui.talk.addEventListener("click", function () {
    if (!call || call.ended) return;
    if (listening) { stopListening(); return; }
    stopSpeaking(); listen();
  });
  ui.type.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = ui.input.value.trim(); if (!v) return;
    ui.input.value = "";
    if (!call || call.ended) { startCall(v); return; }
    stopListening(); stopSpeaking(); userSays(v);
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-say]"); if (!b) return;
    var v = b.getAttribute("data-say");
    if (!call || call.ended) startCall(v); else { stopListening(); stopSpeaking(); userSays(v); }
  });

  function startCall(firstLine) {
    if (call && !call.ended) return;
    if (!BIZ_ID) { L.url.focus(); return; }
    unlockSpeech();
    resetViews();
    call = { messages: [{ role: "assistant", content: GREETING }], startedAt: 0, busy: false, ended: false, summary: null, bookings: [], firstUser: "" };
    setStatus("Ringing…", "#9E9EA3");
    ui.start.hidden = true; ui.end.hidden = false; ui.talk.hidden = !SR;
    callEl.classList.remove("dm-idle");
    ring(2).then(function () {
      if (!call || call.ended) return;
      call.startedAt = Date.now();
      call.timerId = setInterval(tick, 500); tick();
      setStatus("Connected", "#1F5BFF");
      step("answered", "done", "Answered on the first ring at " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
      step("understood", "active");
      line("agent", GREETING);
      speak(GREETING, true);
      if (typeof firstLine === "string" && firstLine) { afterSpeech(function () { userSays(firstLine); }); }
      else afterSpeech(function () { if (SR) listen(); });
    });
  }

  function endCall(reason) {
    if (!call || call.ended) return;
    call.ended = true;
    stopListening(); clearInterval(call.timerId);
    setStatus("Call ended", "#5C5C5C");
    callEl.classList.add("dm-idle");
    ui.start.hidden = false; ui.start.lastChild.textContent = "Call again"; ui.end.hidden = true; ui.talk.hidden = true;
    if (reason) note(reason);
    // steps that never happened on this call
    $$(".dm-step", ui.steps).forEach(function (li) {
      if (!li.classList.contains("is-done")) { li.classList.remove("is-active"); li.classList.add("is-skipped"); li.querySelector("[data-detail]").textContent = "Not needed on this call"; }
    });
    if (ui.after) ui.after.hidden = false;
    var hint = el("div", "dm-card is-dark");
    hint.innerHTML = "<h3>Want Ify on your real phone?</h3><p>We connect it to your number and calendar and tune it with you.</p>";
    var a = el("a"); a.href = "#get-this"; a.textContent = "Book a 15-minute call"; a.style.cssText = "align-self:flex-start;text-decoration:none;background:#FFFFFF;color:#0A0A0A;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:600";
    hint.appendChild(a); addCard(hint);
  }

  function tick() {
    if (!call || !call.startedAt) return;
    var s = Math.floor((Date.now() - call.startedAt) / 1000);
    ui.timer.textContent = pad(Math.floor(s / 60)) + ":" + pad(s % 60);
    if (s > 600) endCall("Demo calls end after 10 minutes.");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function setStatus(t, c) { ui.status.textContent = t; ui.light.style.background = c; }

  // ---------- conversation ----------
  function userSays(text) {
    if (!call || call.ended || call.busy) return;
    text = String(text).slice(0, 600);
    if (!call.firstUser) call.firstUser = text;
    line("caller", text);
    call.messages.push({ role: "user", content: text });
    call.busy = true; setStatus("Thinking…", "#1F5BFF");
    var turn = null, agentLine = null, said = "", spokenUpTo = 0;
    var thinking = line("agent", "…"); thinking.classList.add("dm-interim");

    post({ action: "talk", id: BIZ_ID, messages: call.messages })
      .then(function (res) {
        if (!res.ok || !res.body) throw new Error(res.status === 503 ? "not_configured" : res.status === 429 ? "rate_limited" : res.status === 404 ? "expired" : "http_" + res.status);
        var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) return;
            buf += dec.decode(r.value, { stream: true });
            var i;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              var raw = buf.slice(0, i); buf = buf.slice(i + 2);
              if (raw.indexOf("data:") !== 0) continue;
              var ev; try { ev = JSON.parse(raw.slice(5)); } catch (x) { continue; }
              handle(ev);
            }
            return pump();
          });
        }
        return pump();
      })
      .catch(function (err) {
        var msg = String(err.message) === "not_configured"
          ? "The demo isn't available right now. Please try again in a few minutes, or email info@aify.solutions and we'll show you on a call."
          : String(err.message) === "rate_limited" ? "You've reached today's demo limit. Book a call and we'll walk you through it live."
          : String(err.message) === "expired" ? "This demo has expired. Paste your website again to rebuild it."
          : "Sorry, the line dropped for a moment. Please try that again.";
        if (thinking.parentNode) thinking.remove();
        line("agent", msg); speak(msg, true);
      })
      .then(function () {
        if (thinking.parentNode) thinking.remove();
        flushSpeech(true);
        if (turn && turn.length) call.messages = call.messages.concat(turn); // what was said and what the tools did
        else if (said.trim()) call.messages.push({ role: "assistant", content: said.trim() });
        else call.messages.pop(); // nothing came back: let them try again
        call.busy = false;
        if (call.ended) return;
        setStatus("Connected", "#1F5BFF");
        if (call.wantsEnd) { afterSpeech(function () { endCall(""); }); return; }
        afterSpeech(function () { if (SR && !call.ended) listen(); });
      });

    function handle(ev) {
      if (ev.type === "text") {
        if (!agentLine && !ev.delta.trim()) { said += ev.delta; return; }
        if (thinking.parentNode) thinking.remove();
        if (!agentLine) { agentLine = line("agent", ""); agentLine.startAt = said.length; }
        said += ev.delta;
        agentLine.querySelector("span").textContent = said.slice(agentLine.startAt).trim();
        scrollLog();
        flushSpeech(false);
      } else if (ev.type === "tool") {
        setStatus(TOOL_STATUS[ev.name] || "Working…", "#1F5BFF");
        if (agentLine) { flushSpeech(true); agentLine = null; said += " "; }
        markActive(ev.name);
      } else if (ev.type === "step") {
        onStep(ev);
      } else if (ev.type === "turn") {
        turn = ev.messages;
      } else if (ev.type === "error") {
        if (thinking.parentNode) thinking.remove();
        line("agent", ev.message);
      }
    }
    function flushSpeech(all) {
      var pending = said.slice(spokenUpTo);
      var m = all ? pending : (pending.match(/^[\s\S]*[.!?](?=\s)/) || [""])[0];
      if (m && m.trim()) { spokenUpTo += m.length; speak(m.trim()); }
    }
  }

  var TOOL_STATUS = { check_schedule: "Checking the schedule…", book_appointment: "Booking…", send_confirmation_text: "Texting the customer…", take_message: "Leaving a note for the team…", end_call: "Wrapping up…" };
  var TOOL_STEP = { check_schedule: "schedule", book_appointment: "booked", send_confirmation_text: "text", take_message: "owner", end_call: "summary" };
  function markActive(tool) { var s = TOOL_STEP[tool]; if (s) step(s, "active"); }

  // ---------- behind the scenes ----------
  function resetViews() {
    ui.log.innerHTML = "";
    $$("[data-demo-example]").forEach(function (n) { n.remove(); });
    ui.feed.innerHTML = "";
    ui.timer.textContent = "00:00";
    $$(".dm-step", ui.steps).forEach(function (li) {
      li.classList.remove("is-done", "is-active", "is-skipped");
      li.querySelector("[data-detail]").textContent = li.getAttribute("data-default") || li.querySelector("[data-detail]").textContent;
    });
  }
  $$(".dm-step", ui.steps).forEach(function (li) { li.setAttribute("data-default", li.querySelector("[data-detail]").textContent); });

  function step(key, state, detail) {
    var li = $('.dm-step[data-step="' + key + '"]', ui.steps); if (!li) return;
    if (li.classList.contains("is-done") && state === "active") return;
    li.classList.remove("is-active", "is-skipped");
    li.classList.add(state === "done" ? "is-done" : "is-active");
    if (detail) li.querySelector("[data-detail]").textContent = detail;
  }
  function understood(label) { var li = $('.dm-step[data-step="understood"]', ui.steps); if (li && li.classList.contains("is-done")) return; step("understood", "done", label); }

  function onStep(s) {
    var c;
    if (s.step === "schedule") {
      understood("Wants to book");
      step("schedule", "done", s.day + ": " + s.slots.filter(function (x) { return x.status === "offered"; }).length + " openings offered");
      c = card("Schedule", s.day);
      var row = el("div", "dm-slots");
      s.slots.forEach(function (x) { var p = el("span", "dm-slot" + (x.status === "booked" ? " is-booked" : x.status === "offered" ? " is-offered" : "")); p.textContent = x.time; p.setAttribute("data-time", x.time); row.appendChild(p); });
      c.appendChild(row); addCard(c); lastSlots = row;
    } else if (s.step === "booked") {
      var b = s.booking || {};
      understood("Wants to book");
      step("booked", "done", (b.slot || "") + " · " + (b.service || ""));
      if (lastSlots) $$(".dm-slot", lastSlots).forEach(function (p) { if (b.slot && b.slot.indexOf(p.getAttribute("data-time")) >= 0) { p.className = "dm-slot is-picked"; } });
      c = card(cap((BIZ && BIZ.booking_noun) || "Appointment") + " booked", "Confirmation " + (b.confirmation || ""), true);
      c.appendChild(rows([["Customer", b.customer_name], ["For", b.service], ["When", b.slot], ["Mobile", b.phone]]));
      addCard(c); call && call.bookings.push(b);
    } else if (s.step === "text") {
      step("text", "done", "To " + s.to + (s.real ? "" : " (simulated in this demo)"));
      c = card("Text message", "To " + s.to);
      var sms = el("div", "dm-sms"); sms.textContent = s.body; c.appendChild(sms); addCard(c);
    } else if (s.step === "owner") {
      var n = s.note || {};
      understood("Needs the team");
      step("owner", "done", n.summary ? n.summary.slice(0, 90) : "Note added");
      c = card("Note for your team", n.priority === "high" ? "High priority" : "Call back");
      var p = el("p"); p.textContent = n.summary || ""; c.appendChild(p); addCard(c);
    } else if (s.step === "kb") {
      understood("Question: " + (s.topic || "store info"));
      c = card("Answered a question", "Knowledge base");
      var q = el("p"); q.innerHTML = "<b style='color:#0A0A0A;font-weight:600'></b>"; q.firstChild.textContent = cap(s.topic || ""); c.appendChild(q);
      var a = el("p"); a.textContent = s.answer || ""; c.appendChild(a); addCard(c);
    } else if (s.step === "recall") {
      understood("Recall check");
      c = card(s.title, s.vehicle || "Recall lookup", (s.recalls || []).length === 0);
      var rp = el("p"); rp.textContent = (s.recalls || []).length ? s.recalls.map(function (r) { return r.campaign + " · " + r.remedy + " · parts " + r.parts.toLowerCase(); }).join("; ") : "Checked against the manufacturer recall list."; c.appendChild(rp); addCard(c);
    } else if (s.step === "status") {
      understood("Checking on a repair");
      c = card(s.title, s.who || "Repair order", s.status === "Ready for pickup");
      c.appendChild(rows([["Status", s.status], ["Work", s.work_done || s.work], ["Total", s.total], [s.pickup_until ? "Pickup until" : "Ready by", s.pickup_until || s.estimated_ready]]));
      addCard(c);
    } else if (s.step === "transfer") {
      understood("Needs a person");
      c = card("Handed to an advisor", "Warm transfer");
      var tp = el("p"); tp.textContent = (s.reason || "") + ". In a real store, the call would ring through to an advisor with this note."; c.appendChild(tp); addCard(c);
    } else if (s.step === "summary") {
      step("summary", "done", "Outcome: " + (s.outcome || "logged"));
      if (call) { call.summary = s; call.wantsEnd = true; }
      c = el("div", "dm-card is-dark");
      var h = el("div", "dm-card-h"); h.innerHTML = "<span style='color:#9E9EA3'>Call log</span>"; var tag = el("span", "dm-tag is-blue"); tag.textContent = cap(s.outcome || "logged"); h.appendChild(tag); c.appendChild(h);
      var h4 = el("h3"); h4.textContent = "Call summary"; c.appendChild(h4);
      var sp = el("p"); sp.textContent = s.summary || ""; c.appendChild(sp);
      if (s.follow_up) { var fp = el("p"); fp.textContent = "Follow-up: " + s.follow_up; c.appendChild(fp); }
      addCard(c);
      var f = ui.form && ui.form.querySelector("[name=notes]");
      if (f && !f.value) f.placeholder = "Anything we should know?";
    }
  }
  var lastSlots = null;
  function card(title, meta, check) {
    var c = el("div", "dm-card");
    var h = el("div", "dm-card-h"); var m = el("span"); m.textContent = meta || ""; h.appendChild(m);
    var t = el("span", "dm-tag"); t.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); h.appendChild(t);
    c.appendChild(h);
    var h4 = el("h3");
    if (check) h4.innerHTML = '<span style="width:20px;height:20px;border-radius:99px;background:#1F5BFF;display:inline-flex;align-items:center;justify-content:center"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg></span>';
    h4.appendChild(document.createTextNode(title)); c.appendChild(h4);
    return c;
  }
  function rows(pairs) {
    var dl = el("dl", "dm-rows"); dl.style.margin = "0";
    pairs.forEach(function (p) { if (!p[1]) return; var dt = el("dt"); dt.textContent = p[0]; var dd = el("dd"); dd.textContent = p[1]; dl.appendChild(dt); dl.appendChild(dd); });
    return dl;
  }
  function addCard(c) { ui.feed.appendChild(c); ui.feed.scrollTop = ui.feed.scrollHeight; }

  // ---------- transcript ----------
  function line(who, text) {
    if (ui.intro && ui.intro.parentNode) ui.intro.remove();
    var d = el("div", "dm-line " + (who === "agent" ? "dm-agent" : "dm-caller"));
    var s = el("small"); s.textContent = who === "agent" ? "Ify" : "You (customer)";
    var t = el("span"); t.textContent = text;
    d.appendChild(s); d.appendChild(t); ui.log.appendChild(d); scrollLog();
    return d;
  }
  function note(text) { var d = el("div", "dm-line dm-interim"); var t = el("span"); t.textContent = text; d.appendChild(t); ui.log.appendChild(d); scrollLog(); }
  function scrollLog() { ui.scroll.scrollTop = ui.scroll.scrollHeight; }

  // ---------- voice out ----------
  var speakQueue = 0, speechWaiters = [], speechDeadline = 0, deadlineTimer = null;
  function pickVoice() {
    if (!synth) return null;
    var vs = synth.getVoices().filter(function (v) { return /^en(-|_)/i.test(v.lang); });
    // Best built-in voices first: downloaded "Premium"/"Enhanced" voices on Apple, "Natural"/"Neural"/"Online" on Edge and Windows, Google voices on Chrome.
    function score(v) {
      var n = v.name, s = 0;
      if (/premium/i.test(n)) s += 60; else if (/enhanced/i.test(n)) s += 50;
      if (/natural|neural/i.test(n)) s += 55; if (/online/i.test(n)) s += 20;
      if (/^Google/.test(n)) s += 30;
      if (/Ava|Zoe|Allison|Samantha|Aria|Jenny|Emma|Serena|Evan|Nathan/.test(n)) s += 10;
      if (/en(-|_)(US|CA)/i.test(v.lang)) s += 5;
      if (/Fred|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Junior|Ralph|Kathy|Grandma|Grandpa|Rocko|Shelley|Flo|Eddy|Reed|Sandy/.test(n)) s -= 100;
      return s;
    }
    vs.sort(function (a, b) { return score(b) - score(a); });
    return vs[0] || null;
  }
  // Natural voice: Ify's lines are voiced by /api/tts and played in order through Web Audio.
  // If the voice service isn't available, it falls back to the browser's built-in voice.
  var ac = null, ttsOff = false, playChain = Promise.resolve(), playing = null, speechGen = 0;
  function unlockSpeech() {
    var AC = window.AudioContext || window.webkitAudioContext;
    try { if (!ac && AC) ac = new AC(); if (ac && ac.state === "suspended") ac.resume(); if (ac) { var b = ac.createBuffer(1, 1, 22050), src = ac.createBufferSource(); src.buffer = b; src.connect(ac.destination); src.start(0); } } catch (e) { ac = null; }
    if (!ac) ttsOff = true;
    if (synth) { try { synth.cancel(); var u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch (e) {} }
  }
  function synthSpeak(text, done) {
    if (!synth) { setTimeout(done, 300); return; }
    var u = new SpeechSynthesisUtterance(String(text).replace(/AIfy/g, "A.I.-fy").replace(/\bIfy\b/g, "Eye-fee"));
    var v = pickVoice(); if (v) u.voice = v; u.rate = 1.04; u.pitch = 1;
    var fired = false; var fin = function () { if (!fired) { fired = true; done(); } };
    u.onend = u.onerror = fin; setTimeout(fin, 1500 + text.length * 90);
    synth.speak(u);
  }
  function fetchVoice(text) {
    return fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text }) })
      .then(function (r) { if (!r.ok) throw new Error("tts_" + r.status); return r.arrayBuffer(); })
      .then(function (buf) { return new Promise(function (res, rej) { var p = ac.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); }); });
  }
  function speak(text, isWhole) {
    if (!text) return;
    speakQueue++; callEl.classList.remove("dm-listening");
    // Never let the call stall waiting for audio.
    speechDeadline = Math.max(speechDeadline, Date.now()) + 5000 + text.length * 90;
    var gen = speechGen;
    var audio = ttsOff ? null : fetchVoice(text).catch(function () { ttsOff = true; return null; });
    playChain = playChain.then(function () {
      if (gen !== speechGen) return;
      return Promise.resolve(audio).then(function (buf) {
        if (gen !== speechGen) return;
        if (!buf) return new Promise(function (res) { synthSpeak(text, res); });
        return new Promise(function (res) {
          try { var src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); playing = src; src.onended = function () { playing = null; res(); }; src.start(0); setTimeout(res, buf.duration * 1000 + 800); }
          catch (e) { synthSpeak(text, res); }
        });
      });
    }).then(function () { speakQueue = Math.max(0, speakQueue - 1); if (!speakQueue) drain(); });
  }
  function stopSpeaking() { speechGen++; try { if (playing) playing.stop(); } catch (e) {} playing = null; playChain = Promise.resolve(); if (synth) { try { synth.cancel(); } catch (e) {} } speakQueue = 0; drain(); }
  function afterSpeech(fn) {
    if (!speakQueue && !(synth && (synth.speaking || synth.pending))) { setTimeout(fn, 250); return; }
    speechWaiters.push(fn);
    clearTimeout(deadlineTimer);
    deadlineTimer = setTimeout(function () { if (speechWaiters.length) { speakQueue = 0; drain(); } }, Math.max(0, speechDeadline - Date.now()) + 300);
  }
  function drain() { clearTimeout(deadlineTimer); speechDeadline = 0; var w = speechWaiters; speechWaiters = []; w.forEach(function (f) { setTimeout(f, 200); }); }

  // ---------- voice in ----------
  var rec = null, listening = false, micDenied = false;
  function listen() {
    if (!SR || micDenied || !call || call.ended || call.busy || listening) return;
    rec = new SR(); rec.lang = "en-CA"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    var interim = null, finalText = "";
    rec.onresult = function (e) {
      var t = "", f = "";
      for (var i = 0; i < e.results.length; i++) { if (e.results[i].isFinal) f += e.results[i][0].transcript; else t += e.results[i][0].transcript; }
      finalText = f;
      var show = (f + " " + t).trim();
      if (!interim) { interim = line("caller", show); interim.classList.add("dm-interim"); } else interim.querySelector("span").textContent = show;
      scrollLog();
    };
    rec.onerror = function (e) {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") { micDenied = true; note(e.error === "audio-capture" ? "No microphone found. Type below instead; replies are still spoken." : "Microphone blocked. Allow it in your browser settings, or type below."); ui.talk.hidden = true; }
    };
    rec.onend = function () {
      listening = false; callEl.classList.remove("dm-listening"); ui.talkLabel.textContent = "Tap to talk";
      if (interim) interim.remove();
      var v = finalText.trim();
      if (v && call && !call.ended) userSays(v);
      else if (call && !call.ended && !call.busy) setStatus("Connected · tap to talk", "#1F5BFF");
    };
    try { rec.start(); listening = true; callEl.classList.add("dm-listening"); ui.talkLabel.textContent = "Listening… tap to stop"; setStatus("Listening…", "#FFFFFF"); } catch (e) { listening = false; }
  }
  function stopListening() { if (rec && listening) { try { rec.stop(); } catch (e) {} } }

  // ---------- ring tone ----------
  function ring(times) {
    return new Promise(function (resolve) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { setTimeout(resolve, 900); return; }
      try {
        var ac = new AC(), t = ac.currentTime, g = ac.createGain(); g.gain.value = 0.0001; g.connect(ac.destination);
        [440, 480].forEach(function (f) { var o = ac.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + times * 1.4); });
        for (var i = 0; i < times; i++) { var s = t + i * 1.4; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.05, s + 0.05); g.gain.setValueAtTime(0.05, s + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.85); }
        setTimeout(function () { try { ac.close(); } catch (e) {} resolve(); }, times * 1400 - 400);
      } catch (e) { setTimeout(resolve, 900); }
    });
  }

  // ---------- lead form ----------
  if (ui.form) ui.form.addEventListener("submit", function (e) {
    e.preventDefault();
    var fd = new FormData(ui.form), data = {};
    fd.forEach(function (v, k) { data[k] = v; });
    data.source = "Try Ify page"; data.page = "try"; data.interest = "AI receptionist"; if (BIZ_URL) data.notes = ((data.notes || "") + "\nWebsite: " + BIZ_URL).trim();
    if (call && call.summary) data.demo_summary = (call.summary.summary || "") + (call.bookings.length ? " | Booked: " + call.bookings.map(function (b) { return b.service + " " + b.slot; }).join(", ") : "");
    var btn = ui.form.querySelector("[type=submit]"); btn.disabled = true; btn.textContent = "Sending…";
    fetch("/api/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error(x.j && x.j.error || "error");
        ui.form.innerHTML = '<div style="grid-column:1/-1;display:flex;flex-direction:column;gap:12px;padding:12px 0"><span style="width:44px;height:44px;border-radius:99px;background:#1F5BFF;display:inline-flex;align-items:center;justify-content:center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg></span><h3 style="margin:0;font-size:24px;font-weight:600;letter-spacing:-0.02em">Thanks, we\'ll be in touch.</h3><p style="margin:0;font-size:16px;line-height:1.55;color:#5C5C5C">We reply within one business day to set up your 15-minute call.</p></div>';
      })
      .catch(function (err) { btn.disabled = false; btn.textContent = "Book my call"; ui.formMsg.textContent = String(err.message) === "error" ? "Couldn't send just now. Please email info@aify.solutions." : err.message; ui.formMsg.style.color = "#0A0A0A"; });
  });


  // ---------- learn the business from its website ----------
  var L = {
    form: $("[data-try-form]"), url: $("[data-try-url]"), go: $("[data-try-go]"), msg: $("[data-try-msg]"), progress: $("[data-try-progress]"),
    learned: $("[data-try-learned]"), title: $("[data-try-title]"), facts: $("[data-try-facts]"), services: $("[data-try-services]"),
    source: $("[data-try-source]"), callwrap: $("[data-try-callwrap]"), name: $("[data-try-name]"), sugg: $("[data-try-sugg]"), reset: $("[data-try-reset]")
  };
  var MSG_DEFAULT = L.msg ? L.msg.innerHTML : "";
  function stage(name) {
    L.progress.hidden = false;
    var order = ["reading", "learning", "ready"], at = order.indexOf(name);
    $$("li", L.progress).forEach(function (li, i) {
      var d = $(".dm-dot", li);
      d.style.background = i < at ? "#1F5BFF" : "#FFFFFF"; d.style.borderColor = i <= at ? "#1F5BFF" : "#E4E4E1";
      d.style.animation = i === at ? "aify-pulse 1.6s ease-out infinite" : "none";
      li.style.color = i <= at ? "#0A0A0A" : "#5C5C5C";
    });
  }
  function setBusy(b) { L.go.disabled = b; L.url.disabled = b; L.go.textContent = b ? "Building…" : "Build my receptionist"; }
  function failMsg(t) { L.progress.hidden = true; L.msg.textContent = t; L.msg.style.color = "#0A0A0A"; setBusy(false); }

  L.form.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = L.url.value.trim(); if (!v) return;
    if (call && !call.ended) endCall("");
    setBusy(true); L.msg.innerHTML = MSG_DEFAULT; L.msg.style.color = "#5C5C5C"; stage("reading");
    var got = false;
    post({ action: "learn", url: v })
      .then(function (res) {
        if (!res.ok || !res.body) throw new Error(res.status === 503 ? "not_configured" : res.status === 429 ? "rate_limited" : "http_" + res.status);
        var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) return;
            buf += dec.decode(r.value, { stream: true });
            var i;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              var raw = buf.slice(0, i); buf = buf.slice(i + 2);
              if (raw.indexOf("data:") !== 0) continue;
              var ev; try { ev = JSON.parse(raw.slice(5)); } catch (x) { continue; }
              if (ev.type === "progress") stage(ev.stage);
              else if (ev.type === "profile") { got = true; stage("ready"); (function (pe) { setTimeout(function () { showProfile(pe); }, 350); })(ev); }
              else if (ev.type === "fail") { got = true; failMsg(ev.message); }
              else if (ev.type === "error") { got = true; failMsg(ev.message); }
            }
            return pump();
          });
        }
        return pump();
      })
      .catch(function (err) {
        got = true;
        failMsg(String(err.message) === "rate_limited" ? "You've tried a few websites today. Book a call and we'll set up a full demo for you."
          : String(err.message) === "not_configured" ? "The demo isn't available right now. Please try again in a few minutes, or email info@aify.solutions and we'll show you on a call."
          : "Something went wrong reading that site. Please try again.");
      })
      .then(function () { if (!got) failMsg("Something went wrong reading that site. Please try again."); });
  });
  if (L.reset) L.reset.addEventListener("click", function () {
    if (call && !call.ended) endCall("");
    L.learned.hidden = true; L.callwrap.hidden = true; L.progress.hidden = true; L.url.value = ""; L.url.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  function showProfile(ev) {
    var p = ev.profile || {};
    BIZ = p; BIZ_ID = ev.id; GREETING = ev.greeting || GREETING;
    BIZ_URL = L.url.value.trim();
    setBusy(false); L.progress.hidden = true;
    L.title.textContent = p.business_name + (p.business_type ? ", " + p.business_type : "");
    L.source.textContent = "What Ify learned" + (ev.pages ? " from " + ev.pages + (ev.pages === 1 ? " page" : " pages") : "");
    L.facts.innerHTML = "";
    [["Where", p.location || p.address], ["Hours", p.hours], ["Phone", p.phone], ["Books", p.booking]].forEach(function (r) {
      if (!r[1]) return; var dt = el("dt"); dt.textContent = r[0]; var dd = el("dd"); dd.textContent = r[1]; dd.style.textAlign = "left"; L.facts.appendChild(dt); L.facts.appendChild(dd);
    });
    L.services.innerHTML = "";
    (p.services || []).slice(0, 8).forEach(function (sv) { var t = el("span", "dm-slot"); t.textContent = sv.name + (sv.price ? " · " + sv.price : ""); t.style.fontFamily = "inherit"; L.services.appendChild(t); });
    L.name.textContent = p.business_name;
    L.sugg.innerHTML = "";
    (p.sample_questions || []).forEach(function (q) { var b = el("button", "dm-sugg"); b.type = "button"; b.setAttribute("data-say", q); b.textContent = "\u201C" + q + "\u201D"; L.sugg.appendChild(b); });
    var ex = $("[data-try-sms-example]"); if (ex) ex.textContent = p.business_name + ": you're booked tomorrow at 10:00 AM. Reply C to change.";
    var f = ui.form; if (f) { var bi = f.querySelector("[name=business]"); if (bi && !bi.value) bi.value = p.business_name; var su = f.querySelector("[name=site_url]"); if (su) su.value = BIZ_URL; }
    if (ui.intro && !ui.intro.parentNode) { ui.log.innerHTML = ""; ui.log.appendChild(ui.intro); }
    L.learned.hidden = false; L.callwrap.hidden = false;
    try { history.replaceState(null, "", "/try?d=" + BIZ_ID); } catch (x) {}
    L.learned.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // Reopen a demo from its link (/try?d=...)
  var qd = (location.search.match(/[?&]d=([a-f0-9]{16})/) || [])[1];
  if (qd) fetch(ENDPOINT + "?id=" + qd).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.profile) { L.url.value = j.url || ""; showProfile({ id: j.id, profile: j.profile, greeting: j.greeting }); } }).catch(function () {});

  // Right after an update some servers answer 503 for a moment, before doing any work. Ask again quietly.
  function post(body, tries) {
    tries = tries || 0;
    return fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(function (res) {
      if (res.status !== 503 || tries >= 4) return res;
      return new Promise(function (ok) { setTimeout(ok, 400 * (tries + 1)); }).then(function () { return post(body, tries + 1); });
    });
  }

  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }
  if (synth && synth.onvoiceschanged !== undefined) synth.onvoiceschanged = function () {};
})();
