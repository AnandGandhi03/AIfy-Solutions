// Natural voice for the browser demos: POST /api/tts { text } -> audio.
// Providers, first that works wins: ElevenLabs (ELEVENLABS_API_KEY), OpenAI (OPENAI_API_KEY), Gemini (GEMINI_API_KEY).
// Netlify AI Gateway does not serve voice models, so one of these keys must be set on the site.
import { guard, json, corsHeaders, dailyLimit } from "../../lib/http.mjs";

export const config = { path: "/api/tts" };

const VOICE_STYLE = "Warm, friendly and upbeat front-desk receptionist at a small Canadian business. Natural pace, light smile in the voice, clear and relaxed. Never robotic.";

const OPENAI_MODELS = () => (process.env.TTS_OPENAI_MODEL || "gpt-4o-mini-tts,tts-1-hd").split(",");
const GEMINI_MODELS = () => (process.env.TTS_GEMINI_MODEL || "gemini-2.5-flash-preview-tts").split(",");
async function elevenTts(text) {
  const key = process.env.ELEVENLABS_API_KEY; if (!key) return null;
  const voice = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: "POST", headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5", voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true } }),
  });
  if (!r.ok) { console.warn("elevenlabs tts", r.status, (await r.text().catch(() => "")).slice(0, 300)); return null; }
  return { type: "audio/mpeg", body: new Uint8Array(await r.arrayBuffer()) };
}
const dead = {};
let good = { openai: null, gemini: null };
async function firstWorking(kind, list, fn) {
  if (good[kind]) { const r = await fn(good[kind]); if (r) return r; good[kind] = null; }
  for (const m of list) { const r = await fn(m.trim()); if (r) { good[kind] = m.trim(); console.log(`tts ${kind} model ${m}`); return r; } }
  return null;
}
async function openaiTts(text) {
  if (!process.env.OPENAI_API_KEY) return null;
  return firstWorking("openai", OPENAI_MODELS(), (m) => openaiTtsModel(text, m));
}
async function geminiTts(text) {
  if (!(process.env.GOOGLE_TTS_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)) return null;
  return firstWorking("gemini", GEMINI_MODELS(), (m) => geminiTtsModel(text, m));
}
async function openaiTtsModel(text, model) {
  const key = process.env.OPENAI_API_KEY;
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const r = await fetch(`${base}/audio/speech`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, voice: process.env.TTS_OPENAI_VOICE || "coral", input: text, ...(model.startsWith("tts-1") ? {} : { instructions: VOICE_STYLE }), response_format: "mp3" }),
  });
  if (!r.ok) { console.warn("openai tts", model, r.status, (await r.text().catch(() => "")).slice(0, 300)); return null; }
  return { type: "audio/mpeg", body: new Uint8Array(await r.arrayBuffer()) };
}

function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
async function geminiTtsModel(text, model) {
  // GOOGLE_TTS_API_KEY is the owner's own Google AI Studio key and always goes straight to Google
  // (the Netlify AI Gateway's injected Gemini key has no voice models).
  const own = process.env.GOOGLE_TTS_API_KEY;
  const key = own || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const base = (own ? "https://generativelanguage.googleapis.com" : (process.env.GOOGLE_GEMINI_BASE_URL || "https://generativelanguage.googleapis.com")).replace(/\/+$/, "");
  const r = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Say in a warm, friendly, natural receptionist voice: ${text}` }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.TTS_GEMINI_VOICE || "Aoede" } } } },
    }),
  });
  if (!r.ok) { console.warn("gemini tts", model, r.status, (await r.text().catch(() => "")).slice(0, 300)); return null; }
  const j = await r.json();
  const part = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) return null;
  const rate = Number((part.inlineData.mimeType || "").match(/rate=(\d+)/)?.[1] || 24000);
  return { type: "audio/wav", body: wav(Buffer.from(part.inlineData.data, "base64"), rate) };
}

export default async (req) => {
  const origin = req.headers.get("origin") || ""; const cors = corsHeaders(origin);
  const early = guard(req, { needsKey: false }); if (early) return early;
  if (req.method === "GET") return json({ v: 3, elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY), openai: Boolean(process.env.OPENAI_API_KEY), gemini: Boolean(process.env.GOOGLE_TTS_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY), googleOwnKey: Boolean(process.env.GOOGLE_TTS_API_KEY), good }, 200, cors);
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
  let body; try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400, cors); }
  const text = String(body?.text || "").replace(/\s+/g, " ").trim().slice(0, 500).replace(/AIfy/g, "A.I.-fy").replace(/\bIfy\b/g, "Eye-fee");
  if (!text) return json({ error: "no_text" }, 400, cors);
  const limited = await dailyLimit(req, "tts", Number(process.env.TTS_DAILY_LIMIT || 400), cors); if (limited) return limited;
  const order = (process.env.TTS_PROVIDER || "elevenlabs,openai,gemini").split(",");
  for (const p of order) {
    const name = p.trim(); if ((dead[name] || 0) > Date.now()) continue;
    const fn = { elevenlabs: elevenTts, openai: openaiTts, gemini: geminiTts }[name];
    const out = fn ? await fn(text).catch((e) => (console.warn(name, e), null)) : null;
    if (!out && fn) dead[name] = Date.now() + 10 * 60 * 1000; // don't retry a failing provider on every line
    if (out) return new Response(out.body, { headers: { ...cors, "content-type": out.type, "cache-control": "no-store", "x-tts": p.trim() } });
  }
  return json({ error: "tts_unavailable" }, 503, cors);
};
