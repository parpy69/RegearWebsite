/**
 * Pure helpers for reading the guild's "CHEST ALLOCATION" Google Sheet.
 * The sheet is a grid of blocks; in every block a chest code cell is
 * immediately followed by the cell holding that chest's IGN.
 */

export interface SheetChestAssignment {
  /** Site-style code, e.g. "H12-10B" or "GH-19". */
  code: string;
  /** IGN exactly as typed in the sheet ("" when the chest is empty). */
  ign: string;
}

/** GH19, GH-19, H1-1A, H4-10, H12-10B … */
const CODE_RE = /^(?:GH-?\d{1,3}|H\d{1,2}-\d{1,2}[A-Z]?)$/i;

/** The site writes Guild Hall chests as "GH-19"; the sheet writes "GH19". */
export function canonicalChestCode(raw: string): string {
  const up = raw.trim().toUpperCase();
  const gh = /^GH-?(\d+)$/.exec(up);
  return gh ? `GH-${gh[1]}` : up;
}

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Every chest code in the grid with the IGN next to it, in reading order. */
export function extractChestAssignments(rows: string[][]): SheetChestAssignment[] {
  const out: SheetChestAssignment[] = [];
  for (const row of rows) {
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] ?? "").trim();
      if (!CODE_RE.test(cell)) continue;
      out.push({
        code: canonicalChestCode(cell),
        ign: (row[c + 1] ?? "").trim(),
      });
    }
  }
  return out;
}
