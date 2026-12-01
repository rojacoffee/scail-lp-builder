import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { csLinkByToken, csSession } from "@/lib/cs-links";
import { CsOrdersToday, CsUnlock, CsDesk } from "@/components/brand/cs-desk";

export const metadata: Metadata = { title: "Order WA", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const dayStart = () => new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+07:00");
const maskPhone = (p: string) => (p.length > 7 ? `${p.slice(0, 5)}••••${p.slice(-3)}` : p);

/** CS link: mark WhatsApp orders paid without an LP builder account (link + PIN). */
export default async function CsPage({ params }: PageProps<"/cs/[token]">) {
  const { token } = await params;
  const link = await csLinkByToken(token);
  if (!link) {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold text-ink">Link tidak aktif</h1>
        <p className="mt-2 text-sm text-muted-foreground">Link ini sudah dicabut atau salah. Minta link baru ke admin brand.</p>
      </main>
    );
  }
  const session = await csSession(token);
  const orders = session
    ? await prisma.waOrder.findMany({ where: { brandId: link.brandId, csLinkId: link.id, createdAt: { gte: dayStart() } }, orderBy: { createdAt: "desc" }, take: 50 })
    : [];
  return (
    <main className="mx-auto max-w-xl space-y-5 p-4 pb-16 md:p-6">
      <div>
        <p className="text-xs text-muted-foreground">{link.brand.name}</p>
        <h1 className="text-lg font-semibold text-ink">Order WA</h1>
      </div>
      {!session ? (
        <section className="rounded-xl border bg-card p-5">
          <CsUnlock token={token} />
        </section>
      ) : (
        <>
          <section className="rounded-xl border bg-card p-5">
            <CsDesk token={token} name={session.name} />
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 font-semibold text-ink">Order lewat link ini hari ini</h2>
            <CsOrdersToday
              orders={orders.map((o) => ({
                id: o.id,
                at: o.paidAt.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }),
                buyer: o.buyerName || maskPhone(o.buyerPhone),
                phone: maskPhone(o.buyerPhone),
                value: o.value,
                by: o.csName,
                meta: o.capiStatus,
                cancelled: o.status === "CANCELLED",
              }))}
            />
          </section>
        </>
      )}
    </main>
  );
}
