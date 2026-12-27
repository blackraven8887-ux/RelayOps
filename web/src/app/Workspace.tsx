"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

export type WorkspaceIdentity = {
  name: string | null;
  email: string;
  role: "owner" | "member";
  provider: "credentials" | "google";
  emailVerified: boolean;
};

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
  event_trace: {
    sequence: number;
    event_type: string;
    component_id: string | null;
    detail: string;
  }[];
  fingerprint: string;
  scorecard: {
    status: "not_scored";
    score: number | null;
    reason: string;
  };
};

type Experiment = {
  id: string;
  created_at: string;
  replay_of: string | null;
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

type TopologyNode = {
  id: string;
  label: string;
  kind: string;
  x: number;
  y: number;
};

type TopologyLink = { from: string; to: string };

type ApiStatus = "checking" | "online" | "offline";
type DiagnosticCheck = {
  id: string;
  label: string;
  status: "checking" | "passed" | "failed";
  detail: string;
  durationMs?: number;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type SpeechRecognitionResultListLike = ArrayLike<ArrayLike<{ transcript: string }>>;
type SpeechRecognitionResultEventLike = Event & { results: SpeechRecognitionResultListLike };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const graphSize = { width: 860, height: 330, nodeWidth: 132, nodeHeight: 75 };

const initialTopologyNodes: TopologyNode[] = [
  { id: "customer-dashboard", label: "Customer dashboard", kind: "APP", x: 116, y: 90 },
  { id: "edge-gateway", label: "API Gateway", kind: "EDGE", x: 346, y: 90 },
  { id: "public-api", label: "Public API", kind: "SERVICE", x: 576, y: 90 },
  { id: "async-worker", label: "Async worker", kind: "WORKER", x: 346, y: 230 },
  { id: "primary-database", label: "Primary database", kind: "DATA", x: 716, y: 230 },
];

const initialTopologyLinks: TopologyLink[] = [
  { from: "customer-dashboard", to: "edge-gateway" },
  { from: "edge-gateway", to: "public-api" },
  { from: "public-api", to: "primary-database" },
  { from: "async-worker", to: "public-api" },
];

const fixtureTopologyLabels: Record<string, string> = Object.fromEntries(
  initialTopologyNodes.map((node) => [node.id, node.label]),
);

const topologyNodeKinds = [
  { value: "APP", label: "Application" },
  { value: "EDGE", label: "Gateway" },
  { value: "SERVICE", label: "Service" },
  { value: "WORKER", label: "Worker" },
  { value: "DATA", label: "Database" },
  { value: "QUEUE", label: "Queue" },
  { value: "TRANSFORM", label: "Transform" },
];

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

function DiagnosticResults({
  checks,
  checkedAt,
  emptyMessage,
}: {
  checks: DiagnosticCheck[];
  checkedAt: string | null;
  emptyMessage: string;
}) {
  return (
    <>
      {checks.length === 0 && <div className="empty-state">{emptyMessage}</div>}
      {checks.map((check) => (
        <div className="diagnostic-row" key={check.id}>
          <span className={`diagnostic-mark ${check.status}`}>{check.status === "passed" ? "✓" : check.status === "failed" ? "!" : "…"}</span>
          <span className="diagnostic-copy"><strong>{check.label}</strong><small>{check.detail}</small></span>
          {check.durationMs !== undefined && <span className="diagnostic-duration">{check.durationMs} ms</span>}
          <span className={`diagnostic-state ${check.status}`}>{check.status.toUpperCase()}</span>
        </div>
      ))}
      {checkedAt && <div className="diagnostic-updated">Last checked {formatDate(checkedAt)}</div>}
    </>
  );
}

function ReplayEvidence({
  experiment,
  disabled,
  onReplay,
}: {
  experiment: Experiment;
  disabled: boolean;
  onReplay: (experimentId: string) => void;
}) {
  return (
    <details className="replay-evidence">
      <summary>Replay trace and evaluation</summary>
      {experiment.preview.event_trace.length > 0 ? (
        <ol className="event-trace">
          {experiment.preview.event_trace.map((event) => (
            <li key={`${event.sequence}-${event.event_type}`}>
              <span className="event-sequence">{String(event.sequence).padStart(2, "0")}</span>
              <span>
                <strong>{event.event_type.replaceAll("_", " ")}</strong>
                <small>{event.component_id ? `${event.component_id} · ` : ""}{event.detail}</small>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="replay-note">This older record has no stored event trace. Replay will verify its saved impact result.</p>
      )}
      <div className="replay-scorecard">
        <strong>Agent benchmark: Not scored</strong>
        <small>{experiment.preview.scorecard.reason}</small>
      </div>
      {experiment.preview.fingerprint && (
        <code className="replay-fingerprint">SHA-256 · {experiment.preview.fingerprint}</code>
      )}
      {experiment.replay_of && <small className="replay-parent">Replayed from {experiment.replay_of}</small>}
      <button className="subtle-button replay-button" type="button" disabled={disabled} onClick={() => onReplay(experiment.id)}>
        {disabled ? "Replaying…" : "Replay this run"}
      </button>
    </details>
  );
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
  scenarios: "See live local API health beside an illustrative dependency map.",
  agents: "Review the configured providers and execution boundary.",
  experiments: "Create and browse deterministic scenario preview runs.",
  results: "Inspect recorded modeled outputs, not benchmark scores.",
  history: "Review the latest locally saved preview runs.",
  "safety-reports": "Review the execution scope recorded for each preview.",
  profile: "Review your local workspace profile and account connection.",
  settings: "Review workspace configuration and safety defaults.",
};

export default function Workspace({
  section,
  identity,
}: {
  section: WorkspaceSection;
  identity: WorkspaceIdentity;
}) {
  const profileName = identity.name?.trim() || identity.email;
  const profileInitial = profileName.charAt(0).toUpperCase();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState("api-service-crash");
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [safetyReports, setSafetyReports] = useState<SafetyReport[]>([]);
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheck[]>([]);
  const [diagnosticsRunAt, setDiagnosticsRunAt] = useState<string | null>(null);
  const [diagnosticsRunning, setDiagnosticsRunning] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatRunning, setChatRunning] = useState(false);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [selectedFileNames, setSelectedFileNames] = useState<string[]>([]);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [topologyNodes, setTopologyNodes] = useState<TopologyNode[]>(initialTopologyNodes);
  const [topologyLinks, setTopologyLinks] = useState<TopologyLink[]>(initialTopologyLinks);
  const [topologyZoom, setTopologyZoom] = useState(1);
  const [selectedTopologyNodeId, setSelectedTopologyNodeId] = useState<string | null>(null);
  const [newTopologyNodeKind, setNewTopologyNodeKind] = useState("SERVICE");
  const [newTopologyNodeLabel, setNewTopologyNodeLabel] = useState("");
  const [topologyConnectMode, setTopologyConnectMode] = useState(false);
  const [topologyLinkSourceId, setTopologyLinkSourceId] = useState<string | null>(null);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const topologyCanvasRef = useRef<HTMLDivElement | null>(null);
  const topologyDragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const topologyNodeIdRef = useRef(1);
  const [loadingSections, setLoadingSections] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const activeSection = section;
  const autoDiagnosticsRunRef = useRef(false);
  const selectedTopologyNode = topologyNodes.find((node) => node.id === selectedTopologyNodeId) ?? null;
  const selectedScenario = scenarios.find((scenario) => scenario.id === selectedScenarioId) ?? null;
  const selectedTargetLabel = selectedScenario?.components.find(
    (component) => component.id === selectedScenario.target_component,
  )?.label ?? selectedScenario?.target_component ?? "scenario target";

  useEffect(() => {
    const speechWindow = window as SpeechRecognitionWindow;
    setVoiceAvailable(Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition));
    return () => speechRecognitionRef.current?.stop();
  }, []);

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
        setSelectedScenarioId((current) => (
          scenarioList.some((scenario) => scenario.id === current)
            ? current
            : scenarioList[0]?.id ?? ""
        ));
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
        body: JSON.stringify({ scenario_id: selectedScenarioId }),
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

  async function replayExperiment(experimentId: string) {
    setPending(true);
    setError("");
    try {
      const record = await requestJson<Experiment>(
        `/api/v1/experiments/${experimentId}/replay`,
        { method: "POST" },
      );
      setPreview(record.preview);
      setSelectedScenarioId(record.preview.scenario_id);
      setExperiments((current) => [record, ...current.filter((item) => item.id !== record.id)]);
      const report = await requestJson<SafetyReport>(
        `/api/v1/experiments/${record.id}/safety-report`,
      );
      setSafetyReports((current) => [report, ...current.filter((item) => item.experiment_id !== record.id)]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not replay this experiment.");
    } finally {
      setPending(false);
    }
  }

  const runApiDiagnostics = useCallback(async (): Promise<DiagnosticCheck[]> => {
    const checks: { id: string; label: string; run: () => Promise<string> }[] = [
      {
        id: "api-health",
        label: "RelayOps API health",
        run: async () => {
          try {
            const health = await requestJson<{ status: string; mode: string }>("/api/v1/health");
            if (health.status !== "ok") throw new Error(`API returned status "${health.status}".`);
            setApiStatus("online");
            return `Healthy · ${health.mode}.`;
          } catch (healthError) {
            setApiStatus("offline");
            throw healthError;
          }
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
          const items = await requestJson<Experiment[]>("/api/v1/experiments?limit=50");
          if (!Array.isArray(items)) throw new Error("Experiment list was not an array.");
          return `Local experiment history is reachable · ${items.length} recent run(s) returned (maximum 50).`;
        },
      },
      {
        id: "safety-reports",
        label: "Safety reports",
        run: async () => {
          const items = await requestJson<SafetyReport[]>("/api/v1/safety-reports?limit=50");
          if (!Array.isArray(items)) throw new Error("Safety report list was not an array.");
          return `Safety report history is reachable · ${items.length} recent report(s) returned (maximum 50).`;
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
      return results;
    } finally {
      setDiagnosticsRunning(false);
    }
  }, []);

  useEffect(() => {
    if (section !== "overview") {
      autoDiagnosticsRunRef.current = false;
      return;
    }
    if (autoDiagnosticsRunRef.current) return;

    autoDiagnosticsRunRef.current = true;
    void runApiDiagnostics().then((results) => {
      setChatMessages((current) => [
        ...current,
        {
          id: `auto-${Date.now()}`,
          role: "assistant",
          content: createStatusReport(results),
        },
      ]);
    }).catch((diagnosticError) => {
      setChatMessages((current) => [
        ...current,
        {
          id: `auto-error-${Date.now()}`,
          role: "assistant",
          content: `Automatic status check could not complete: ${diagnosticError instanceof Error ? diagnosticError.message : "An unexpected diagnostic error occurred."}`,
        },
      ]);
    });
  }, [runApiDiagnostics, section]);

  function createStatusReport(results: DiagnosticCheck[]) {
    const failed = results.filter((check) => check.status === "failed");
    const outcome = failed.length === 0
      ? `ALL ${results.length} CHECKS PASSED`
      : `${failed.length} OF ${results.length} CHECKS NEED ATTENTION`;
    const details = results.map((check) =>
      `${check.status === "passed" ? "PASS" : "ISSUE"} · ${check.label}: ${check.detail}`,
    );

    return [
      `RelayOps status report · ${new Date().toLocaleString()}`,
      `Overall: ${outcome}`,
      "",
      ...details,
      "",
      "Scope: local RelayOps API and stored preview data only. The topology is illustrative; no cloud services are monitored, and the preview check executes zero actions.",
    ].join("\n");
  }

  async function sendStatusChatMessage(content: string) {
    const message = content.trim();
    if (!message || chatRunning || diagnosticsRunning) return;

    const messageId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setChatMessages((current) => [...current, { id: messageId, role: "user", content: message }]);
    setChatDraft("");
    setAttachmentMenuOpen(false);
    setVoiceError("");
    setChatRunning(true);

    try {
      const results = await runApiDiagnostics();
      setChatMessages((current) => [
        ...current,
        { id: `${messageId}-report`, role: "assistant", content: createStatusReport(results) },
      ]);
    } catch (chatError) {
      setChatMessages((current) => [
        ...current,
        {
          id: `${messageId}-error`,
          role: "assistant",
          content: `RelayOps could not complete the status report: ${chatError instanceof Error ? chatError.message : "An unexpected diagnostic error occurred."}`,
        },
      ]);
    } finally {
      setChatRunning(false);
    }
  }

  function toggleVoiceInput() {
    if (voiceListening) {
      speechRecognitionRef.current?.stop();
      return;
    }

    const speechWindow = window as SpeechRecognitionWindow;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError("Voice input is not supported by this browser. Type your request instead.");
      return;
    }

    const recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript.trim();
      if (transcript) setChatDraft((current) => current ? `${current} ${transcript}` : transcript);
    };
    recognition.onerror = () => {
      setVoiceError("Voice recognition stopped. Type your request or try the microphone again.");
    };
    recognition.onend = () => {
      setVoiceListening(false);
      speechRecognitionRef.current = null;
    };
    speechRecognitionRef.current = recognition;
    setVoiceError("");
    setVoiceListening(true);
    try {
      recognition.start();
    } catch {
      setVoiceListening(false);
      speechRecognitionRef.current = null;
      setVoiceError("Could not start voice recognition. Check microphone permission or type your request.");
    }
  }

  function readReportAloud(content: string) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setVoiceError("Voice playback is not supported by this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(content));
  }

  function addTopologyNode() {
    if (topologyNodes.length >= 20) return;
    const id = `local-node-${topologyNodeIdRef.current++}`;
    const nodeIndex = topologyNodes.length;
    const node: TopologyNode = {
      id,
      label: newTopologyNodeLabel.trim() || `New ${newTopologyNodeKind.toLowerCase()} node`,
      kind: newTopologyNodeKind,
      x: 45 + (nodeIndex * 137) % 620,
      y: 25 + (nodeIndex * 91) % 220,
    };
    setTopologyNodes((current) => [...current, node]);
    setSelectedTopologyNodeId(id);
    setNewTopologyNodeLabel("");
  }

  function removeSelectedTopologyNode() {
    if (!selectedTopologyNodeId) return;
    setTopologyNodes((current) => current.filter((node) => node.id !== selectedTopologyNodeId));
    setTopologyLinks((current) => current.filter((link) => link.from !== selectedTopologyNodeId && link.to !== selectedTopologyNodeId));
    setSelectedTopologyNodeId(null);
    if (topologyLinkSourceId === selectedTopologyNodeId) setTopologyLinkSourceId(null);
  }

  function resetTopology() {
    setTopologyNodes(initialTopologyNodes);
    setTopologyLinks(initialTopologyLinks);
    setTopologyZoom(1);
    setSelectedTopologyNodeId(null);
    setTopologyConnectMode(false);
    setTopologyLinkSourceId(null);
    topologyNodeIdRef.current = 1;
  }

  function handleTopologyNodeClick(nodeId: string) {
    setSelectedTopologyNodeId(nodeId);
    if (!topologyConnectMode) return;
    if (!topologyLinkSourceId) {
      setTopologyLinkSourceId(nodeId);
      return;
    }
    if (topologyLinkSourceId !== nodeId) {
      setTopologyLinks((current) =>
        current.some((link) => link.from === topologyLinkSourceId && link.to === nodeId)
          ? current
          : [...current, { from: topologyLinkSourceId, to: nodeId }],
      );
      setTopologyConnectMode(false);
      setTopologyLinkSourceId(null);
    }
  }

  function startTopologyNodeDrag(event: React.PointerEvent<HTMLButtonElement>, nodeId: string) {
    if (topologyConnectMode || event.button !== 0) return;
    const canvas = topologyCanvasRef.current;
    const node = topologyNodes.find((item) => item.id === nodeId);
    if (!canvas || !node) return;

    const bounds = canvas.getBoundingClientRect();
    const pointerX = ((event.clientX - bounds.left) / bounds.width) * graphSize.width;
    const pointerY = ((event.clientY - bounds.top) / bounds.height) * graphSize.height;
    topologyDragRef.current = { id: nodeId, offsetX: pointerX - node.x, offsetY: pointerY - node.y };
    setSelectedTopologyNodeId(nodeId);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveTopologyNode(event: React.PointerEvent<HTMLDivElement>) {
    const drag = topologyDragRef.current;
    const canvas = topologyCanvasRef.current;
    if (!drag || !canvas) return;

    const bounds = canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const scaleX = bounds.width / graphSize.width;
    const scaleY = bounds.height / graphSize.height;
    const x = ((event.clientX - bounds.left) / scaleX) - drag.offsetX;
    const y = ((event.clientY - bounds.top) / scaleY) - drag.offsetY;
    setTopologyNodes((current) => current.map((node) => node.id === drag.id
      ? {
          ...node,
          x: Math.max(0, Math.min(graphSize.width - graphSize.nodeWidth, x)),
          y: Math.max(0, Math.min(graphSize.height - graphSize.nodeHeight, y)),
        }
      : node));
  }

  function adjustTopologyZoom(amount: number) {
    setTopologyZoom((current) => Math.max(0.65, Math.min(1.5, Math.round((current + amount) * 100) / 100)));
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
          <Link className="nav-item" href="/dashboard#status-chat">
            <Icon>✉</Icon>Chat
          </Link>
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
            <div className="profile-avatar">{profileInitial}</div>
            <span>
              <strong>{profileName}</strong>
              <small>
                {identity.role === "owner"
                  ? "Owner · verified Google email"
                  : identity.provider === "google"
                    ? "Google account · verified"
                    : "Local email account"}
              </small>
            </span>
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
          </div>

          {error && <div className="error-banner" role="alert">{error} Check the local API at {apiUrl}.</div>}

          {section === "scenarios" && (
            <div className="workspace-section api-health-page">
              <section className="panel api-health-card">
                <div className={`api-health-indicator ${apiStatus}`}><i /></div>
                <div className="api-health-copy">
                  <span className="feature-kicker">LIVE LOCAL SERVICE CHECK</span>
                  <h2>RelayOps API</h2>
                  <p>{apiStatus === "online" ? "The local API health endpoint is responding." : apiStatus === "offline" ? "The local API health endpoint is not responding." : "Checking the local API health endpoint…"}</p>
                  <code>GET {apiUrl.replace(/\/+$/, "")}/api/v1/health</code>
                </div>
                <span className={`diagnostic-state ${apiStatus === "online" ? "passed" : apiStatus === "offline" ? "failed" : "checking"}`}>
                  {apiStatus === "online" ? "ONLINE" : apiStatus === "offline" ? "OFFLINE" : "CHECKING"}
                </span>
              </section>
              <section>
                <div className="section-head">
                  <div><h2>API diagnostics</h2><p>Read-only checks against the local RelayOps API</p></div>
                  <button className="subtle-button" onClick={() => void runApiDiagnostics()} disabled={diagnosticsRunning}>
                    {diagnosticsRunning ? "Checking…" : "Run API checks"}
                  </button>
                </div>
                <div className="panel diagnostic-panel">
                  <p className="diagnostic-disclaimer">Checks health, scenario resolution, preview safety and local data routes. No external API or infrastructure is probed.</p>
                  <DiagnosticResults checks={diagnostics} checkedAt={diagnosticsRunAt} emptyMessage="Run checks to verify the local API. The preview probe is stateless and executes no actions." />
                </div>
              </section>
              <div className="notice">
                <span className="notice-icon">i</span>
                <span><strong>Illustrative topology, not live telemetry.</strong> The local RelayOps API health above is real. The selected scenario’s target node below is fixture data and marks a modeled failure only after an explicit preview; no service is changed.</span>
                <span className="notice-tag">NO CLOUD CONNECTION</span>
              </div>
              <div className="section-head" id="scenarios">
                <div>
                  <h2>Dependency map</h2>
                  <p>{selectedScenario?.name ?? "Loading scenario"} <span className="scenario-tag">SIMULATION FIXTURE</span></p>
                  <p>{selectedScenario?.description ?? "Loading scenario details"} Target: {selectedTargetLabel}</p>
                </div>
                <div className="section-actions">
                  <label className="scenario-picker">
                    <span>Scenario</span>
                    <select
                      aria-label="Select incident scenario"
                      value={selectedScenarioId}
                      onChange={(event) => {
                        setSelectedScenarioId(event.currentTarget.value);
                        setPreview(null);
                      }}
                      disabled={scenarios.length === 0 || pending}
                    >
                      {scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.name}</option>)}
                    </select>
                  </label>
                  {preview && <button className="subtle-button" onClick={() => setPreview(null)}>Clear active preview</button>}
                  <button className="subtle-button" onClick={runPreview} disabled={pending}>
                    ↻ &nbsp;{pending ? "Saving preview…" : "Preview selected scenario"}
                  </button>
                </div>
              </div>
              <div className="overview-grid">
                <section className="panel topology-panel">
                  <div className="panel-header">
                    <div className="panel-title"><span className="panel-icon purple">⌘</span><span><strong>Application topology</strong><small>Illustrative dependency fixture · v1.0.0</small></span></div>
                    <div className="map-legend"><span><i className="legend-dot critical" />Critical path</span><span><i className="legend-dot dependency" />Dependency</span></div>
                  </div>
                  <div className="graph-toolbar">
                    <div className="graph-zoom-controls">
                      <button className="graph-tool-button" type="button" aria-label="Zoom out" onClick={() => adjustTopologyZoom(-0.1)} disabled={topologyZoom <= 0.65}>−</button>
                      <span>{Math.round(topologyZoom * 100)}%</span>
                      <button className="graph-tool-button" type="button" aria-label="Zoom in" onClick={() => adjustTopologyZoom(0.1)} disabled={topologyZoom >= 1.5}>＋</button>
                      <button className="graph-tool-button graph-reset-button" type="button" onClick={resetTopology}>Reset</button>
                    </div>
                    <select aria-label="New node type" value={newTopologyNodeKind} onChange={(event) => setNewTopologyNodeKind(event.currentTarget.value)}>
                      {topologyNodeKinds.map((kind) => <option value={kind.value} key={kind.value}>{kind.label}</option>)}
                    </select>
                    <input aria-label="New node name" value={newTopologyNodeLabel} onChange={(event) => setNewTopologyNodeLabel(event.currentTarget.value)} placeholder="Node name" />
                    <button className="graph-tool-button graph-add-button" type="button" onClick={addTopologyNode} disabled={topologyNodes.length >= 20}>＋ Add node</button>
                    <button className={`graph-tool-button ${topologyConnectMode ? "active" : ""}`} type="button" onClick={() => { setTopologyConnectMode((current) => !current); setTopologyLinkSourceId(null); }}>
                      {topologyConnectMode ? "Cancel link" : "Connect"}
                    </button>
                    <button className="graph-tool-button graph-delete-button" type="button" onClick={removeSelectedTopologyNode} disabled={!selectedTopologyNode}>Delete</button>
                  </div>
                  <div className="graph-editor-note" role="status">
                    {topologyConnectMode
                      ? topologyLinkSourceId ? "Select a destination node to connect." : "Select a source node, then a destination node."
                      : selectedTopologyNode ? `${selectedTopologyNode.label} selected · drag to reposition or edit its name below.`
                        : "Drag nodes to arrange the canvas; select a node to rename or delete it."}
                    <span>Local canvas edits only; modeled previews still use the fixed scenario fixture.</span>
                  </div>
                  {selectedTopologyNode && (
                    <div className="graph-node-editor">
                      <label htmlFor="selected-node-name">Selected node name</label>
                      <input id="selected-node-name" value={selectedTopologyNode.label} onChange={(event) => {
                        const label = event.currentTarget.value;
                        setTopologyNodes((current) => current.map((node) => node.id === selectedTopologyNode.id ? { ...node, label } : node));
                      }} />
                      <span>{selectedTopologyNode.kind}</span>
                    </div>
                  )}
                  <div className="graph-wrap" onWheel={(event) => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); adjustTopologyZoom(event.deltaY < 0 ? 0.1 : -0.1); } }}>
                    <div className="graph-canvas" ref={topologyCanvasRef} style={{ transform: `scale(${topologyZoom})` }} onPointerMove={moveTopologyNode} onPointerUp={() => { topologyDragRef.current = null; }} onPointerCancel={() => { topologyDragRef.current = null; }}>
                      <svg className="edges" viewBox={`0 0 ${graphSize.width} ${graphSize.height}`} preserveAspectRatio="none" aria-label="Illustrative service dependency graph">
                        <defs>
                          <marker id="topology-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#54a6d7" /></marker>
                          <marker id="topology-arrow-critical" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#fb7185" /></marker>
                        </defs>
                        {topologyLinks.map((link) => {
                          const from = topologyNodes.find((node) => node.id === link.from);
                          const to = topologyNodes.find((node) => node.id === link.to);
                          if (!from || !to) return null;
                          const critical = preview?.critical_path.includes(link.from) && preview.critical_path.includes(link.to);
                          const leftToRight = to.x >= from.x;
                          const x1 = leftToRight ? from.x + graphSize.nodeWidth : from.x;
                          const x2 = leftToRight ? to.x : to.x + graphSize.nodeWidth;
                          const y1 = from.y + graphSize.nodeHeight / 2;
                          const y2 = to.y + graphSize.nodeHeight / 2;
                          const middle = (x1 + x2) / 2;
                          return <path key={`${link.from}-${link.to}`} d={`M ${x1} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${x2} ${y2}`} className={critical ? "edge critical-edge" : "edge"} markerEnd={critical ? "url(#topology-arrow-critical)" : "url(#topology-arrow)"} />;
                        })}
                      </svg>
                      {topologyNodes.map((node) => {
                        const affected = preview?.impacted_components.includes(node.id) ?? false;
                        const failed = preview?.target_component === node.id;
                        const isFixtureNode = initialTopologyNodes.some((fixture) => fixture.id === node.id);
                        const status = failed
                          ? "Modeled failure"
                          : affected
                            ? "Potential impact"
                            : node.id === "public-api"
                              ? "Fixture · not monitored"
                              : isFixtureNode ? "No impact modeled" : "Local node · not evaluated";
                        return (
                          <button
                            key={node.id}
                            type="button"
                            className={`node node-${node.kind.toLowerCase()} ${affected ? "affected" : ""} ${failed ? "failed" : ""} ${selectedTopologyNodeId === node.id ? "node-selected" : ""} ${topologyLinkSourceId === node.id ? "link-source" : ""}`}
                            style={{ left: `${(node.x / graphSize.width) * 100}%`, top: `${(node.y / graphSize.height) * 100}%` }}
                            onClick={() => handleTopologyNodeClick(node.id)}
                            onPointerDown={(event) => startTopologyNodeDrag(event, node.id)}
                            aria-pressed={selectedTopologyNodeId === node.id}
                            title={topologyConnectMode ? "Select to create a dependency link" : "Select and drag to reposition"}
                          >
                            <span className="node-kind">{node.kind}</span>
                            <strong>{node.label || "Unnamed node"}</strong>
                            <span className="node-status"><i className={`dot ${failed ? "red" : affected ? "amber" : "blue"}`} />{status}</span>
                          </button>
                        );
                      })}
                      {!preview && <div className="graph-placeholder">Run a modeled preview to calculate illustrative impact</div>}
                    </div>
                  </div>
                  <div className="graph-footer"><span><span className="footer-dot" />{preview ? `${preview.impacted_components.length} modeled components affected` : "No active simulation"}</span><span>{topologyNodes.length} components <b>·</b> {topologyLinks.length} dependencies <b>·</b> local edits</span></div>
                </section>

                <section className="panel impact-panel">
                  <div className="panel-header"><div className="panel-title"><span className="panel-icon amber-icon">⌁</span><span><strong>Blast radius</strong><small>{preview ? "Modeled preview result" : "Awaiting a preview"}</small></span></div><span className={`risk-pill ${preview ? "high-risk" : "idle-risk"}`}>{preview ? `${preview.risk_level.toUpperCase()} FIXTURE RISK` : "NOT EVALUATED"}</span></div>
                  <div className="impact-content">
                    <div className="api-health-mini"><i className={apiStatus} /><span>RelayOps API <strong>{apiStatus.toUpperCase()}</strong></span></div>
                    <div className="impact-intro"><span className={`impact-symbol ${preview ? "" : "healthy-symbol"}`}>{preview ? "!" : "✓"}</span><span><strong>{preview ? `Modeled ${selectedTargetLabel} unavailable` : "No active simulation"}</strong><small>{preview ? "Simulated failure · no real service changed" : "The local API health check is separate"}</small></span></div>
                    <div className="impact-metric"><span>Potentially affected</span><strong>{preview ? preview.impacted_components.length : "—"} <small>components</small></strong></div>
                    <div className="impact-list-label">MODELED BLAST RADIUS</div>
                    <div className="impact-list">
                      {(preview?.impacted_components ?? []).map((componentId) => <div key={componentId}><span className={`impact-list-dot ${componentId === preview?.target_component ? "failed" : "dependent"}`} /><span>{fixtureTopologyLabels[componentId] ?? componentId}</span><span className={`impact-type ${componentId === preview?.target_component ? "failed" : ""}`}>{componentId === preview?.target_component ? "FAILED" : "DEPENDENT"}</span></div>)}
                      {!preview && <div className="empty-impact">No modeled impact until a preview is run.</div>}
                    </div>
                    {preview && <div className="critical-callout"><span>↗</span><span><small>CRITICAL PATH</small><strong>{preview.critical_path.map((id) => fixtureTopologyLabels[id] ?? id).join(" → ")}</strong></span></div>}
                  </div>
                  <div className="impact-foot"><span className="dot green" />{preview ? "Preview only · no actions executed" : "No infrastructure connected"}</div>
                </section>
              </div>
              {preview && (
                <section className="panel active-replay-panel">
                  <div className="section-head">
                    <div><h2>Reproducible event trace</h2><p>Ordered fixture-derived events · not wall-clock telemetry</p></div>
                    <span className="risk-pill idle-risk">AGENT SCORE · NOT SCORED</span>
                  </div>
                  <ol className="event-trace">
                    {preview.event_trace.map((event) => (
                      <li key={`${event.sequence}-${event.event_type}`}>
                        <span className="event-sequence">{String(event.sequence).padStart(2, "0")}</span>
                        <span><strong>{event.event_type.replaceAll("_", " ")}</strong><small>{event.component_id ? `${event.component_id} · ` : ""}{event.detail}</small></span>
                      </li>
                    ))}
                  </ol>
                  <div className="replay-scorecard">
                    <strong>Agent benchmark: Not scored</strong>
                    <small>{preview.scorecard.reason}</small>
                  </div>
                  <code className="replay-fingerprint">SHA-256 · {preview.fingerprint}</code>
                </section>
              )}
              <div className="section-head health-heading">
                <div><h2>System layers</h2><p>Current local capabilities; no cloud telemetry is connected</p></div>
                <span className="updated-label">LIVE API STATUS IS CHECKED ABOVE</span>
              </div>
              <div className="health-grid">
                <article className="panel health-card">
                  <div className="health-top"><span className="health-icon blue">⌘</span><span className="status-pill neutral"><i /> FIXTURE ONLY</span></div>
                  <span className="health-label">CODE &amp; SCENARIOS</span>
                  <strong className="health-value">{scenarios.length} <small>scenario</small></strong>
                  <span className="health-note">Deterministic local preview; agent commands are disabled</span>
                  <div className="health-bottom"><span>No host commands run</span><span className="shield">⬡</span></div>
                </article>
                <article className="panel health-card">
                  <div className="health-top"><span className="health-icon cyan">☁</span><span className="status-pill disabled"><i /> NOT CONNECTED</span></div>
                  <span className="health-label">CLOUD PROVIDERS</span>
                  <strong className="health-value">0 <small>configured</small></strong>
                  <span className="health-note">No AWS, Azure or other cloud account is linked</span>
                  <div className="health-bottom"><span>Live infrastructure is not monitored</span><span className="shield">⬡</span></div>
                </article>
                <article className="panel health-card">
                  <div className="health-top"><span className="health-icon blue">▥</span><span className="status-pill neutral"><i /> NOT MEASURED</span></div>
                  <span className="health-label">BUSINESS IMPACT</span>
                  <strong className="health-value">— <small>not measured</small></strong>
                  <span className="health-note">No benchmark scores or business telemetry are reported</span>
                  <div className="health-bottom"><span>Modeled paths only</span><span className="trend">◇</span></div>
                </article>
              </div>
              <div className="panel settings-note"><strong>Run a safe modeled preview</strong><p>The Preview modeled failure button calculates fixture impact and saves an experiment record. It never contacts or changes the real API.</p><Link className="record-link" href="/experiments">View experiment history ↗</Link></div>
            </div>
          )}

          {section === "overview" && (
            <>
              <div className="summary-grid">
                <article className="panel summary-card"><span className="feature-kicker">SCENARIOS</span><strong>{scenarios.length}</strong><small>Synthetic examples only</small><Link href="/scenarios">Open topology ↗</Link></article>
                <article className="panel summary-card"><span className="feature-kicker">EXPERIMENTS</span><strong>{experiments.length}</strong><small>Saved preview runs</small><Link href="/experiments">Browse experiments ↗</Link></article>
                <article className="panel summary-card"><span className="feature-kicker">AGENT EXECUTION</span><strong>{agentStatus?.execution_enabled ? "Enabled" : "Disabled"}</strong><small>{agentStatus?.configured_agents.length ?? 0} providers configured</small><Link href="/agents">Agent settings ↗</Link></article>
                <article className="panel summary-card"><span className="feature-kicker">RELAYOPS API</span><strong className={`summary-status ${apiStatus}`}>{apiStatus.toUpperCase()}</strong><small>Local API process health</small><Link href="/settings">Connection settings ↗</Link></article>
              </div>
              <section className="workspace-section status-chat-section" id="status-chat" aria-labelledby="status-chat-heading">
                <div className="section-head">
                  <div><h2 id="status-chat-heading">Status chat</h2><p>Send a message to run a fresh, read-only check across RelayOps.</p></div>
                  <button className="subtle-button" onClick={() => void sendStatusChatMessage("Run a complete RelayOps status check.")} disabled={chatRunning || diagnosticsRunning}>
                    {chatRunning || diagnosticsRunning ? "Checking…" : "Run all checks"}
                  </button>
                </div>
                <div className="panel status-chat-panel">
                  <div className="chat-thread" aria-live="polite">
                    <div className="chat-welcome">
                      <span className="chat-avatar">N</span>
                      <div><strong>RelayOps status assistant</strong><p>Type a request such as “check status.” Each message runs six live local checks and returns one complete text report.</p></div>
                    </div>
                    {chatMessages.map((message) => (
                      <article className={`chat-message ${message.role}`} key={message.id}>
                        <span className="chat-message-role">{message.role === "assistant" ? "RELAYOPS REPORT" : "YOU"}</span>
                        <pre>{message.content}</pre>
                        {message.role === "assistant" && <button className="chat-read-aloud" type="button" onClick={() => readReportAloud(message.content)}>Read aloud</button>}
                      </article>
                    ))}
                    {(chatRunning || diagnosticsRunning) && <div className="chat-progress" role="status"><span className="chat-spinner" /> Checking API health, scenarios, safety, experiments and history…</div>}
                  </div>
                  <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void sendStatusChatMessage(chatDraft); }}>
                    <input
                      ref={filePickerRef}
                      className="chat-file-input"
                      type="file"
                      multiple
                      aria-label="Choose files from this PC"
                      onChange={(event) => {
                        const names = Array.from(event.currentTarget.files ?? []).map((file) => file.name);
                        setSelectedFileNames((current) => Array.from(new Set([...current, ...names])));
                        setAttachmentMenuOpen(false);
                        event.currentTarget.value = "";
                      }}
                    />
                    <div className="chat-compose-row">
                      <div className="chat-plus-wrap">
                        <button className="chat-plus" type="button" aria-label="Add attachment" aria-expanded={attachmentMenuOpen} onClick={() => setAttachmentMenuOpen((open) => !open)}>＋</button>
                        {attachmentMenuOpen && (
                          <div className="chat-attachment-menu">
                            <button type="button" onClick={() => filePickerRef.current?.click()}>Browse this PC</button>
                            <small>Files stay on this device; the status checker does not upload or inspect them.</small>
                          </div>
                        )}
                      </div>
                      <textarea
                        value={chatDraft}
                        onChange={(event) => setChatDraft(event.currentTarget.value)}
                        placeholder="Message RelayOps…"
                        aria-label="Message RelayOps status chat"
                        rows={1}
                        disabled={chatRunning || diagnosticsRunning}
                      />
                      {voiceListening ? (
                        <div className="chat-listening" role="status">
                          <span className="chat-wave" aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <i key={index} />)}</span>
                          <span>Listening</span>
                          <button className="chat-stop" type="button" aria-label="Stop voice input" onClick={toggleVoiceInput}>■</button>
                        </div>
                      ) : (
                        <button className="chat-mic" type="button" aria-label="Start voice input" title={voiceAvailable ? "Speak a message" : "Voice input is not supported by this browser"} disabled={!voiceAvailable || chatRunning || diagnosticsRunning} onClick={toggleVoiceInput}>🎙</button>
                      )}
                      <button className="chat-send" type="submit" aria-label="Send message and run checks" title="Send message and run checks" disabled={!chatDraft.trim() || chatRunning || diagnosticsRunning}>↑</button>
                    </div>
                    {selectedFileNames.length > 0 && (
                      <div className="chat-attachments">
                        {selectedFileNames.map((name) => (
                          <span className="chat-file-chip" key={name}>{name}<button type="button" aria-label={`Remove ${name}`} onClick={() => setSelectedFileNames((current) => current.filter((item) => item !== name))}>×</button></span>
                        ))}
                      </div>
                    )}
                    <div className="chat-disclaimer">Read-only local checks · no AI provider or cloud telemetry. Browser speech recognition may use your browser’s speech service; audio is not sent to RelayOps.</div>
                    {voiceError && <div className="chat-voice-error" role="alert">{voiceError}</div>}
                  </form>
                </div>
              </section>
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
                  <strong>{selectedScenario?.name ?? "Loading scenario catalog…"}</strong>
                  <small>{selectedScenario?.description ?? "Deterministic fixture · no infrastructure or agent actions"}</small>
                </div>
                <label className="scenario-picker">
                  <span>Choose scenario</span>
                  <select
                    aria-label="Choose experiment scenario"
                    value={selectedScenarioId}
                    onChange={(event) => setSelectedScenarioId(event.currentTarget.value)}
                    disabled={scenarios.length === 0 || pending}
                  >
                    {scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.name}</option>)}
                  </select>
                </label>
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
                    <ReplayEvidence experiment={experiment} disabled={pending} onReplay={(id) => void replayExperiment(id)} />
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
                    <div><small>CRITICAL PATH</small><strong>{experiment.preview.critical_path.map((id) => fixtureTopologyLabels[id] ?? id).join(" → ")}</strong></div>
                    <div><small>ACTIONS EXECUTED</small><strong>0 · preview only</strong></div>
                  </div>
                  <div className="result-card-foot">{formatDate(experiment.created_at)} <span>{experiment.id}</span></div>
                  <ReplayEvidence experiment={experiment} disabled={pending} onReplay={(id) => void replayExperiment(id)} />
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
                <div className="profile-hero"><div className="profile-avatar large">{profileInitial}</div><div><span className="feature-kicker">WORKSPACE PROFILE</span><h2>{profileName}</h2><p>{identity.provider === "google" ? "Signed in with a Google account whose email address was verified by Google." : "Signed in with a local email account. Email ownership has not been verified."}</p></div></div>
                <div className="profile-details">
                  <div><small>{identity.emailVerified ? "VERIFIED EMAIL" : "EMAIL"}</small><strong>{identity.email}</strong></div>
                  <div><small>IDENTITY PROVIDER</small><strong>{identity.provider === "google" ? "Google OAuth" : "Local email/password"}</strong></div>
                  <div><small>ROLE LABEL</small><strong>{identity.role === "owner" ? "Owner · verified Google email allowlisted" : "Member · default role"}</strong></div>
                  <div><small>WORKSPACE</small><strong>Local simulation</strong></div>
                  <div><small>PREVIEW RUNS</small><strong>{experiments.length} saved</strong></div>
                </div>
                <div className="profile-actions"><Link className="subtle-button" href="/settings">Workspace settings</Link><Link className="subtle-button" href="/logout">Sign out</Link></div>
              </div>
              <div className="panel settings-note"><strong>Permissions and API access</strong><p>Google sign-in protects dashboard pages. Role-based admin actions and authenticated API access are not implemented; do not expose the local API publicly.</p></div>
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
                  <p className="diagnostic-disclaimer">Checks the live local API and its read-only routes. No external API or infrastructure is probed.</p>
                  <DiagnosticResults checks={diagnostics} checkedAt={diagnosticsRunAt} emptyMessage="Run checks to test the local API. The preview check is stateless and does not save an experiment." />
                </div>
              </section>
              <section className="workspace-section settings-grid">
                <article className="panel settings-card"><span className="feature-kicker">CONNECTION</span><h3>RelayOps API</h3><p>The app reads local scenario and experiment data from the configured API.</p><div className={`settings-state ${apiStatus}`}><i /> {apiStatus.toUpperCase()}</div><small className="settings-value">{apiUrl}</small></article>
                <article className="panel settings-card"><span className="feature-kicker">SAFETY</span><h3>Preview-only mode</h3><p>Agent commands and infrastructure changes are disabled.</p><div className="settings-state online"><i /> NO ACTIONS EXECUTED</div><small className="settings-value">Cloud provider connections: none</small></article>
                <article className="panel settings-card"><span className="feature-kicker">LOCAL DATA</span><h3>Experiment history</h3><p>Preview records are stored in the local SQLite workspace.</p><div className="settings-state online"><i /> {experiments.length} SAVED RUNS</div><Link className="record-link" href="/history">Review history ↗</Link></article>
                <article className="panel settings-card"><span className="feature-kicker">ACCOUNT</span><h3>{profileName} · {identity.provider === "google" ? "Google account" : "local account"}</h3><p>{identity.emailVerified ? "Verified email " : "Unverified email "}{identity.email}. Role-based admin actions are not implemented.</p><Link className="record-link" href="/logout">Sign out ↗</Link></article>
              </section>
            </>
          )}

          <footer className="page-footer"><span><span className="footer-brand-mark">N</span>{" "}RelayOps <span className="footer-muted">· From Cloud Problems to Verified Actions</span></span><span>Open source <b>·</b> Safe by default <b>·</b> <a href="https://github.com/blackraven8887-ux/RelayOps">GitHub ↗</a></span></footer>
        </div>
      </section>
    </main>
  );
}
