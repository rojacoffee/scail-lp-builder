export const LEAD_STATUSES = ["NEW", "CONTACTED", "INTERESTED", "CLOSED_WON", "CLOSED_LOST", "SPAM"] as const;
export type LeadStatusValue = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABEL: Record<LeadStatusValue, string> = {
  NEW: "Baru",
  CONTACTED: "Dihubungi",
  INTERESTED: "Tertarik",
  CLOSED_WON: "Closing",
  CLOSED_LOST: "Batal",
  SPAM: "Spam",
};
