"use server";

import { emailAuthConfigured, googleAuthConfigured, signIn, signOut } from "@/auth";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";

type AuthActionState = string | null;

export async function signInWithEmail(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!emailAuthConfigured) return "Email sign-in is not configured for this environment.";

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return "Enter your email and password.";

  try {
    await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  } catch (error) {
    if (error instanceof AuthError) return "Email or password is incorrect.";
    throw error;
  }

  return null;
}

export async function createEmailAccount(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!emailAuthConfigured) return "Email account creation is not configured for this environment.";

  const email = String(formData.get("email") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmPassword") ?? "");
  if (!email || !password) return "Enter your email and password.";
  if (password !== confirmation) return "The passwords do not match.";

  let response: Response;
  try {
    response = await fetch(
      `${process.env.RELAYOPS_API_URL ?? "http://127.0.0.1:8000"}/api/v1/auth/register`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name: name || null, password }),
        cache: "no-store",
      },
    );
  } catch (error) {
    if (error instanceof TypeError) {
      return "The local account service is unavailable. Start the RelayOps API and try again.";
    }
    throw error;
  }

  if (response.status === 409) return "An account already exists for this email. Sign in instead.";
  if (response.status === 422) {
    return "Enter a valid email and use a password between 12 and 128 characters.";
  }
  if (!response.ok) return `Account creation failed (HTTP ${response.status}).`;

  try {
    await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  } catch (error) {
    if (error instanceof AuthError) {
      return "Account created, but automatic sign-in failed. Try signing in with your new account.";
    }
    throw error;
  }

  return null;
}

export async function signInWithGoogle() {
  if (!googleAuthConfigured) {
    redirect("/login?auth=google-not-configured");
  }

  await signIn("google", { redirectTo: "/dashboard" });
}

export async function signOutFromRelayOps() {
  await signOut({ redirectTo: "/login" });
}
