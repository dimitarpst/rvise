import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { guest, signIn as accountFor, userById, type Role, type User } from "@/core/accounts";

// Sign-in for the website. Google when its keys are set (AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET), and a guest
// account so the tool can be tried without signing up. Either way the person ends up as a row in "users".

export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  providers: [
    ...(googleEnabled ? [Google] : []),
    Credentials({
      id: "guest",
      credentials: { role: {}, adopt: {} },
      async authorize(input) {
        const role: Role = input.role === "lecturer" ? "lecturer" : "student";
        const user = await guest("web", role, typeof input.adopt === "string" && input.adopt ? input.adopt : undefined);
        return { id: user.id, name: user.name };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "google" && profile?.email && profile.email_verified !== false) {
        token.uid = (await accountFor("web", { email: profile.email, name: profile.name })).id;
      } else if (account && user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});

/** The signed-in user, or undefined. */
export async function currentUser(): Promise<User | undefined> {
  const id = (await auth())?.user?.id;
  return id ? userById(id) : undefined;
}
