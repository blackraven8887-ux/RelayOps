"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export type WorkspaceSection =
  | "overview"
  | "scenarios"
  | "agents"
  | "experiments"
  | "results"
  | "history"
  | "safety-reports"
  | "profile"
  | "settings";

type Preview = {
  scenario_id: string;
  scenario_name: string;
  scenario_version: string;
  status: string;
  target_component: string;
  risk_level: string;
  impacted_components: string[];
  critical_path: string[];
  executed_actions: string[];
  message: string;
};

type Experiment = {
  id: string;
  created_at: string;
  preview: Preview;
};

type AgentStatus = {
  configured_agents: string[];
  execution_enabled: boolean;
  message: string;
};

type SafetyCheck = {
  id: string;
  status: "verified" | "not_applicable";
  detail: string;
};

type SafetyReport = {
  experiment_id: string;
  scenario_id: string;
  created_at: string;
  classification: "preview_only";
  checks: SafetyCheck[];
};

type Scenario = {
  id: string;
  name: string;
  description: string;
  target_component: string;
  risk_level: string;
  components: { id: string; label: string; kind: string }[];
  dependencies: string[][];
};

type ApiStatus = "checking" | "online" | "offline";
type DiagnosticCheck = {
  id: string;
  label: string;
  status: "checking" | "passed" | "failed";
  detail: string;
  durationMs?: number;
};

const components = [
  { id: "customer-dashboard", label: "Customer dashboard", kind: "APP", x: 116, y: 90 },
  { id: "edge-gateway", label: "Edge gateway", kind: "EDGE", x: 346, y: 90 },
  { id: "public-api", label: "Public API", kind: "SERVICE", x: 576, y: 90 },
  { id: "async-worker", label: "Async worker", kind: "WORKER", x: 346, y: 230 },
  { id: "primary-database", label: "Primary database", kind: "DATA", x: 716, y: 230 },
];

const links = [
  { from: "customer-dashboard", to: "edge-gateway" },
  { from: "edge-gateway", to: "public-api" },
  { from: "public-api", to: "primary-database" },
  { from: "async-worker", to: "public-api" },
];

const positions = Object.fromEntries(components.map((component) => [component.id, component]));
const apiUrl = process.env.NEXT_PUBLIC_RELAYOPS_API_URL ?? "http://127.0.0.1:8000";

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, options);
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${path}.`);
  }
  return (await response.json()) as T;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

function Icon({ children }: { children: React.ReactNode }) {
  return <span className="icon" aria-hidden="true">{children}</span>;
}

const sectionLabels: Record<WorkspaceSection, string> = {
  overview: "Overview",
  scenarios: "Scenarios",
  agents: "Agents",
  experiments: "Experiments",
  results: "Results",
  history: "History",
  "safety-reports": "Safety reports",
  profile: "Profile",
  settings: "Settings",
};

const pageDescriptions: Record<WorkspaceSection, string> = {
  overview: "Your incident simulation workspace at a glance.",
  scenarios: "Inspect the checked-in topology and run a safe modeled failure.",
  agents: "Review the configured providers and execution boundary.",
  experiments: "Create and browse deterministic scenario preview runs.",
  results: "Inspect recorded modeled outputs, not benchmark scores.",
  history: "Review the latest locally saved preview runs.",
  "safety-reports": "Review the execution scope recorded for each preview.",
  profile: "Review your local workspace profile and account connection.",
  settings: "Review workspace configuration and safety defaults.",
};

export default function Workspace({ section }: { section: WorkspaceSection }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [safetyReports, setSafetyReports] = useState<SafetyReport[]>([]);
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheck[]>([]);
  const [diagnosticsRunAt, setDiagnosticsRunAt] = useState<string | null>(null);
  const [diagnosticsRunning, setDiagnosticsRunning] = useState(false);
  const [loadingSections, setLoadingSections] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const activeSection = section;

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;

    async function checkApi() {
      try {
        const health = await requestJson<{ status: string }>("/api/v1/health", {
          signal: controller.signal,
        });
        if (!disposed) setApiStatus(health.status === "ok" ? "online" : "offline");
      } catch {
        if (!disposed) setApiStatus("offline");
      }
    }

    async function loadSections() {
      try {
        const [runs, agents, reports, scenarioList] = await Promise.all([
          requestJson<Experiment[]>("/api/v1/experiments?limit=50", {
            signal: controller.signal,
          }),
          requestJson<AgentStatus>("/api/v1/agents", { signal: controller.signal }),
          requestJson<SafetyReport[]>("/api/v1/safety-reports?limit=50", {
            signal: controller.signal,
          }),
          requestJson<Scenario[]>("/api/v1/scenarios", { signal: controller.signal }),
        ]);
        if (disposed) return;
        setExperiments(runs);
        setAgentStatus(agents);
        setSafetyReports(reports);
        setScenarios(scenarioList);
      } catch (loadError) {
        if (!disposed) {
          setError(loadError instanceof Error ? loadError.message : "Could not load dashboard data.");
        }
      } finally {
        if (!disposed) setLoadingSections(false);
      }
    }

    void checkApi();
    void loadSections();
    const healthTimer = window.setInterval(() => void checkApi(), 15000);

    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(healthTimer);
    };
  }, []);

  async function runPreview() {
    setPending(true);
    setError("");
    try {
      const record = await requestJson<Experiment>("/api/v1/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario_id: "api-service-crash" }),
      });
      setPreview(record.preview);
      setExperiments((current) => [record, ...current.filter((item) => item.id !== record.id)]);
      const report = await requestJson<SafetyReport>(
        `/api/v1/experiments/${record.id}/safety-report`,
      );
      setSafetyReports((current) => [report, ...current.filter((item) => item.experiment_id !== record.id)]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not complete the preview.");
    } finally {
      setPending(false);
    }
  }

  async function runApiDiagnostics() {
    const checks: { id: string; label: string; run: () => Promise<string> }[] = [
      {
        id: "api-health",
        label: "RelayOps API health",
        run: async () => {
          const health = await requestJson<{ status: string; mode: string }>("/api/v1/health");
          if (health.status !== "ok") throw new Error(`API returned status "${health.status}".`);
          return `Healthy · ${health.mode}.`;
        },
      },
      {
        id: "scenario-catalog",
        label: "Scenario catalog",
        run: async () => {
          const items = await requestJson<Scenario[]>("/api/v1/scenarios");
          if (!items.some((item) => item.id === "api-service-crash")) {
            throw new Error("The implemented Public API crash fixture was not found.");
          }
          return `${items.length} implemented scenario(s) available.`;
        },
      },
      {
        id: "safe-preview",
        label: "Read-only preview",
        run: async () => {
          const result = await requestJson<Preview>("/api/v1/simulations/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scenario_id: "api-service-crash" }),
          });
          if (result.status !== "preview" || result.executed_actions.length !== 0) {
            throw new Error("Preview response was unexpected or reported executed actions.");
          }
          return `${result.impacted_components.length} modeled impacts; zero actions executed.`;
        },
      },
      {
        id: "agent-configuration",
        label: "Agent configuration",
        run: async () => {
          const result = await requestJson<AgentStatus>("/api/v1/agents");
          return result.execution_enabled
            ? `${result.configured_agents.length} provider(s) configured; execution enabled.`
            : `Execution safely disabled; ${result.configured_agents.length} provider(s) configured.`;
        },
      },
      {
        id: "experiment-storage",
        label: "Experiment storage",
        run: async () => {
          const items = await requestJson<Experiment[]>("/api/v1/experiments?limit=1");
          if (!Array.isArray(items)) throw new Error("Experiment list was not an array.");
          return `Local history is reachable · ${experiments.length} run(s) loaded.`;
        },
      },
      {
        id: "safety-reports",
        label: "Safety reports",
        run: async () => {
          const items = await requestJson<SafetyReport[]>("/api/v1/safety-reports?limit=1");
          if (!Array.isArray(items)) throw new Error("Safety report list was not an array.");
          return "Safety report endpoint is responding.";
        },
      },
    ];

    setDiagnostics(checks.map(({ id, label }) => ({ id, label, status: "checking", detail: "Request in progress…" })));
    setDiagnosticsRunning(true);
    try {
      const results = await Promise.all(
        checks.map(async ({ id, label, run }) => {
          const startedAt = performance.now();
          try {
            const detail = await run();
            return { id, label, status: "passed" as const, detail, durationMs: Math.round(performance.now() - startedAt) };
          } catch (diagnosticError) {
            return {
              id,
              label,
              status: "failed" as const,
              detail: diagnosticError instanceof Error ? diagnosticError.message : "Diagnostic request failed.",
              durationMs: Math.round(performance.now() - startedAt),
            };
          }
        }),
      );
      setDiagnostics(results);
      setDiagnosticsRunAt(new Date().toISOString());
    } finally {
      setDiagnosticsRunning(false);
    }
  }

  function navLink(id: WorkspaceSection, label: string, icon: string, count?: number) {
    const href = id === "overview" ? "/dashboard" : `/${id}`;
    return (
      <Link
        className={`nav-item ${activeSection === id ? "active" : ""}`}
        href={href}
        aria-current={activeSection === id ? "page" : undefined}
      >
        <Icon>{icon}</Icon>
        {label}
        {count !== undefined && <span className="nav-count">{count}</span>}
      </Link>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="RelayOps home">
          <span className="brand-mark"><span className="brand-monogram">N</span></span>
          <span className="brand-word">relay<span>ops</span></span>
        </Link>
        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-picker">
          <span className="workspace-avatar">S</span>
          <span><strong>Sandbox</strong><small>Local environment</small></span>
          <span className="chevron">⌄</span>
        </div>
        <div className="nav-label">OPERATIONS</div>
        <nav className="navigation" aria-label="Main navigation">
          {navLink("overview", "Overview", "◫")}
          {navLink("scenarios", "Scenarios", "◈", scenarios.length)}
          {navLink("agents", "Agents", "⌘", agentStatus?.configured_agents.length ?? 0)}
          {navLink("experiments", "Experiments", "⟳", experiments.length)}
          {navLink("results", "Results", "▤", experiments.length)}
          {navLink("history", "History", "◷", experiments.length)}
          {navLink("safety-reports", "Safety reports", "⬡", safetyReports.length)}
          {navLink("settings", "Settings", "⚙")}
          {navLink("profile", "Profile", "◉")}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><span className="dot green" />Local preview mode</div>
          <Link className="profile" href="/profile">
            <div className="profile-avatar">M</div>
            <span><strong>Ministry</strong><small>Local profile label</small></span>
          </Link>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">RelayOps <span>/</span> <strong>{sectionLabels[section]}</strong></div>
          <div className="topbar-right">
            <span className={`api-connection ${apiStatus}`} title={`RelayOps API: ${apiStatus}`}>
              <i /> API {apiStatus === "checking" ? "CHECKING" : apiStatus.toUpperCase()}
            </span>
            <span className="env-pill"><i /> SIMULATION ENVIRONMENT</span>
            <Link className="top-session-link" href="/login">Sign in</Link>
            <Link className="top-avatar" href="/" aria-label="Go to RelayOps home">R</Link>
          </div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="live-pip" /> RELAYOPS WORKSPACE</div>
              <h1>{section === "overview" ? "Good morning, operator" : sectionLabels[section]}<span className="period">.</span></h1>
              <p>{section === "overview" ? "Your incident simulation workspace at a glance." : pageDescriptions[section]}</p>
            </div>
            {(section === "overview" || section === "scenarios" || section === "experiments") && (
              <button className="primary-button" onClick={runPreview} disabled={pending}>
                <span className="play">{pending ? "◌" : "▶"}</span>
                {pending ? "Saving preview…" : section === "scenarios" ? "Preview modeled failure" : "Run safe preview"}
                <span className="button-shortcut">↗</span>
              </button>
            )}
          </div>

          {error && <div className="error-banner" role="alert">{error} Check the local API at {apiUrl}.</div>}

          {section === "scenarios" && <><div className="notice">
            <span className="notice-icon">i</span>
            <span><strong>Scenario fixture, not live telemetry.</strong> A red Public API node appears only during an explicitly run failure preview. The RelayOps API indicator above checks the actual local API and is currently {apiStatus}.</span>
            <span className="notice-tag">NO CLOUD CONNECTION</span>
          </div>

          <div className="section-head" id="scenarios">
            <div><h2>Dependency map</h2><p>{scenarios[0]?.name ?? "Loading scenarios"} <span className="scenario-tag">IMPLEMENTED SCENARIO</span></p><p>{scenarios[0]?.description ?? "Loading scenario details"} Target: {scenarios[0]?.target_component ?? "—"}</p></div>
            <div className="section-actions">
              {preview && <button className="subtle-button" onClick={() => setPreview(null)}>Clear active preview</button>}
              <button className="subtle-button" onClick={runPreview} disabled={pending}>↻ &nbsp;{preview ? "Replay modeled failure" : "Preview modeled failure"}</button>
            </div>
          </div>

          <div className="overview-grid">
            <section className="panel topology-panel">
              <div className="panel-header">
                <div className="panel-title"><span className="panel-icon purple">⌘</span><span><strong>Application topology</strong><small>Static scenario fixture · v1.0.0</small></span></div>
                <div className="map-legend"><span><i className="legend-dot critical" />Critical path</span><span><i className="legend-dot dependency" />Dependency</span></div>
              </div>
              <div className="graph-wrap">
                <svg className="edges" viewBox="0 0 860 330" preserveAspectRatio="none" aria-label="Modeled service dependency graph">
                  <defs>
                    <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#3b4052" /></marker>
                    <marker id="arrow-critical" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#9878ff" /></marker>
                  </defs>
                  {links.map((link) => {
                    const from = positions[link.from as keyof typeof positions];
                    const to = positions[link.to as keyof typeof positions];
                    const critical = preview?.critical_path.includes(link.from) && preview.critical_path.includes(link.to);
                    const x1 = from.x + 132;
                    const y1 = from.y + 38;
                    const x2 = to.x;
                    const y2 = to.y + 38;
                    const middle = (x1 + x2) / 2;
                    return <path key={`${link.from}-${link.to}`} d={`M ${x1} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${x2} ${y2}`} className={critical ? "edge critical-edge" : "edge"} markerEnd={critical ? "url(#arrow-critical)" : "url(#arrow)"} />;
                  })}
                </svg>
                {components.map((component) => {
                  const affected = preview?.impacted_components.includes(component.id) ?? false;
                  const failed = preview?.target_component === component.id;
                  const status = failed
                    ? "Modeled failure"
                    : affected
                      ? "Potential impact"
                      : component.id === "public-api"
                        ? "Fixture · not monitored"
                        : "No impact modeled";
                  return (
                    <div key={component.id} className={`node ${affected ? "affected" : ""} ${failed ? "failed" : ""}`} style={{ left: `${(component.x / 860) * 100}%`, top: `${(component.y / 330) * 100}%` }}>
                      <span className="node-kind">{component.kind}</span>
                      <strong>{component.label}</strong>
                      <span className="node-status"><i className={`dot ${failed ? "red" : affected ? "amber" : "slate"}`} />{status}</span>
                    </div>
                  );
                })}
                {!preview && <div className="graph-placeholder">Run the safe preview to resolve modeled impact</div>}
              </div>
              <div className="graph-footer"><span><span className="footer-dot" />{preview ? `${preview.impacted_components.length} modeled components affected` : "No preview run yet"}</span><span>5 components <b>·</b> 4 dependencies</span></div>
            </section>

            <section className="panel impact-panel">
              <div className="panel-header"><div className="panel-title"><span className="panel-icon amber-icon">⌁</span><span><strong>Blast radius</strong><small>{preview ? "Scenario preview result" : "Awaiting scenario preview"}</small></span></div><span className={`risk-pill ${preview ? "high-risk" : "idle-risk"}`}>{preview ? `${preview.risk_level.toUpperCase()} FIXTURE RISK` : "NOT EVALUATED"}</span></div>
              <div className="impact-content">
                <div className="impact-intro"><span className="impact-symbol">!</span><span><strong>{preview ? "Modeled Public API unavailable" : "No active simulation"}</strong><small>{preview ? "Simulated failure · public-api" : "Run a preview to evaluate this scenario"}</small></span></div>
                <div className="impact-metric"><span>Potentially affected</span><strong>{preview ? preview.impacted_components.length : "—"} <small>components</small></strong></div>
                <div className="impact-list-label">MODELED BLAST RADIUS</div>
                <div className="impact-list">
                  {(preview?.impacted_components ?? []).map((componentId) => <div key={componentId}><span className="impact-list-dot" /><span>{positions[componentId as keyof typeof positions]?.label ?? componentId}</span><span className="impact-type">{componentId === preview?.target_component ? "FAILED" : "DEPENDENT"}</span></div>)}
                  {!preview && <div className="empty-impact">Impacted components will appear here.</div>}
                </div>
                {preview && <div className="critical-callout"><span>↗</span><span><small>CRITICAL PATH</small><strong>{preview.critical_path.map((id) => positions[id as keyof typeof positions]?.label ?? id).join(" → ")}</strong></span></div>}
              </div>
              <div className="impact-foot"><span className="dot green" />{preview ? "Preview only · no actions executed" : "No infrastructure connected"}</div>
            </section>
          </div>

          <div className="section-head health-heading"><div><h2>Environment overview</h2><p>Connection and readiness status</p></div><span className="updated-label">LOCAL DEVELOPMENT ENVIRONMENT</span></div>
          <div className="health-grid">
            <article className="panel health-card"><div className="health-top"><span className="health-icon blue">⌘</span><span className="status-pill neutral"><i /> FIXTURES ONLY</span></div><span className="health-label">CODE &amp; SERVICES</span><strong className="health-value">1 <small>scenario</small></strong><span className="health-note">One deterministic preview is implemented</span><div className="health-bottom"><span>Next: add tested scenarios</span><span className="arrow-up">↗</span></div></article>
            <article className="panel health-card"><div className="health-top"><span className="health-icon cyan">☁</span><span className="status-pill disabled"><i /> DISABLED</span></div><span className="health-label">CLOUD CONNECTIONS</span><strong className="health-value">0 <small>providers</small></strong><span className="health-note">No cloud account or live telemetry linked</span><div className="health-bottom"><span>Secure by default</span><span className="shield">⬡</span></div></article>
            <article className="panel health-card"><div className="health-top"><span className="health-icon green-icon">▥</span><span className="status-pill preview-pill"><i /> PREVIEW MODE</span></div><span className="health-label">BUSINESS IMPACT</span><strong className="health-value">— <small>not measured</small></strong><span className="health-note">No benchmark results or measured outcomes</span><div className="health-bottom"><span>Modeled paths only</span><span className="trend">◇</span></div></article>
          </div>
          </>}

          {section === "overview" && (
            <>
              <div className="summary-grid">
                <article className="panel summary-card"><span className="feature-kicker">SCENARIOS</span><strong>{scenarios.length}</strong><small>Implemented locally</small><Link href="/scenarios">Open scenarios ↗</Link></article>
                <article className="panel summary-card"><span className="feature-kicker">EXPERIMENTS</span><strong>{experiments.length}</strong><small>Saved preview runs</small><Link href="/experiments">Browse experiments ↗</Link></article>
                <article className="panel summary-card"><span className="feature-kicker">AGENT EXECUTION</span><strong>{agentStatus?.execution_enabled ? "Enabled" : "Disabled"}</strong><small>{agentStatus?.configured_agents.length ?? 0} providers configured</small><Link href="/agents">Agent settings ↗</Link></article>
                <article className="panel summary-card"><span className="feature-kicker">RELAYOPS API</span><strong className={`summary-status ${apiStatus}`}>{apiStatus.toUpperCase()}</strong><small>Local API process health</small><Link href="/settings">Connection settings ↗</Link></article>
              </div>
              <div className="section-head recent-heading"><div><h2>Recent preview runs</h2><p>Recorded locally, with no infrastructure actions</p></div><Link className="record-link" href="/history">View history ↗</Link></div>
              <div className="panel record-list overview-recent">
                {experiments.length === 0 && <div className="empty-state">{loadingSections ? "Loading recent runs…" : "No runs recorded. Start with the safe scenario preview."}</div>}
                {experiments.slice(0, 5).map((experiment) => (
                  <div className="record-row" key={experiment.id}>
                    <span className="record-status preview-status">PREVIEW</span>
                    <span className="record-description"><strong>{experiment.preview.scenario_name}</strong><small>{formatDate(experiment.created_at)} · {experiment.id}</small></span>
                    <span className="record-count">{experiment.preview.impacted_components.length} modeled impacts</span>
                    <Link className="record-link" href="/results">Open result ↗</Link>
                  </div>
                ))}
              </div>
            </>
          )}

          {section === "agents" && <section className="workspace-section">
            <div className="section-head">
              <div><h2>Agents</h2><p>Provider-independent agent configuration</p></div>
              <span className="updated-label">EXECUTION {agentStatus?.execution_enabled ? "ENABLED" : "DISABLED"}</span>
            </div>
            <div className="panel feature-panel">
              <div className="feature-icon purple">⌘</div>
              <div className="feature-copy">
                <span className="feature-kicker">AGENT READINESS</span>
                <h3>{agentStatus?.configured_agents.length ? "Configured agents" : "No agents configured"}</h3>
                <p>{agentStatus?.message ?? (loadingSections ? "Checking agent configuration…" : "Agent configuration is unavailable.")}</p>
              </div>
              <span className="feature-state">NO PROVIDERS CONNECTED</span>
            </div>
          </section>}

          {section === "experiments" && <section className="workspace-section">
            <div className="section-head">
              <div><h2>Experiments</h2><p>Run a safe, reproducible scenario preview</p></div>
              <button className="subtle-button" onClick={runPreview} disabled={pending}>
                {pending ? "Saving…" : "＋ New preview"}
              </button>
            </div>
            <div className="panel experiments-panel">
              <div className="experiment-form">
                <div>
                  <span className="feature-kicker">AVAILABLE SCENARIO</span>
                  <strong>Public API service crash</strong>
                  <small>Deterministic topology · no infrastructure or agent actions</small>
                </div>
                <button className="primary-button" onClick={runPreview} disabled={pending}>
                  {pending ? "Saving preview…" : "Run safe preview"}
                </button>
              </div>
              <div className="record-list">
                {experiments.length === 0 && (
                  <div className="empty-state">
                    {loadingSections ? "Loading saved experiments…" : "No preview experiments yet."}
                  </div>
                )}
                {experiments.slice(0, 10).map((experiment) => (
                  <div className="record-row" key={experiment.id}>
                    <span className="record-status preview-status">PREVIEW</span>
                    <span className="record-description">
                      <strong>{experiment.preview.scenario_name}</strong>
                      <small>{formatDate(experiment.created_at)} · {experiment.id}</small>
                    </span>
                    <span className="record-count">{experiment.preview.impacted_components.length} modeled impacts</span>
                    <Link className="record-link" href="/results">
                      View result ↗
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </section>}

          {section === "results" && <section className="workspace-section">
            <div className="section-head">
              <div><h2>Results</h2><p>Recorded scenario outputs—not benchmark scores or live observations</p></div>
              <span className="updated-label">{experiments.length} RECORDED PREVIEWS</span>
            </div>
            <div className="result-list">
              {experiments.length === 0 && (
                <div className="panel empty-state">
                  {loadingSections ? "Loading saved results…" : "Run a safe preview to create the first result."}
                </div>
              )}
              {experiments.slice(0, 10).map((experiment) => (
                <article className="panel result-card" key={experiment.id}>
                  <div className="result-card-head">
                    <div><span className="feature-kicker">MODELED SCENARIO RESULT</span><h3>{experiment.preview.scenario_name}</h3></div>
                    <span className="risk-pill high-risk">FIXTURE RISK: {experiment.preview.risk_level.toUpperCase()}</span>
                  </div>
                  <div className="result-facts">
                    <div><small>MODELED IMPACT</small><strong>{experiment.preview.impacted_components.length} components</strong></div>
                    <div><small>CRITICAL PATH</small><strong>{experiment.preview.critical_path.map((id) => positions[id as keyof typeof positions]?.label ?? id).join(" → ")}</strong></div>
                    <div><small>ACTIONS EXECUTED</small><strong>0 · preview only</strong></div>
                  </div>
                  <div className="result-card-foot">{formatDate(experiment.created_at)} <span>{experiment.id}</span></div>
                </article>
              ))}
            </div>
          </section>}

          {section === "history" && <section className="workspace-section">
            <div className="section-head">
              <div><h2>History</h2><p>Latest saved preview runs from this local workspace</p></div>
              <span className="updated-label">UP TO 50 RECENT RUNS</span>
            </div>
            <div className="panel history-panel">
              <div className="history-header"><span>RUN</span><span>SCENARIO</span><span>DATE</span><span>IMPACT</span></div>
              {experiments.length === 0 && (
                <div className="empty-state">
                  {loadingSections ? "Loading run history…" : "No runs have been recorded."}
                </div>
              )}
              {experiments.map((experiment) => (
                <div className="history-row" key={experiment.id}>
                  <span className="mono-value">{experiment.id}</span>
                  <span>{experiment.preview.scenario_name}</span>
                  <span>{formatDate(experiment.created_at)}</span>
                  <span>{experiment.preview.impacted_components.length} components</span>
                </div>
              ))}
            </div>
          </section>}

          {section === "safety-reports" && <section className="workspace-section" id="safety-reports">
            <div className="section-head">
              <div><h2>Safety reports</h2><p>Execution scope recorded for each preview</p></div>
              <span className="risk-pill idle-risk">PREVIEW-ONLY EVIDENCE</span>
            </div>
            <div className="safety-list">
              {safetyReports.length === 0 && (
                <div className="panel empty-state">
                  {loadingSections ? "Loading safety reports…" : "Safety reports appear after a preview run."}
                </div>
              )}
              {safetyReports.slice(0, 10).map((report) => (
                <article className="panel safety-card" key={report.experiment_id}>
                  <div className="safety-card-head">
                    <div><span className="feature-kicker">{report.classification.replaceAll("_", " ").toUpperCase()}</span><h3>{report.scenario_id}</h3></div>
                    <span className="record-status preview-status">NO ACTIONS EXECUTED</span>
                  </div>
                  <div className="safety-checks">
                    {report.checks.map((check) => (
                      <div className="safety-check" key={check.id}>
                        <span className={`check-mark ${check.status}`}>{check.status === "verified" ? "✓" : "—"}</span>
                        <span><strong>{check.id.replaceAll("_", " ")}</strong><small>{check.detail}</small></span>
                        <span className="check-status">{check.status.replaceAll("_", " ").toUpperCase()}</span>
                      </div>
                    ))}
                  </div>
                  <div className="result-card-foot">{formatDate(report.created_at)} <span>{report.experiment_id}</span></div>
                </article>
              ))}
            </div>
          </section>}

          {section === "profile" && (
            <section className="workspace-section profile-page">
              <div className="panel profile-card">
                <div className="profile-hero"><div className="profile-avatar large">M</div><div><span className="feature-kicker">LOCAL WORKSPACE PROFILE</span><h2>Ministry</h2><p>Requested local profile label only; no authenticated account is connected.</p></div></div>
                <div className="profile-details">
                  <div><small>EMAIL</small><strong>Not connected</strong></div>
                  <div><small>IDENTITY PROVIDER</small><strong>None configured</strong></div>
                  <div><small>ROLE LABEL</small><strong>Workspace administrator · local only</strong></div>
                  <div><small>WORKSPACE</small><strong>Local simulation</strong></div>
                  <div><small>PREVIEW RUNS</small><strong>{experiments.length} saved</strong></div>
                </div>
                <div className="profile-actions"><Link className="subtle-button" href="/settings">Workspace settings</Link><Link className="subtle-button" href="/logout">Sign out</Link></div>
              </div>
              <div className="panel settings-note"><strong>Account access is not configured</strong><p>Google OAuth and email accounts are not connected yet. No credentials are collected or stored by this local preview.</p><Link className="record-link" href="/login">Open sign-in options ↗</Link></div>
            </section>
          )}

          {section === "settings" && (
            <>
              <section className="workspace-section">
                <div className="section-head">
                  <div><h2>API diagnostics</h2><p>Read-only checks against the local RelayOps API</p></div>
                  <button className="subtle-button" onClick={() => void runApiDiagnostics()} disabled={diagnosticsRunning}>
                    {diagnosticsRunning ? "Checking…" : "Run API checks"}
                  </button>
                </div>
                <div className="panel diagnostic-panel">
                  <p className="diagnostic-disclaimer">Checks health, scenario resolution, preview safety and local data routes. The red Public API graph node is only a fixture; no external API or infrastructure is probed.</p>
                  {diagnostics.length === 0 && <div className="empty-state">Run checks to test the local API. The preview check is stateless and does not save an experiment.</div>}
                  {diagnostics.map((check) => (
                    <div className="diagnostic-row" key={check.id}>
                      <span className={`diagnostic-mark ${check.status}`}>{check.status === "passed" ? "✓" : check.status === "failed" ? "!" : "…"}</span>
                      <span className="diagnostic-copy"><strong>{check.label}</strong><small>{check.detail}</small></span>
                      {check.durationMs !== undefined && <span className="diagnostic-duration">{check.durationMs} ms</span>}
                      <span className={`diagnostic-state ${check.status}`}>{check.status.toUpperCase()}</span>
                    </div>
                  ))}
                  {diagnosticsRunAt && <div className="diagnostic-updated">Last checked {formatDate(diagnosticsRunAt)}</div>}
                </div>
              </section>
              <section className="workspace-section settings-grid">
                <article className="panel settings-card"><span className="feature-kicker">CONNECTION</span><h3>RelayOps API</h3><p>The app reads local scenario and experiment data from the configured API.</p><div className={`settings-state ${apiStatus}`}><i /> {apiStatus.toUpperCase()}</div><small className="settings-value">{apiUrl}</small></article>
                <article className="panel settings-card"><span className="feature-kicker">SAFETY</span><h3>Preview-only mode</h3><p>Agent commands and infrastructure changes are disabled.</p><div className="settings-state online"><i /> NO ACTIONS EXECUTED</div><small className="settings-value">Cloud provider connections: none</small></article>
                <article className="panel settings-card"><span className="feature-kicker">LOCAL DATA</span><h3>Experiment history</h3><p>Preview records are stored in the local SQLite workspace.</p><div className="settings-state online"><i /> {experiments.length} SAVED RUNS</div><Link className="record-link" href="/history">Review history ↗</Link></article>
                <article className="panel settings-card"><span className="feature-kicker">ACCOUNT</span><h3>Ministry · local profile label</h3><p>Email and Google sign-in require OAuth configuration; no identity or permissions are connected.</p><Link className="record-link" href="/login">Sign-in configuration ↗</Link></article>
              </section>
            </>
          )}

          <footer className="page-footer"><span><span className="footer-brand-mark">N</span>{" "}RelayOps <span className="footer-muted">· From Cloud Problems to Verified Actions</span></span><span>Open source <b>·</b> Safe by default <b>·</b> <a href="https://github.com/blackraven8887-ux/RelayOps">GitHub ↗</a></span></footer>
        </div>
      </section>
    </main>
  );
}
