import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";
import { authorizeApi } from "../../../../../../src/lib/authz";
import { adminSendPasswordReset } from "../../../../../../src/lib/password-reset";
import { ADMIN_ERROR_STATUS, isUuid } from "../../../../../admin/shared";

/**
 * POST /api/admin/users/:id/password-reset: emails the user a one-time reset
 * link. The admin never sees or sets the password.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const authz = await authorizeApi("users:password_reset");
  if (!authz.ok) return authz.response;

  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const res = await adminSendPasswordReset(authz.actor, id, await getLocale());
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: ADMIN_ERROR_STATUS[res.error] ?? 400 });
  return NextResponse.json({ ok: true });
}
