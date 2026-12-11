import { getCurrentUser } from "../../../../src/adapters/auth";
import { loadState } from "../../../../src/adapters/db";
import { view } from "../../../../src/feature/view";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return Response.json(await view(await loadState(user.id)));
}
