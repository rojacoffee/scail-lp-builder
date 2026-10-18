import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";
import { ScailLogo } from "@/components/scail-logo";
import { ThemeSwitch } from "@/components/theme-switch";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/app");
  const { next } = await searchParams;
  return (
    <main className="login-page">
      <header className="login-header"><ScailLogo /><ThemeSwitch /></header>
      <div className="login-layout">
        <section className="login-intro">
          <span className="text-sm font-medium text-muted-foreground">Scail LP Builder</span>
          <h1>Ruang kerja<br /> landing page<br /> <span>brand kamu.</span></h1>
          <p>Susun halaman, kelola lead, dan lihat hasilnya. Semua dari satu tempat.</p>
          <div className="login-capabilities"><span>Editor visual</span><span>Analytics</span><span>A/B test</span></div>
        </section>
        <section className="login-panel" aria-labelledby="login-title">
          <h2 id="login-title" className="text-2xl font-semibold tracking-tight">Masuk ke workspace</h2>
          <p className="mb-8 mt-2 text-sm leading-relaxed text-muted-foreground">Gunakan akun yang diberikan tim Scail.</p>
          <LoginForm next={typeof next === "string" ? next : undefined} />
          <p className="mt-6 border-t pt-5 text-xs leading-relaxed text-muted-foreground">Belum punya akses? Hubungi admin tim Scail.</p>
        </section>
      </div>
      <footer className="login-footer">Scail · LP Builder</footer>
    </main>
  );
}
