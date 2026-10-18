"use client";

import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";

type Item = { id: string; title: string; slug: string; status: string; content: ReactNode };

export function PageCollection({ items }: { items: Item[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const needle = query.trim().toLocaleLowerCase("id-ID");
  const visible = items.filter((item) => (status === "ALL" || item.status === status) && `${item.title} ${item.slug}`.toLocaleLowerCase("id-ID").includes(needle));
  return (
    <section className="page-collection" aria-label="Koleksi halaman">
      <div className="collection-toolbar">
        <label className="collection-search"><Search size={18} aria-hidden="true" /><input aria-label="Cari halaman" placeholder="Cari nama atau slug halaman…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="collection-controls">
          <select aria-label="Filter status halaman" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="ALL">Semua status</option><option value="PUBLISHED">Live</option><option value="DRAFT">Draft</option><option value="UNPUBLISHED">Diturunkan</option>
          </select>
        </div>
      </div>
      <p className="collection-count" aria-live="polite">{visible.length} dari {items.length} halaman</p>
      {visible.length ? <ul className="page-list" role="list">{visible.map((item) => <li key={item.id}>{item.content}</li>)}</ul> : (
        <div className="collection-empty"><h2>Tidak ada halaman yang cocok</h2><p>Coba nama lain atau hapus filter.</p><button type="button" onClick={() => { setQuery(""); setStatus("ALL"); }}>Hapus pencarian & filter</button></div>
      )}
    </section>
  );
}
