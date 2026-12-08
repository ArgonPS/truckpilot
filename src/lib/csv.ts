/** RFC 4180 CSV with formula-injection protection (cells starting with = + - @ are prefixed with '). */
export function toCsv(rows: (string | number | boolean | null | undefined | Date)[][]): string {
  return rows
    .map((r) =>
      r.map((c) => {
        let v = c === null || c === undefined ? "" : c instanceof Date ? c.toISOString().slice(0, 10) : String(c);
        if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
        return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      }).join(","),
    )
    .join("\r\n") + "\r\n";
}
