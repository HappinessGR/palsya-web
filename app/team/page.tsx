import { redirect } from "next/navigation";

/** The clinicians now live on /about ("Our clinicians"); profiles are at /team/<id>. */
export default function TeamPage() {
  redirect("/about#clinicians");
}
