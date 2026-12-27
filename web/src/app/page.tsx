import AuthPage from "./components/AuthPage";
import { auth, emailAuthConfigured, sessionAuthConfigured, googleAuthConfigured } from "@/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (sessionAuthConfigured) {
    const session = await auth();
    if (session?.user?.email) redirect("/dashboard");
  }

  return (
    <AuthPage
      mode="login"
      emailAuthConfigured={emailAuthConfigured}
      googleAuthConfigured={googleAuthConfigured}
    />
  );
}
