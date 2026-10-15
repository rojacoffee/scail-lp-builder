import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { PageBody, PageHeader } from "@/components/page-header";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Ganti password" };

export default async function PasswordPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader
        title="Ganti password"
        description={user.mustChangePassword ? "Akun kamu masih memakai password sementara dari Scail. Buat password baru dulu untuk lanjut." : "Login di perangkat lain akan dikeluarkan setelah password diganti."}
      />
      <PageBody>
        <div className="max-w-md rounded-xl border bg-card p-6">
          <PasswordForm />
        </div>
      </PageBody>
    </>
  );
}
