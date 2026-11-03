"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Gauge, Loader2 } from "lucide-react";
import { runSpeedTestAction } from "@/app/actions/speed";
import { Button } from "@/components/ui/button";

export function SpeedTestButtons({ pageId, live }: { pageId: string; live: boolean }) {
  const [pending, start] = useTransition();
  const run = (target: "live" | "draft") =>
    start(async () => {
      const res = await runSpeedTestAction(pageId, target);
      if (res.error) toast.error(res.error);
      else toast.success(res.ok);
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={pending || !live} onClick={() => run("live")}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Gauge className="size-4" />} Tes versi live
      </Button>
      <Button variant="outline" disabled={pending} onClick={() => run("draft")}>
        Tes draft tersimpan
      </Button>
      {pending ? <span className="text-sm text-muted-foreground">Google sedang menguji, sekitar 30-60 detik…</span> : null}
    </div>
  );
}
