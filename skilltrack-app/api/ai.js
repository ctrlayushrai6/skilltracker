// Runs on Vercel. The AI key stays here and is never sent to the phone.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  const { GEMINI_API_KEY, APP_PASSCODE, GEMINI_MODEL = "gemini-3.8-flash" } = process.env;
  if (!GEMINI_API_KEY || !APP_PASSCODE)
    return res.status(500).json({ error: "Add GEMINI_API_KEY and APP_PASSCODE in Vercel, then redeploy." });
  const { prompt, passcode } = req.body || {};
  if (passcode !== APP_PASSCODE) return res.status(401).json({ error: "Wrong passcode. Set it in Settings." });
  if (typeof prompt !== "string" || !prompt || prompt.length > 20000)
    return res.status(400).json({ error: "The request is empty or too long." });
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
    const data = await r.json();
    if (!r.ok) {
      console.error(data.error);
      return res.status(502).json({ error: r.status === 429 ? "Free AI limit reached. Try again later." : "AI error. Check the key and model in Vercel." });
    }
    const text = data.candidates[0].content.parts.map(p => p.text || "").join("");
    return res.status(200).json({ result: JSON.parse(text) });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: "The AI could not answer. Please try again." });
  }
}
