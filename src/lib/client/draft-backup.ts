// Unsaved editor changes backed up in this browser. Keys are scoped per user and
// page, backups expire, and all of them are wiped on logout and on the login
// page, so a shared computer does not hand one account's drafts to the next.
import type { Data } from "@puckeditor/core";

const PREFIX = "lpb-draft-backup:";
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type Backup = { revision: number; at: number; data: Data };

const key = (userId: string, pageId: string) => `${PREFIX}${userId}:${pageId}`;

export function readBackup(userId: string, pageId: string): Backup | null {
  try {
    const b = JSON.parse(localStorage.getItem(key(userId, pageId)) ?? "null") as Backup | null;
    if (b && Date.now() - b.at > MAX_AGE_MS) {
      clearBackup(userId, pageId);
      return null;
    }
    return b;
  } catch {
    return null;
  }
}

export function writeBackup(userId: string, pageId: string, b: Backup) {
  try {
    localStorage.setItem(key(userId, pageId), JSON.stringify(b));
  } catch {}
}

export function clearBackup(userId: string, pageId: string) {
  try {
    localStorage.removeItem(key(userId, pageId));
  } catch {}
}

/** Removes every draft backup in this browser (logout, login page). */
export function clearAllBackups() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {}
}
