import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      provider: "credentials" | "google";
      emailIsVerified: boolean;
      role: "owner" | "member";
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    authProvider?: "credentials" | "google";
    emailIsVerified?: boolean;
    role?: "owner" | "member";
  }
}
