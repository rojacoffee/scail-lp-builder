export const LEAD_STATUSES = ["NEW", "PARTIAL", "CONTACTED", "INTERESTED", "CLOSED_WON", "CLOSED_LOST", "SUSPECT", "SPAM"] as const;
export type LeadStatusValue = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABEL: Record<LeadStatusValue, string> = {
  NEW: "Baru",
  PARTIAL: "Belum selesai",
  CONTACTED: "Dihubungi",
  INTERESTED: "Tertarik",
  CLOSED_WON: "Closing",
  CLOSED_LOST: "Batal",
  SUSPECT: "Ditahan",
  SPAM: "Spam",
};

/** Hidden from "Semua" unless picked explicitly. */
export const HIDDEN_LEAD_STATUSES = ["SPAM", "SUSPECT"] as const;
