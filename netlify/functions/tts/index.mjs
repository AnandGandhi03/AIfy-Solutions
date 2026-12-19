// Natural voice for the browser demos: POST /api/tts { text } -> audio.
// Tries OpenAI TTS, then Gemini TTS, through Netlify AI Gateway (keys and base URLs are injected) or your own keys.
import { guard, json, corsHeaders, dailyLimit } from "../../lib/http.mjs";

export const config = { path: "/api/tts" };

const VOICE_STYLE = "Warm, friendly and upbeat front-desk receptionist at a small Canadian business. Natural pace, light smile in the voice, clear and relaxed. Never robotic.";

async function openaiTts(text) {
  const key = process.env.OPENAI_API_KEY; if (!key) return null;
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const r = await fetch(`${base}/audio/speech`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.TTS_OPENAI_MODEL || "gpt-4o-mini-tts", voice: process.env.TTS_OPENAI_VOICE || "coral", input: text, instructions: VOICE_STYLE, response_format: "mp3" }),
  });
  if (!r.ok) { console.warn("openai tts", r.status, (await r.text().catch(() => "")).slice(0, 300)); return null; }
  return { type: "audio/mpeg", body: new Uint8Array(await r.arrayBuffer()) };
}

function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
async function geminiTts(text) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY; if (!key) return null;
  const base = (process.env.GOOGLE_GEMINI_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
  const model = process.env.TTS_GEMINI_MODEL || "gemini-2.5-flash-preview-tts";
  const r = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Say in a warm, friendly, natural receptionist voice: ${text}` }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.TTS_GEMINI_VOICE || "Aoede" } } } },
    }),
  });
  if (!r.ok) { console.warn("gemini tts", r.status, (await r.text().catch(() => "")).slice(0, 300)); return null; }
  const j = await r.json();
  const part = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) return null;
  const rate = Number((part.inlineData.mimeType || "").match(/rate=(\d+)/)?.[1] || 24000);
  return { type: "audio/wav", body: wav(Buffer.from(part.inlineData.data, "base64"), rate) };
}

export default async (req) => {
  const origin = req.headers.get("origin") || ""; const cors = corsHeaders(origin);
  const early = guard(req, { needsKey: false }); if (early) return early;
  if (req.method === "GET") return json({ openai: Boolean(process.env.OPENAI_API_KEY), gemini: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) }, 200, cors);
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
  let body; try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400, cors); }
  const text = String(body?.text || "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!text) return json({ error: "no_text" }, 400, cors);
  const limited = await dailyLimit(req, "tts", Number(process.env.TTS_DAILY_LIMIT || 400), cors); if (limited) return limited;
  const order = (process.env.TTS_PROVIDER || "openai,gemini").split(",");
  for (const p of order) {
    const out = p.trim() === "gemini" ? await geminiTts(text).catch((e) => (console.warn("gemini", e), null)) : await openaiTts(text).catch((e) => (console.warn("openai", e), null));
    if (out) return new Response(out.body, { headers: { ...cors, "content-type": out.type, "cache-control": "no-store", "x-tts": p.trim() } });
  }
  return json({ error: "tts_unavailable" }, 503, cors);
};
