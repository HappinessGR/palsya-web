import { redirect } from "next/navigation";
import { getActor } from "../../src/lib/authz";
import { ROLE_HOME } from "../../src/lib/permissions";

/**
 * "My dashboard": sends a signed-in user to their own area, decided by
 * users.role on the server — the header link never needs to know the role.
 *
 * The redirect is a path, not an absolute URL: behind the hosting proxy the
 * request's own URL is the container's internal address (localhost:8080), so
 * building the target from it sent browsers there.
 */
export async function GET() {
  const actor = await getActor();
  redirect(!actor ? "/login" : actor.blocked ? "/login?error=account_suspended" : ROLE_HOME[actor.role]);
}
