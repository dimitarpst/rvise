import { redirect } from "next/navigation";
import { currentUser } from "@/auth";

// Where a signed-in person lands: their own dashboard, by role.
export default async function Home({ searchParams }: PageProps<"/home">) {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const lecturer = (await searchParams).as === "lecturer";
  redirect(user.role === "lecturer" ? "/teach" : user.role === "student" ? "/dashboard" : lecturer ? "/start?as=lecturer" : "/start");
}
