import { notFound } from "next/navigation";
import AuthPage from "../components/AuthPage";
import Workspace, { type WorkspaceSection } from "../Workspace";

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
    { section: "logout" },
  ];
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;

  if (section === "login" || section === "logout") {
    return <AuthPage mode={section} />;
  }

  const workspaceSection = section === "dashboard" ? "overview" : section;
  if (!isWorkspaceSection(workspaceSection)) {
    notFound();
  }

  return <Workspace section={workspaceSection} />;
}
