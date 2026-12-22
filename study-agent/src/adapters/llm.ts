// Any OpenAI-compatible endpoint (Gemini in dev). Grassroot replaces this with its model call.
export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string } }
export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export async function llm(messages: LlmMessage[], tools: object[], retries = 1, busyTries = 3): Promise<LlmMessage> {
  const res = await fetch(`${process.env.LLM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({ model: process.env.LLM_MODEL || "auto", messages, tools, stream: false, max_tokens: 800, reasoning_effort: "low" }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    // Some providers reject a malformed tool call outright; a second try usually succeeds.
    if (res.status === 400 && retries > 0 && /tool call/i.test(body)) return llm(messages, tools, retries - 1);
    // The model is briefly overloaded (503) or hiccuping: wait a moment and try again.
    if ([500, 502, 503, 504].includes(res.status) && busyTries > 0) {
      await new Promise((r) => setTimeout(r, 1500 * (4 - busyTries)));
      return llm(messages, tools, retries, busyTries - 1);
    }
    throw new Error(`LLM ${res.status}: ${body}`);
  }
  const message = (await res.json()).choices?.[0]?.message;
  if (!message) throw new Error("LLM returned no message");
  return message;
}
