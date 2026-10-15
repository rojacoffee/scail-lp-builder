"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CredentialsBox({ username, password, loginUrl }: { username: string; password: string; loginUrl: string }) {
  const [copied, setCopied] = useState(false);
  const message = `Akses Scail LP Builder\nLink: ${loginUrl}\nUsername: ${username}\nPassword sementara: ${password}\n\nSaat pertama login kamu akan diminta membuat password baru.`;
  return (
    <div className="space-y-3 rounded-lg border border-success/40 bg-success/10 p-4">
      <p className="text-sm font-medium text-ink">Simpan sekarang. Password ini hanya ditampilkan sekali.</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-sm">
        <dt className="text-muted-foreground">Username</dt>
        <dd className="select-all">{username}</dd>
        <dt className="text-muted-foreground">Password</dt>
        <dd className="select-all">{password}</dd>
      </dl>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(message);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Tersalin" : "Salin pesan untuk dikirim ke client"}
      </Button>
    </div>
  );
}
