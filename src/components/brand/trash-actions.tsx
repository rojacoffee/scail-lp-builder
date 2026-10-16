"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { deletePagePermanentlyAction, restorePageAction } from "@/app/actions/pages";
import { Button } from "@/components/ui/button";

export function TrashActions({ pageId, title }: { pageId: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await restorePageAction(pageId);
            if (res?.error) toast.message(res.error);
            else toast.success("Halaman dipulihkan (offline, live-kan lagi dari menu ⋯)");
          })
        }
      >
        Pulihkan
      </Button>
      <Button
        size="sm"
        variant="destructive"
        disabled={pending}
        onClick={() =>
          confirm(`Hapus permanen "${title}"? Tidak bisa dibatalkan. Lead dari halaman ini tetap tersimpan.`) &&
          start(async () => {
            const res = await deletePagePermanentlyAction(pageId);
            if (res?.error) toast.error(res.error);
            else toast.success("Halaman dihapus permanen");
          })
        }
      >
        Hapus permanen
      </Button>
    </div>
  );
}
