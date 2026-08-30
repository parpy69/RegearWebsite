/** sessionStorage payload when an officer moves a ticket to another CTA day. */

export const TICKET_MOVED_NOTICE_KEY = "regear-ticket-moved-notice";

export type TicketMovedNotice = {
  submitterName: string;
  fromIso: string;
  toIso: string;
  categoryName: string;
  createdAt: number;
};

export function storeTicketMovedNotice(notice: TicketMovedNotice): void {
  try {
    sessionStorage.setItem(TICKET_MOVED_NOTICE_KEY, JSON.stringify(notice));
  } catch {
    /* private mode / quota — toast is best-effort */
  }
}

export function consumeTicketMovedNotice(): TicketMovedNotice | null {
  try {
    const raw = sessionStorage.getItem(TICKET_MOVED_NOTICE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(TICKET_MOVED_NOTICE_KEY);
    const parsed = JSON.parse(raw) as TicketMovedNotice;
    if (
      !parsed?.submitterName ||
      !parsed?.fromIso ||
      !parsed?.toIso ||
      typeof parsed.createdAt !== "number"
    ) {
      return null;
    }
    // Ignore stale notices (e.g. back-button after an hour).
    if (Date.now() - parsed.createdAt > 5 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}
