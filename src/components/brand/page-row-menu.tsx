"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import {
  duplicatePageAction,
  republishPageAction,
  setHomePageAction,
  trashPageAction,
  unpublishPageAction,
  updatePageSettingsAction,
  type PageFormState,
} from "@/app/actions/pages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PageLite = { id: string; title: string; slug: string; noindex: boolean; status: string; hasVersion: boolean };

function SettingsDialog({ page, open, onOpenChange }: { page: PageLite; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [state, action, pending] = useActionState<(PageFormState & { ok?: boolean }) | undefined, FormData>(async (prev, fd) => {
    const res = await updatePageSettingsAction(prev, fd);
    if (res?.ok) {
      toast.success("Pengaturan halaman tersimpan");
      onOpenChange(false);
    }
    return res;
  }, undefined);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pengaturan halaman</DialogTitle>
          <DialogDescription>Mengubah slug akan mengubah link halaman. Link lama di iklan akan 404.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="pageId" value={page.id} />
          <div className="space-y-2">
            <Label htmlFor={`t-${page.id}`}>Nama halaman (internal)</Label>
            <Input id={`t-${page.id}`} name="title" defaultValue={page.title} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`s-${page.id}`}>Slug</Label>
            <Input id={`s-${page.id}`} name="slug" defaultValue={page.slug} required />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="noindex" defaultChecked={page.noindex} /> Sembunyikan dari Google (noindex)
          </label>
          {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PageRowMenu({ page, isHome }: { page: PageLite; isHome: boolean }) {
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const run = (fn: () => Promise<void>, msg?: string) =>
    start(async () => {
      await fn();
      if (msg) toast.success(msg);
    });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="outline" disabled={pending} aria-label="Menu halaman">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>Pengaturan (nama, slug, SEO)</DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`${pathname}/pages/${page.id}/analytics`}>Analytics halaman</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`${pathname}/pages/${page.id}/optimizer`}>AI Optimizer</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`${pathname}/pages/${page.id}`}>Cek tracking &amp; link iklan</Link>
          </DropdownMenuItem>
          {!isHome ? <DropdownMenuItem onSelect={() => run(() => setHomePageAction(page.id), "Dijadikan halaman utama")}>Jadikan halaman utama</DropdownMenuItem> : null}
          <DropdownMenuItem onSelect={() => run(() => duplicatePageAction(page.id))}>Duplikat</DropdownMenuItem>
          {page.status === "PUBLISHED" ? (
            <DropdownMenuItem onSelect={() => confirm("Turunkan halaman? Pengunjung akan melihat halaman tidak ditemukan.") && run(() => unpublishPageAction(page.id), "Halaman diturunkan")}>
              Turunkan (offline)
            </DropdownMenuItem>
          ) : null}
          {page.status === "UNPUBLISHED" && page.hasVersion ? (
            <DropdownMenuItem onSelect={() => run(() => republishPageAction(page.id), "Halaman live lagi")}>Live-kan lagi versi terakhir</DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              confirm("Pindahkan ke Sampah? Halaman langsung offline. Bisa dipulihkan dari Sampah dalam 30 hari.") &&
              start(async () => {
                const res = await trashPageAction(page.id);
                if (res?.error) toast.error(res.error);
                else toast.success("Halaman dipindahkan ke Sampah");
              })
            }
          >
            Pindahkan ke Sampah
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SettingsDialog page={page} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
