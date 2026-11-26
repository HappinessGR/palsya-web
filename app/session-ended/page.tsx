import { pageMetadata } from "../../i18n/metadata";
import { SessionEndedClient } from "./SessionEndedClient";

export async function generateMetadata() {
  return pageMetadata("auth.sessionEnded.meta");
}

/**
 * The browser was closed since this person signed in (src/lib/browser-session.ts):
 * sign them out and send them to the login page.
 */
export default function SessionEndedPage() {
  return <SessionEndedClient />;
}
