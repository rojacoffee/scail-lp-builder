// Order WA types shared with client components (no server-only imports here).

export type ClickCard = {
  id: string;
  at: string;
  atIso: string;
  page: string;
  campaign: string | null;
  content: string | null;
  source: string | null;
  device: string | null;
  orders: number;
};

export type OrderInputValue = {
  clickId: string | null;
  match: "CODE" | "TIME" | "NONE";
  phone: string;
  name?: string;
  city?: string;
  value: number;
  items?: string;
  paidAt: string;
};
