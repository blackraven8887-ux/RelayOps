import { notFound, redirect } from "next/navigation";
import AuthPage from "../components/AuthPage";
import Workspace, { type WorkspaceSection } from "../Workspace";
import {
  auth,
  emailAuthConfigured,
  getWorkspaceRole,
  googleAuthConfigured,
  sessionAuthConfigured,
} from "@/auth";

export const dynamic = "force-dynamic";

const workspaceSections: WorkspaceSection[] = [
  "overview",
  "scenarios",
  "agents",
  "experiments",
  "results",
  "history",
  "safety-reports",
  "profile",
  "settings",
];

function isWorkspaceSection(section: string): section is WorkspaceSection {
  return workspaceSections.some((candidate) => candidate === section);
}

export function generateStaticParams() {
  return [
    { section: "dashboard" },
    ...workspaceSections.filter((section) => section !== "overview").map((section) => ({ section })),
    { section: "login" },
    { section: "create-account" },
    { section: "logout" },
  ];
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;

  if (section === "login" || section === "create-account") {
    if (sessionAuthConfigured) {
      const session = await auth();
      if (session?.user?.email) redirect("/dashboard");
    }
    return (
      <AuthPage
        mode={section === "create-account" ? "register" : "login"}
        emailAuthConfigured={emailAuthConfigured}
        googleAuthConfigured={googleAuthConfigured}
      />
    );
  }

  if (section === "logout") {
    const session = sessionAuthConfigured ? await auth() : null;
    return (
      <AuthPage
        mode="logout"
        emailAuthConfigured={emailAuthConfigured}
        googleAuthConfigured={googleAuthConfigured}
        hasSession={Boolean(session?.user?.email)}
      />
    );
  }

  const workspaceSection = section === "dashboard" ? "overview" : section;
  if (!isWorkspaceSection(workspaceSection)) {
    notFound();
  }

  if (!sessionAuthConfigured) redirect("/login?auth=auth-not-configured");

  const session = await auth();
  const email = session?.user?.email;
  if (!session?.user || !email) redirect("/login");

  return (
    <Workspace
      section={workspaceSection}
      identity={{
        name: session.user.name ?? null,
        email,
        role: getWorkspaceRole(email, session.user.provider, session.user.emailIsVerified),
        provider: session.user.provider,
        emailVerified: session.user.emailIsVerified,
      }}
    />
  );
}
