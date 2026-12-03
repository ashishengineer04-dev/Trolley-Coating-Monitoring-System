"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { coatStageLabel, makeCoatActionQrUrl, type CoatType } from "@/lib/coating-qr";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
type CoatStep = { batchId: number; batchNo: string; trolleyNo: string; partDetail: string; coatType: CoatType; coatNumber: number; requiredCoats: number; requiredTopCoats: number; recordedAt: string; attemptNumber: number };
type NextQr = { value: string; step: CoatStep };

function nextStage(step: CoatStep): { coatType: CoatType; coatNumber: number } | null {
  if (step.coatType === "base") {
    if (step.coatNumber < step.requiredCoats) return { coatType: "base", coatNumber: step.coatNumber + 1 };
    if (step.requiredTopCoats > 0) return { coatType: "top", coatNumber: 1 };
    return null;
  }
  return step.coatNumber < step.requiredTopCoats ? { coatType: "top", coatNumber: step.coatNumber + 1 } : null;
}

export default function CoatingScanPage() {
  const [step, setStep] = useState<CoatStep | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [nextQr, setNextQr] = useState<NextQr | null>(null);
  const autoAttempted = useRef(false);
  const printedStage = useRef("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const batchId = Number(params.get("batchId"));
    const coatNumber = Number(params.get("coatNumber"));
    const requiredCoats = Number(params.get("requiredCoats"));
    const requiredTopCoats = Number(params.get("requiredTopCoats") || 0);
    const coatType: CoatType = params.get("coatType") === "top" ? "top" : "base";
    if (Number.isSafeInteger(batchId) && batchId > 0 && Number.isSafeInteger(coatNumber) && coatNumber > 0 && Number.isSafeInteger(requiredCoats) && requiredCoats > 0 && Number.isSafeInteger(requiredTopCoats) && requiredTopCoats >= 0 && coatNumber <= (coatType === "base" ? requiredCoats : requiredTopCoats)) {
      setStep({ batchId, coatNumber, requiredCoats, requiredTopCoats, coatType, batchNo: params.get("batchNo") || "", trolleyNo: params.get("trolleyNo") || "", partDetail: params.get("partDetail") || "", recordedAt: params.get("recordedAt") || "", attemptNumber: Number(params.get("attemptNumber") || 1) });
    } else setError("This coat QR code is not valid.");
    void fetch("/api/auth/session").then(response => response.json()).then(result => setSignedIn(Boolean(result.user))).catch(() => setSignedIn(false)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (loading || !signedIn || !step || nextQr || autoAttempted.current) return;
    const target = nextStage(step);
    if (!target) return;
    autoAttempted.current = true;
    setSaving(true);
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/coating-batches/" + step.batchId + "/coats", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ coatNumber: target.coatNumber, coatType: target.coatType })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not record the next coat.");
        const recordedAt = result.recorded_at as string;
        const completedStep: CoatStep = { ...step, ...target, recordedAt, attemptNumber: Number(result.attempt_number || 1) };
        const value = makeCoatActionQrUrl({ ...completedStep, baseUrl: window.location.origin });
        setStep(completedStep);
        setNextQr({ value, step: completedStep });
      } catch (saveError) {
        autoAttempted.current = false;
        setError(saveError instanceof Error ? saveError.message : "Could not record the next coat.");
      } finally { setSaving(false); }
    })();
  }, [loading, signedIn, step, nextQr, retryToken]);

  useEffect(() => {
    if (!nextQr || printedStage.current === nextQr.step.recordedAt) return;
    printedStage.current = nextQr.step.recordedAt;
    const timer = window.setTimeout(() => window.print(), 350);
    return () => window.clearTimeout(timer);
  }, [nextQr]);

  if (loading) return <main className="loading">Opening coat process…</main>;
  if (!step) return <main className="login-screen"><section className="login-card"><h1>Coat QR code</h1><p className="action-error">{error}</p><Link className="secondary" href="/coating-tracker">Open Coating Tracker</Link></section></main>;
  const stageTime = step.recordedAt ? new Date(step.recordedAt) : null;
  const hasNext = Boolean(nextStage(step));
  const displayed = nextQr?.step || step;
  const stageLabel = coatStageLabel(displayed.coatType, displayed.coatNumber);

  return <main className="login-screen"><section className="login-card coat-scan-card coat-print-label" aria-live="polite"><p className="eyebrow">COATING PROCESS · SCAN TO RECORD THE NEXT STAGE</p><h1>{displayed.batchNo} · {stageLabel}</h1><dl className="coat-scan-details coat-label-details"><div><dt>Batch No.</dt><dd>{displayed.batchNo}</dd></div><div><dt>Trolley No.</dt><dd>{displayed.trolleyNo}</dd></div><div><dt>Part Details</dt><dd>{displayed.partDetail}</dd></div><div><dt>Required No. of Coats</dt><dd>{displayed.requiredCoats}</dd></div><div><dt>Running Coat No.</dt><dd>{displayed.coatType === "base" ? displayed.coatNumber : displayed.requiredCoats}</dd></div><div><dt>Required No. of Top Coats</dt><dd>{displayed.requiredTopCoats}</dd></div><div><dt>Running Top Coat No.</dt><dd>{displayed.coatType === "top" ? displayed.coatNumber : "Not started"}</dd></div>{stageTime && <><div><dt>Date</dt><dd>{dateFormat.format(stageTime).replaceAll("/", "-")}</dd></div><div><dt>Time</dt><dd>{timeFormat.format(stageTime)}</dd></div></>}</dl>
    {!signedIn ? <><p className="muted">Sign in before continuing this coat process, then scan the QR again.</p><Link className="primary" href="/">Sign in</Link></> : nextQr ? <><p className="notice">{stageLabel} recorded automatically. This is the QR code for that coat. Scan it to record the following stage.</p><div className="coat-qr-tile coat-scan-qr"><QRCodeSVG value={nextQr.value} size={190} level="M" marginSize={3} title={displayed.batchNo + " " + stageLabel + " QR code"} /></div><button type="button" className="secondary" onClick={() => window.print()}>Print QR</button></> : hasNext ? <><p className="muted">{saving ? "Recording " + coatStageLabel(nextStage(step)!.coatType, nextStage(step)!.coatNumber) + " automatically…" : "This scan records the next coat automatically."}</p>{error && <><p className="action-error">{error}</p><button type="button" className="primary" onClick={() => { autoAttempted.current = false; setRetryToken(value => value + 1); }}>Retry recording</button></>}</> : <><p className="notice">All {step.requiredCoats} base coats and {step.requiredTopCoats} top coats are recorded for this batch.</p><div className="coat-qr-tile coat-scan-qr"><QRCodeSVG value={makeCoatActionQrUrl({ ...step, baseUrl: window.location.origin })} size={190} level="M" marginSize={3} title={step.batchNo + " completed coat QR code"} /></div></>}
    <Link className="coat-scan-back" href="/coating-tracker">Back to Coating Tracker</Link>
  </section></main>;
}
