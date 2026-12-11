import { randomUUID } from "node:crypto";
import { authUrl, googleConfigured } from "../../../../../src/adapters/google";

export async function GET() {
  if (!googleConfigured()) return new Response("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local first.", { status: 400 });
  const state = randomUUID();
  return new Response(null, {
    status: 302,
    headers: { Location: authUrl(state), "Set-Cookie": `scheduler_oauth=${state}; HttpOnly; SameSite=Lax; Path=/api/scheduler/google; Max-Age=600` },
  });
}
