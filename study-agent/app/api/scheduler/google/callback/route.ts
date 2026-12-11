import { getCurrentUser } from "../../../../../src/adapters/auth";
import { updateState } from "../../../../../src/adapters/db";
import { exchangeCode } from "../../../../../src/adapters/google";
import { CHANGE_REPLIES, importSummary, importTests } from "../../../../../src/feature/service";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = /scheduler_oauth=([\w-]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
  if (!code || !state || state !== cookie) return new Response("Google connection was cancelled or expired. Go back and try again.", { status: 400 });
  const user = await getCurrentUser();
  const token = await exchangeCode(code);
  await updateState(user.id, async (s) => {
    s.google = { token, sync: false };
    let found = "";
    try { found = importSummary(await importTests(s)); } catch (e) { found = e instanceof Error ? e.message : ""; }
    s.messages.push({ role: "assistant", text: `Google Calendar is connected. I now plan around your busy times. ${found}`, card: "week", replies: CHANGE_REPLIES, controls: "hours" });
  });
  return new Response(null, { status: 302, headers: { Location: "http://localhost:3000/" } });
}
