import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

export const sessionAuthConfigured = Boolean(
  process.env.AUTH_SECRET?.trim() && process.env.AUTH_TRUST_HOST === "true",
);
export const emailAuthConfigured = sessionAuthConfigured;
export const googleAuthConfigured = Boolean(
  emailAuthConfigured &&
    process.env.AUTH_GOOGLE_ID?.trim() &&
    process.env.AUTH_GOOGLE_SECRET?.trim(),
);

export function getWorkspaceRole(
  email: string,
  provider: string,
  emailVerified: boolean,
): "owner" | "member" {
  const ownerEmail = process.env.RELAYOPS_OWNER_EMAIL?.trim().toLowerCase();
  return ownerEmail &&
    provider === "google" &&
    emailVerified &&
    email.trim().toLowerCase() === ownerEmail
    ? "owner"
    : "member";
}

const credentialsProvider = Credentials({
  credentials: {
    email: { label: "Email address", type: "email" },
    password: { label: "Password", type: "password" },
  },
  async authorize(credentials) {
    if (!emailAuthConfigured) return null;
    const email = credentials?.email;
    const password = credentials?.password;
    if (typeof email !== "string" || typeof password !== "string") return null;

    const response = await fetch(
      `${process.env.RELAYOPS_API_URL ?? "http://127.0.0.1:8000"}/api/v1/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
      },
    );
    if (!response.ok) return null;

    const account: unknown = await response.json();
    if (
      typeof account !== "object" ||
      account === null ||
      !("id" in account) ||
      typeof account.id !== "string" ||
      !("email" in account) ||
      typeof account.email !== "string" ||
      !("name" in account) ||
      typeof account.name !== "string"
    ) {
      throw new Error("The local account service returned an invalid response.");
    }

    return { id: account.id, email: account.email, name: account.name };
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    ...(emailAuthConfigured ? [credentialsProvider] : []),
    ...(googleAuthConfigured
      ? [Google({ authorization: { params: { prompt: "select_account" } } })]
      : []),
  ],
  secret: process.env.AUTH_SECRET,
  trustHost: process.env.AUTH_TRUST_HOST === "true",
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "credentials") return true;
      return account?.provider === "google" &&
        profile?.email_verified === true &&
        typeof profile.email === "string";
    },
    async jwt({ token, account, profile }) {
      if (account) {
        token.authProvider = account.provider === "google" ? "google" : "credentials";
        token.emailIsVerified = account.provider === "google" && profile?.email_verified === true;
      }
      token.role = typeof token.email === "string"
        ? getWorkspaceRole(
            token.email,
            token.authProvider === "google" ? "google" : "credentials",
            token.emailIsVerified === true,
          )
        : "member";
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.provider = token.authProvider === "google" ? "google" : "credentials";
        session.user.emailIsVerified = token.emailIsVerified === true;
        session.user.role = token.role === "owner" ? "owner" : "member";
      }
      return session;
    },
  },
});
