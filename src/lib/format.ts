import { format, formatDistanceStrict } from "date-fns";

export const fmtDate = (ms: number) => format(ms, "MMM d, yyyy");
export const fmtDateTime = (ms: number) => format(ms, "MMM d, yyyy · HH:mm");
export const fmtIso = (ms: number) => new Date(ms).toISOString();
/** "in 3 days", "2 hours ago". Pass ledger time, which can differ from the clock on the wall. */
export const fmtRelative = (ms: number, now: number) => formatDistanceStrict(ms, now, { addSuffix: true });

/** RFC 4180 CSV with formula-injection protection for spreadsheet apps. */
export function toCsv(rows: Record<string, string | number | undefined>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const cell = (v: string | number | undefined) => {
    let s = v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\r\n");
}

export function downloadFile(filename: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
