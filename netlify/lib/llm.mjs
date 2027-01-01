// Minimal Anthropic Messages API client: streaming, tool-use loop. No SDK needed.
// Netlify AI Gateway injects ANTHROPIC_BASE_URL (and a key) when no key of your own is set.
const apiUrl = () => (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "") + "/v1/messages";

// Claude Haiku 5.5 thinks by default, and thinking counts toward max_tokens. With the short limits used for
// spoken replies it could use them all up and say nothing. Agents either ask for brief thinking (think: "low"),
// which gets its own headroom, or run without it.
const THINKING_ROOM = 1500;
const thinkingOpts = (model, maxTokens, think) => !/claude-haiku-5/.test(model) ? { max_tokens: maxTokens }
  : think ? { max_tokens: maxTokens + THINKING_ROOM, output_config: { effort: think } }
  : { max_tokens: maxTokens, thinking: { type: "disabled" } };

export async function streamTurn({ system, messages, tools, toolChoice, model, maxTokens = 700, think, onText }) {
  const res = await fetch(apiUrl(), {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, ...thinkingOpts(model, maxTokens, think), system, tools, ...(toolChoice ? { tool_choice: toolChoice } : {}), messages, stream: true }),
  });
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => "");
    throw new Error(`anthropic ${res.status}: ${t.slice(0, 300)}`);
  }
  const blocks = [];
  let stopReason = null;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const raw = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = raw.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (ev.type === "content_block_start") {
        blocks[ev.index] = ev.content_block.type === "tool_use"
          ? { type: "tool_use", id: ev.content_block.id, name: ev.content_block.name, _json: "" }
          : ev.content_block.type === "thinking" ? { type: "thinking", thinking: ev.content_block.thinking || "", signature: ev.content_block.signature || "" }
          : ev.content_block.type === "redacted_thinking" ? { ...ev.content_block }
          : { type: "text", text: "" };
      } else if (ev.type === "content_block_delta") {
        const b = blocks[ev.index];
        if (!b) continue;
        if (ev.delta.type === "text_delta") { b.text += ev.delta.text; onText && onText(ev.delta.text); }
        else if (ev.delta.type === "input_json_delta") b._json += ev.delta.partial_json;
        else if (ev.delta.type === "thinking_delta") b.thinking += ev.delta.thinking; // never sent to the visitor
        else if (ev.delta.type === "signature_delta") b.signature += ev.delta.signature;
      } else if (ev.type === "content_block_stop") {
        const b = blocks[ev.index];
        if (b && b.type === "tool_use") { try { b.input = b._json ? JSON.parse(b._json) : {}; } catch { b.input = {}; } delete b._json; }
      } else if (ev.type === "message_delta" && ev.delta && ev.delta.stop_reason) {
        stopReason = ev.delta.stop_reason;
      } else if (ev.type === "error") {
        throw new Error(`anthropic stream error: ${JSON.stringify(ev.error)}`);
      }
    }
  }
  return { content: blocks.filter(Boolean).filter((b) => !(b.type === "text" && !b.text)), stopReason };
}

// Runs the model, executes tools, repeats. Returns the full conversation and all text written.
export async function runAgent({ system, messages, tools, runTool, model, maxTokens, think, maxRounds = 4, onText, onTool, onToolResult }) {
  const convo = messages.slice();
  let text = "";
  for (let round = 0; round <= maxRounds; round++) {
    const { content, stopReason } = await streamTurn({
      system, messages: convo, tools, model, maxTokens, think,
      onText: (d) => { text += d; onText && onText(d); },
    });
    if (content.length) convo.push({ role: "assistant", content });
    if (stopReason !== "tool_use") break;
    const results = [];
    for (const block of content) {
      if (block.type !== "tool_use") continue;
      onTool && onTool(block.name, block.input);
      let out;
      try { out = await runTool(block.name, block.input || {}); }
      catch (e) { out = { data: { error: String((e && e.message) || e) } }; }
      onToolResult && onToolResult(block.name, block.input, out);
      results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(out && out.data !== undefined ? out.data : out) });
    }
    convo.push({ role: "user", content: results });
    if (text && !/\s$/.test(text)) { text += " "; onText && onText(" "); }
  }
  return { convo, text };
}

// ---------- browser voice calls ----------
// The server keeps nothing between turns, so the browser holds the conversation. Each turn it gets back what the
// agent did, tool calls and results included, and returns it with the next turn. Without the real record the agent
// doubts its own bookings, repeats them, or corrects itself out loud.
const isId = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(x);

// Strings are what was said; arrays are tool calls or their results. Returns null if the record doesn't add up.
export function readCall(msgs, toolNames, { maxTurns = 120, maxChars = 600 } = {}) {
  if (!Array.isArray(msgs) || !msgs.length) return null;
  const names = new Set(toolNames), out = [];
  let open = null; // tool calls waiting for their results
  const cut = (x, n) => String(x).slice(0, n);
  for (const m of msgs) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
    if (typeof m.content === "string") {
      if (open) return null;
      const c = cut(m.content.trim(), m.role === "user" ? maxChars : 4000);
      if (c) out.push({ role: m.role, content: c });
    } else if (Array.isArray(m.content) && m.role === "assistant") {
      if (open) return null;
      const blocks = [], ids = new Set();
      for (const b of m.content.slice(0, 12)) {
        if (b && b.type === "text" && typeof b.text === "string") { if (b.text.trim()) blocks.push({ type: "text", text: cut(b.text, 4000) }); }
        else if (b && b.type === "tool_use" && isId(b.id) && names.has(b.name) && b.input && typeof b.input === "object" && JSON.stringify(b.input).length < 3000) { blocks.push({ type: "tool_use", id: b.id, name: b.name, input: b.input }); ids.add(b.id); }
        else return null;
      }
      if (blocks.length) out.push({ role: "assistant", content: blocks });
      if (ids.size) open = ids;
    } else if (Array.isArray(m.content)) {
      if (!open || m.content.length !== open.size) return null;
      const blocks = [];
      for (const b of m.content) {
        if (!b || b.type !== "tool_result" || !open.delete(b.tool_use_id) || typeof b.content !== "string") return null;
        blocks.push({ type: "tool_result", tool_use_id: b.tool_use_id, content: cut(b.content, 3000) });
      }
      out.push({ role: "user", content: blocks });
      open = null;
    } else return null;
  }
  // Long calls: drop the oldest turns, starting again at something the caller said
  while (out.length > maxTurns || (out.length && !(out[0].role === "user" && typeof out[0].content === "string"))) out.shift();
  const last = out[out.length - 1];
  return !open && last && last.role === "user" && typeof last.content === "string" ? out : null;
}

// Just what was said, for when the full record can't be used
const spoken = (m) => {
  if (!m || typeof m.content === "string") return m;
  if (m.role !== "assistant" || !Array.isArray(m.content)) return null;
  const text = m.content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join(" ").trim();
  return text ? { role: "assistant", content: text } : null;
};

export function readWebCall(body, tools) {
  const raw = Array.isArray(body && body.messages) ? body.messages.slice(-200) : [];
  if (raw.length && raw[0] && raw[0].role === "assistant") raw.unshift({ role: "user", content: "(The call connects.)" });
  return readCall(raw, tools.map((t) => t.name)) || sanitizeMessages(raw.map(spoken).filter(Boolean), { maxTurns: 41, maxChars: 600 });
}

export async function runWebCall({ system, messages, tools, runTool, model, send }) {
  const { convo } = await runAgent({
    system, messages, tools, runTool, model, maxTokens: 400, think: "low", maxRounds: 6,
    onText: (delta) => send({ type: "text", delta }),
    onTool: (name) => send({ type: "tool", name }),
    onToolResult: (name, input, out) => { if (out && out.step) send({ type: "step", ...out.step }); },
  });
  const turn = convo.slice(messages.length)
    .map((m) => (Array.isArray(m.content) ? { role: m.role, content: m.content.filter((b) => b.type !== "thinking" && b.type !== "redacted_thinking") } : m))
    .filter((m) => m.content.length);
  send({ type: "turn", messages: turn });
}

// Accepts [{role, content: string}] from the browser; returns clean alternating turns ending on user.
export function sanitizeMessages(msgs, { maxTurns = 30, maxChars = 1200 } = {}) {
  if (!Array.isArray(msgs) || !msgs.length) return null;
  const out = [];
  for (const m of msgs.slice(-maxTurns)) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    const c = m.content.trim().slice(0, m.role === "user" ? maxChars : 4000);
    if (!c) continue;
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += "\n\n" + c;
    else out.push({ role: m.role, content: c });
  }
  while (out.length && out[0].role !== "user") out.shift();
  if (!out.length || out[out.length - 1].role !== "user") return null;
  return out;
}
