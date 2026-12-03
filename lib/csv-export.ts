export type CsvValue = string | number | boolean | null | undefined;

export function exportCsv(filename: string, headers: string[], rows: CsvValue[][]) {
  const cell = (value: CsvValue) => {
    let text = value == null ? "" : String(value);
    if (typeof value === "string" && /^[=+@\-\t\r]/.test(text)) text = "'" + text;
    return "\"" + text.replaceAll("\"", "\"\"") + "\"";
  };
  const content = "\uFEFF" + [headers, ...rows].map(row => row.map(cell).join(",")).join("\r\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
