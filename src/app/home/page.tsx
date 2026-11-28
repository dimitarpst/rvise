import { redirect } from "next/navigation";
import { currentUser } from "@/auth";

// Where a signed-in person lands: their own dashboard, by role.
export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/signin");
  redirect(user.role === "lecturer" ? "/teach" : user.role === "student" ? "/dashboard" : "/start");
}
