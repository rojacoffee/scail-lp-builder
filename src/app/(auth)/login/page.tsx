import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/app");
  const { next } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(70%_50%_at_50%_0%,color-mix(in_oklch,var(--brand)_16%,transparent),transparent)] px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid size-11 place-items-center rounded-xl bg-ink text-lg font-black text-brand">S</div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Scail LP Builder</h1>
          <p className="mt-1 text-sm text-muted-foreground">Masuk dengan akun yang diberikan tim Scail.</p>
        </div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <LoginForm next={typeof next === "string" ? next : undefined} />
        </div>
      </div>
    </main>
  );
}
