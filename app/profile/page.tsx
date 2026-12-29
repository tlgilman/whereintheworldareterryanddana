import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";
import ProfileForm from "./ProfileForm";

// The name is read on the server so the field is filled even when this page is opened directly,
// before the browser session has loaded.
export default async function ProfilePage() {
  const session = await getServerSession(authOptions);
  return <ProfileForm initialName={session?.user?.name || ""} email={session?.user?.email || ""} />;
}
