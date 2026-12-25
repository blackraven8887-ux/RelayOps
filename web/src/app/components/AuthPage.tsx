import Link from "next/link";

export default function AuthPage({ mode }: { mode: "login" | "logout" }) {
  const loggingOut = mode === "logout";

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link className="landing-brand auth-brand" href="/" aria-label="RelayOps home">
          <span className="brand-mark"><span className="brand-monogram">N</span></span>
          <span className="brand-word">relay<span>ops</span></span>
        </Link>
        <span className="feature-kicker">{loggingOut ? "ACCOUNT" : "SECURE ACCESS"}</span>
        <h1>{loggingOut ? "No active session" : "Sign-in is not configured"}</h1>
        <p>
          {loggingOut
            ? "This local preview has no authenticated account to sign out. Your saved local experiments remain on this machine."
            : "Google and email authentication need OAuth credentials and a server-side session store. Neither is configured, so RelayOps will not pretend to sign you in."}
        </p>
        {!loggingOut && (
          <>
            <button className="google-button" type="button" disabled>
              <span className="google-g">G</span> Continue with Google
            </button>
            <div className="auth-unavailable"><i /> Google sign-in unavailable until OAuth is configured</div>
            <div className="auth-divider"><span>OR</span></div>
            <label className="auth-label" htmlFor="email">Email</label>
            <input className="auth-input" id="email" type="email" placeholder="you@example.com" disabled />
            <label className="auth-label" htmlFor="password">Password</label>
            <input className="auth-input" id="password" type="password" placeholder="Not enabled" disabled />
            <button className="primary-button auth-submit" type="button" disabled>Sign in</button>
          </>
        )}
        <Link className="auth-back-link" href="/dashboard">
          {loggingOut ? "Return to dashboard" : "Continue to local dashboard without signing in"} ↗
        </Link>
        <small className="auth-footnote">No credentials are requested, transmitted, or stored by this preview.</small>
      </section>
    </main>
  );
}
