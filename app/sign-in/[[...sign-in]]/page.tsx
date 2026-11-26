import { redirectSignedInToDashboard } from "../../../src/lib/authz";
import { pageMetadata } from "../../../i18n/metadata";
import { LoginWelcomeCompact, LoginWelcomePanel } from "../../components/LoginWelcomePanel";
import { SignInPageClient } from "./SignInPageClient";

export async function generateMetadata() {
  return pageMetadata("auth.signIn.meta");
}

export default async function SignInPage() {
  // Already signed in: go straight to this account's dashboard.
  await redirectSignedInToDashboard();
  // Same welcome panel as /login, rendered on the server and handed to the form.
  return <SignInPageClient side={<LoginWelcomePanel />} compact={<LoginWelcomeCompact />} />;
}
