"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type ApiStatus = "checking" | "online" | "offline";
const apiUrl = process.env.NEXT_PUBLIC_RELAYOPS_API_URL ?? "http://127.0.0.1:8000";

export default function HomePage() {
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;

    async function checkApi() {
      try {
        const response = await fetch(`${apiUrl}/api/v1/health`, { signal: controller.signal });
        const health = (await response.json()) as { status: string };
        if (!response.ok) throw new Error(`Health check failed (${response.status}).`);
        if (!disposed) setApiStatus(health.status === "ok" ? "online" : "offline");
      } catch {
        if (!disposed) setApiStatus("offline");
      }
    }

    void checkApi();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, []);

  return (
    <main className="landing-shell">
      <header className="landing-header">
        <Link className="landing-brand" href="/" aria-label="RelayOps home">
          <span className="brand-mark"><span className="brand-monogram">N</span></span>
          <span className="brand-word">relay<span>ops</span></span>
        </Link>
        <nav aria-label="Home navigation">
          <Link href="#platform">Platform</Link>
          <Link href="/login">Sign in</Link>
          <Link className="landing-dashboard-link" href="/dashboard">Open dashboard <span>↗</span></Link>
        </nav>
      </header>

      <section className="landing-hero">
        <div className="landing-eyebrow"><i /> INFRASTRUCTURE INCIDENT SIMULATION</div>
        <h1>From cloud problems<br />to <span>verified actions.</span></h1>
        <p>Explore infrastructure failure scenarios, inspect modeled blast radius, and keep every experiment transparent and safe.</p>
        <div className="landing-actions">
          <Link className="primary-button" href="/dashboard">Open local dashboard <span>↗</span></Link>
          <Link className="landing-secondary" href="/scenarios">Explore the scenario</Link>
        </div>
        <div className="landing-runtime">
          <span className={`api-connection ${apiStatus}`}><i /> RELAYOPS API {apiStatus.toUpperCase()}</span>
          <span className="runtime-separator" />
          <span>Preview-only · no cloud access · no agent commands</span>
        </div>
      </section>

      <section className="landing-platform" id="platform">
        <div className="landing-section-title"><span className="feature-kicker">THE RELAYOPS WORKSPACE</span><h2>One experiment, clearly separated.</h2></div>
        <div className="landing-feature-grid">
          <Link className="panel landing-feature" href="/scenarios"><span className="feature-kicker">01 / SCENARIOS</span><strong>Model the failure</strong><p>Inspect a deterministic Public API service crash against its illustrative dependency graph.</p><span>Open scenario ↗</span></Link>
          <Link className="panel landing-feature" href="/experiments"><span className="feature-kicker">02 / EXPERIMENTS</span><strong>Keep each run</strong><p>Save reproducible preview records in the local workspace for later review.</p><span>Browse experiments ↗</span></Link>
          <Link className="panel landing-feature" href="/safety-reports"><span className="feature-kicker">03 / SAFETY</span><strong>Verify the boundary</strong><p>See which actions were not run and which integrations are still unconfigured.</p><span>Review safety reports ↗</span></Link>
        </div>
        <div className="landing-disclaimer"><strong>Early foundation, not a live operations product.</strong> The red Public API node is a simulated failure target. RelayOps API health is measured separately; no real infrastructure is contacted.</div>
      </section>

      <footer className="landing-footer"><span>RelayOps · Open-source local preview</span><Link href="/login">Account access is not configured</Link></footer>
    </main>
  );
}
