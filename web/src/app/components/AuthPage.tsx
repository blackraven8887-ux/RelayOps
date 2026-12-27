"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  createEmailAccount,
  signInWithEmail,
  signInWithGoogle,
  signOutFromRelayOps,
} from "@/actions/auth";

export default function AuthPage({
  mode,
  emailAuthConfigured,
  googleAuthConfigured,
  hasSession = false,
}: {
  mode: "login" | "register" | "logout";
  emailAuthConfigured: boolean;
  googleAuthConfigured: boolean;
  hasSession?: boolean;
}) {
  const [loginMessage, loginAction, loginPending] = useActionState(signInWithEmail, null);
  const [registrationMessage, registrationAction, registrationPending] = useActionState(
    createEmailAccount,
    null,
  );
  const loggingOut = mode === "logout";
  const registering = mode === "register";
  const message = registering ? registrationMessage : loginMessage;
  const pending = registering ? registrationPending : loginPending;

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link className="landing-brand auth-brand" href="/login" aria-label="RelayOps sign in">
          <span className="brand-mark"><span className="brand-monogram">N</span></span>
          <span className="brand-word">relay<span>ops</span></span>
        </Link>
        <span className="auth-step-label">
          {loggingOut ? "ACCOUNT" : registering ? "CREATE ACCOUNT" : "SECURE SIGN IN"}
        </span>
        <h1>
          {loggingOut
            ? hasSession ? "Sign out of RelayOps?" : "No active session"
            : registering ? "Create your account" : "Welcome to RelayOps"}
        </h1>
        <p>
          {loggingOut
            ? hasSession
              ? "End your RelayOps session on this browser. Your saved local experiments will remain on this machine."
              : "There is no active RelayOps session to end."
            : registering
              ? "Create a local RelayOps account with your email and a new password, or use Google below."
              : "Sign in with your RelayOps email and password, or continue securely with Google."}
        </p>
        {!loggingOut && (
          <>
            <form action={registering ? registrationAction : loginAction} className="auth-form">
              {registering && (
                <>
                  <label className="auth-label" htmlFor="name">Name</label>
                  <input
                    className="auth-input"
                    id="name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    maxLength={80}
                    placeholder="Your name"
                  />
                </>
              )}
              <label className="auth-label" htmlFor="email">Email address</label>
              <input
                className="auth-input"
                id="email"
                name="email"
                type="email"
                placeholder="name@example.com"
                autoComplete="email"
                required
              />
              <label className="auth-label" htmlFor="password">Password</label>
              <input
                className="auth-input"
                id="password"
                name="password"
                type="password"
                placeholder={registering ? "At least 12 characters" : "Password"}
                autoComplete={registering ? "new-password" : "current-password"}
                minLength={registering ? 12 : undefined}
                maxLength={128}
                required
              />
              {registering && (
                <>
                  <label className="auth-label" htmlFor="confirmPassword">Confirm password</label>
                  <input
                    className="auth-input"
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </>
              )}
              <button
                className="primary-button auth-submit"
                type="submit"
                disabled={!emailAuthConfigured || pending}
              >
                {pending ? "Please wait…" : registering ? "Create Account" : "Sign In"}
              </button>
            </form>
            {message && <div className="auth-feedback" role="alert">{message}</div>}
            {!emailAuthConfigured && (
              <div className="auth-unavailable auth-setup-note">
                <i /> Email accounts need <code>AUTH_SECRET</code> and
                <code> AUTH_TRUST_HOST=true</code> in <code>web/.env.local</code>, with the
                RelayOps API running.
              </div>
            )}
            <div className="auth-account-link">
              {registering ? (
                <>Already have an account? <Link href="/login">Sign In</Link></>
              ) : (
                <>New to RelayOps? <Link href="/create-account">Create Account</Link></>
              )}
            </div>
            <div className="auth-divider"><span>OR</span></div>
            <form action={signInWithGoogle}>
              <button className="google-button" type="submit" disabled={!googleAuthConfigured}>
                <span className="google-g">G</span> Continue with Google
              </button>
            </form>
            {!googleAuthConfigured && (
              <div className="auth-unavailable auth-setup-note">
                <i /> Google needs <code>AUTH_GOOGLE_ID</code> and
                <code> AUTH_GOOGLE_SECRET</code>. Register both local callback URLs in Google
                Cloud Console: <code>http://localhost:3000/api/auth/callback/google</code> and
                <code> http://127.0.0.1:3000/api/auth/callback/google</code>.
              </div>
            )}
            <div className="auth-step-note">
              <strong>Account safety</strong>
              <span>
                {registering
                  ? "Local email accounts are not email-verified. Use a unique RelayOps password, not your Gmail password."
                  : "Local account passwords are stored as one-way hashes. Google sign-in verifies your email through Google."}
              </span>
            </div>
          </>
        )}
        {loggingOut && hasSession && (
          <form action={signOutFromRelayOps}>
            <button className="primary-button auth-submit" type="submit">Sign out</button>
          </form>
        )}
        {loggingOut && !hasSession && (
          <Link className="auth-back-link" href="/login">Return to sign in ↗</Link>
        )}
        <small className="auth-footnote">
          {emailAuthConfigured
            ? "Successful sign-in and registration return you to the RelayOps dashboard."
            : "Sign-in requires a configured server secret and local account service."}
        </small>
      </section>
    </main>
  );
}
