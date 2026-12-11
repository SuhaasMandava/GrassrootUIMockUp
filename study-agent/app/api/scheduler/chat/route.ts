import { getCurrentUser } from "../../../../src/adapters/auth";
import { updateState } from "../../../../src/adapters/db";
import { syncSoon } from "../../../../src/adapters/syncQueue";
import { chat } from "../../../../src/feature/agent";
import { view } from "../../../../src/feature/view";

export async function POST(req: Request) {
  // JSON only, so other websites can't post here with a plain form.
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "JSON only" }, { status: 415 });
  const { text } = await req.json();
  if (typeof text !== "string" || !text.trim()) return Response.json({ error: "empty message" }, { status: 400 });
  const user = await getCurrentUser();
  return Response.json(await updateState(user.id, async (state) => {
    await chat(state, user.name, text.trim().slice(0, 4000));
    if (state.google?.sync) syncSoon(user.id);
    return view(state);
  }));
}
