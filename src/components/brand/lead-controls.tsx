"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";
import { addLeadNoteAction, blockLeadSenderAction, releaseLeadAction, setLeadStatusAction } from "@/app/actions/leads";
import { LEAD_STATUSES, LEAD_STATUS_LABEL } from "@/lib/lead-status";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function LeadStatusSelect({ leadId, status }: { leadId: string; status: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      key={status}
      aria-label="Status lead"
      defaultValue={status}
      disabled={pending}
      onChange={(e) =>
        start(async () => {
          await setLeadStatusAction(leadId, e.target.value);
          toast.success("Status diperbarui");
        })
      }
      className="h-9 w-full rounded-md border bg-card px-3 text-sm"
    >
      {LEAD_STATUSES.map((s) => (
        <option key={s} value={s}>
          {LEAD_STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

export function LeadNoteForm({ leadId }: { leadId: string }) {
  const [state, action, pending] = useActionState(addLeadNoteAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      <Textarea name="body" rows={3} placeholder="mis. Sudah di-chat, minta pricelist" aria-label="Catatan baru" />
      {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Menyimpan…" : "Tambah catatan"}</Button>
    </form>
  );
}

export function HeldLeadActions({ leadId, held }: { leadId: string; held: boolean }) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.error) toast.error(res.error);
      else if (res.ok) toast.success(res.ok);
    });
  return (
    <div className="flex flex-wrap gap-2">
      {held ? (
        <Button size="sm" disabled={pending} onClick={() => run(() => releaseLeadAction(leadId))}>
          Loloskan (bukan spam)
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => {
          if (confirm("Tandai spam dan tahan semua kiriman berikutnya dari nomor dan pengirim ini?")) run(() => blockLeadSenderAction(leadId));
        }}
      >
        Blokir pengirim
      </Button>
    </div>
  );
}
