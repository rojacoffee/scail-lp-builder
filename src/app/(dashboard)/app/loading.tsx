import { Loader2 } from "lucide-react";

export default function Loading() {
  return <div className="page-body flex min-h-60 items-center justify-center gap-3 text-sm text-muted-foreground" role="status"><Loader2 className="size-5 animate-spin" aria-hidden="true" />Memuat workspace…</div>;
}
