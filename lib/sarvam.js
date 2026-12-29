// All Sarvam calls go through here, so the API key never reaches the browser.
const BASE = process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai/v2';
export const MODEL = process.env.SARVAM_MODEL || 'gemma4'; // must accept images
export const hasKey = () => Boolean(process.env.SARVAM_API_KEY);

export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const HINTS = {
  401: 'Sarvam rejected the API key. Check SARVAM_API_KEY.',
  402: 'Your Sarvam account needs credits.',
  403: 'Sarvam refused access. Check the key and your plan.',
  404: `Sarvam does not know the model "${MODEL}". Set SARVAM_MODEL to another one.`,
  413: 'The photo is too large. Try a smaller one.',
  429: 'Too many requests. Wait a minute and try again.'
};

export async function complete(messages, maxTokens) {
  if (!hasKey()) throw new AppError(500, 'SARVAM_API_KEY is not set in the terminal that started the server.');
  let res;
  try {
    res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-subscription-key': process.env.SARVAM_API_KEY },
      body: JSON.stringify({ model: MODEL, messages, max_tokens: maxTokens, temperature: 0.4 }),
      signal: AbortSignal.timeout(90_000)
    });
  } catch {
    throw new AppError(502, 'Could not reach Sarvam. Check your internet connection and try again.');
  }
  if (!res.ok) {
    console.error('Sarvam error', res.status, (await res.text()).slice(0, 500));
    throw new AppError(502, HINTS[res.status] || `Sarvam returned error ${res.status}. Try again.`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new AppError(502, 'Sarvam returned an empty answer. Try again.');
  return text;
}

export function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return JSON.parse(text.slice(start, end + 1));
}

// Ask for JSON, and retry once if the reply cannot be parsed.
export async function askJson(messages, maxTokens = 3000) {
  let text = await complete(messages, maxTokens);
  try { return parseJson(text); } catch { /* retry below */ }
  text = await complete([...messages,
    { role: 'assistant', content: text },
    { role: 'user', content: 'That was not valid JSON. Reply again with only the JSON object.' }], maxTokens);
  try { return parseJson(text); } catch {
    throw new AppError(502, 'The AI answer could not be read. Try again.');
  }
}
