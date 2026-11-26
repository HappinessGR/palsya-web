import { redirectSignedInToDashboard } from "../../../src/lib/authz";
import { pageMetadata } from "../../../i18n/metadata";
import { LoginWelcomeCompact, LoginWelcomePanel } from "../../components/LoginWelcomePanel";
import { SignUpPageClient } from "./SignUpPageClient";

export async function generateMetadata() {
  return pageMetadata("auth.signUp.meta");
}

export default async function SignUpPage() {
  // Already signed in: go straight to this account's dashboard.
  await redirectSignedInToDashboard();
  // Same welcome panel as /login, rendered on the server and handed to the form.
  return <SignUpPageClient side={<LoginWelcomePanel />} compact={<LoginWelcomeCompact />} />;
}
