const coatDateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
const coatTimeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
export type CoatType = "base" | "top";
export type CoatQrData = { batchNo: string; trolleyNo: string; partDetail: string; coatNumber: number; coatType?: CoatType; recordedAt: string; attemptNumber?: number; requiredCoats?: number; requiredTopCoats?: number };

export function coatStageLabel(coatType: CoatType, coatNumber: number) {
  return coatType === "top" ? `Top Coat ${coatNumber}` : `Coat ${coatNumber}`;
}

export function makeCoatQrPayload({ batchNo, trolleyNo, partDetail, coatNumber, coatType = "base", recordedAt, attemptNumber = 1, requiredCoats = 0, requiredTopCoats = 0 }: CoatQrData) {
  const at = new Date(recordedAt);
  return [
    `Batch No.: ${batchNo}`, `Trolley No.: ${trolleyNo}`, `Part Detail: ${partDetail}`,
    `Required No. of Coats: ${requiredCoats}`,
    `Running Coat No.: ${coatType === "base" ? coatNumber : requiredCoats}`,
    `Required No. of Top Coats: ${requiredTopCoats}`,
    `Running Top Coat No.: ${coatType === "top" ? coatNumber : "Not started"}`,
    `Date: ${coatDateFormat.format(at).replaceAll("/", "-")}`,
    `Time: ${coatTimeFormat.format(at)}`, `Attempt No.: ${attemptNumber}`
  ].join("\n");
}

export function makeCoatActionQrUrl(input: CoatQrData & { batchId: number; requiredCoats: number; requiredTopCoats?: number; baseUrl: string }) {
  const url = new URL("/coating-scan", input.baseUrl);
  url.searchParams.set("batchId", String(input.batchId));
  url.searchParams.set("batchNo", input.batchNo);
  url.searchParams.set("trolleyNo", input.trolleyNo);
  url.searchParams.set("partDetail", input.partDetail);
  url.searchParams.set("coatType", input.coatType || "base");
  url.searchParams.set("coatNumber", String(input.coatNumber));
  url.searchParams.set("requiredCoats", String(input.requiredCoats));
  url.searchParams.set("requiredTopCoats", String(input.requiredTopCoats || 0));
  url.searchParams.set("recordedAt", input.recordedAt);
  url.searchParams.set("attemptNumber", String(input.attemptNumber || 1));
  return url.toString();
}