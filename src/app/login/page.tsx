import { redirect } from "next/navigation";
import { connection } from "next/server";
import LoginForm from "@/components/LoginForm";
import { isAdminAuthenticated } from "@/lib/crypto";

export const instant = false;

export default async function LoginPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const params = await props.searchParams;
  const rawNext = typeof params.next === "string" ? params.next : "/";
  const nextPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  if (await isAdminAuthenticated()) {
    redirect(nextPath);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <LoginForm nextPath={nextPath} />
    </main>
  );
}
