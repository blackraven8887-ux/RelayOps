import { handlers, sessionAuthConfigured } from "@/auth";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function authUnavailable() {
  return Response.json(
    { error: "Google OAuth is not configured for this deployment." },
    { status: 503 },
  );
}

export async function GET(request: NextRequest) {
  if (!sessionAuthConfigured) return authUnavailable();
  return handlers.GET(request);
}

export async function POST(request: NextRequest) {
  if (!sessionAuthConfigured) return authUnavailable();
  return handlers.POST(request);
}
