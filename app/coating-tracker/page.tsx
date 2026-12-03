"use client";

import Image from "next/image";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import AccountControl from "@/components/AccountControl";
import { exportCsv } from "@/lib/csv-export";
import { coatStageLabel, makeCoatActionQrUrl, type CoatType } from "@/lib/coating-qr";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type MoveOption = { moved_trolley_id: number; trolley_no: string; paint_type: "G" | "M"; moved_at: string };
type CoatApplication = { id: number; coat_type: CoatType; coat_number: number; attempt_number: number; notes: string; recorded_at: string; recorded_by: string | null };
type CoatingBatch = {
  id: number; moved_trolley_id: number; trolley_no: string; paint_type: "G" | "M"; moved_at: string;
  material: string; quantity: number; required_coats: number; required_top_coats: number; completed_coats: number; completed_top_coats: number;
  total_applications: number; applications: CoatApplication[]; created_at: string;
};
type TrackerData = { batches: CoatingBatch[]; availableMoves: MoveOption[]; completedCount: number };
type LatestCoatQr = { value: string; batchNo: string; trolleyNo: string; partDetail: string; requiredCoats: number; requiredTopCoats: number; coatType: CoatType; coatNumber: number; attemptNumber: number; recordedAt: string; completed: boolean };

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
const fullDateTime = (value: string) => dateFormat.format(new Date(value)).replaceAll("/", "-") + " " + timeFormat.format(new Date(value));
const batchCode = (id: number) => "CT-" + String(id).padStart(6, "0");

export default function CoatingTrackerPage() {
  const [data, setData] = useState<TrackerData>({ batches: [], availableMoves: [], completedCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedMove, setSelectedMove] = useState("");
  const [material, setMaterial] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [requiredCoats, setRequiredCoats] = useState("2");
  const [requiredTopCoats, setRequiredTopCoats] = useState("0");
  const [creating, setCreating] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [recoatStage, setRecoatStage] = useState<Record<number, string>>({});
  const [recoatNote, setRecoatNote] = useState<Record<number, string>>({});
  const [latestCoatQr, setLatestCoatQr] = useState<LatestCoatQr | null>(null);

  const loadData = useCallback(async () => {
    try {
      const response = await fetch("/api/coating-batches", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load coating records.");
      setData(result);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load coating records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    void fetch("/api/auth/session").then(response => response.json()).then(result => setIsAdmin(result.user?.role === "admin")).catch(() => setIsAdmin(false));
  }, [loadData]);

  useEffect(() => {
    if (!latestCoatQr) return;
    const timer = window.setTimeout(() => window.print(), 350);
    return () => window.clearTimeout(timer);
  }, [latestCoatQr?.recordedAt]);

  const inProgress = useMemo(() => data.batches.filter(batch => batch.completed_coats < batch.required_coats || batch.completed_top_coats < batch.required_top_coats).length, [data.batches]);
  const completed = data.completedCount;

  async function createBatch(event: FormEvent) {
    event.preventDefault();
    setCreating(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/coating-batches", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movedTrolleyId: selectedMove, material, quantity, requiredCoats, requiredTopCoats })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create the coating record.");
      setMaterial(""); setQuantity("1"); setRequiredTopCoats("0"); setSelectedMove("");
      setNotice("Coating load created. Record each coat as it is applied.");
      await loadData();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the coating record.");
    } finally {
      setCreating(false);
    }
  }

  async function recordCoat(batch: CoatingBatch, coatNumber: number, coatType: CoatType = "base", recoat = false) {
    setSavingId(batch.id); setError(""); setNotice(""); setLatestCoatQr(null);
    try {
      const notes = recoatNote[batch.id] || "";
      const response = await fetch("/api/coating-batches/" + batch.id + "/coats", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coatNumber, coatType, recoat, notes })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not record this coat.");
      const batchNo = batchCode(batch.id);
      const recordedAt = result.recorded_at as string;
      const attemptNumber = Number(result.attempt_number || 1);
      setLatestCoatQr({
        value: makeCoatActionQrUrl({ batchId: batch.id, requiredCoats: batch.required_coats, requiredTopCoats: batch.required_top_coats, batchNo, trolleyNo: batch.trolley_no, partDetail: batch.material, coatType, coatNumber, recordedAt, attemptNumber, baseUrl: window.location.origin }),
        batchNo, trolleyNo: batch.trolley_no, partDetail: batch.material, requiredCoats: batch.required_coats, requiredTopCoats: batch.required_top_coats, coatType, coatNumber, attemptNumber, recordedAt, completed: Boolean(result.completed)
      });
      setRecoatNote(current => ({ ...current, [batch.id]: "" }));
      setNotice(result.completed ? "All required coats and top coats recorded. This load is now listed in the Coating Report." : recoat ? "Recoat recorded in the load history." : coatStageLabel(coatType, coatNumber) + " recorded.");
      await loadData();
    } catch (recordError) {
      setError(recordError instanceof Error ? recordError.message : "Could not record this coat.");
    } finally {
      setSavingId(null);
    }
  }

  function exportActiveLoads() {
    const headers = ["Batch ID", "Trolley No.", "Paint Type", "Material / Part", "Quantity", "Required Coats", "Completed Coats", "Required Top Coats", "Applied Top Coats", "Total Applications", "Status", "Moved Date / Time", "Coat Application History"];
    const exported = data.batches.map(batch => [
      batchCode(batch.id), batch.trolley_no, batch.paint_type === "G" ? "G – Geomet" : "M – Magni", batch.material,
      batch.quantity, batch.required_coats, batch.completed_coats, batch.required_top_coats, batch.completed_top_coats, batch.total_applications,
      batch.completed_coats >= batch.required_coats && batch.completed_top_coats >= batch.required_top_coats ? "Complete" : "In coating", fullDateTime(batch.moved_at),
      batch.applications.map(application => coatStageLabel(application.coat_type, application.coat_number) + (application.attempt_number > 1 ? " recoat " + application.attempt_number : "") + " at " + fullDateTime(application.recorded_at) + " by " + (application.recorded_by || "User") + (application.notes ? " (" + application.notes + ")" : "")).join(" | ")
    ]);
    exportCsv("coating-tracker-" + new Date().toISOString().slice(0, 10) + ".csv", headers, exported);
  }
  async function deleteBatch(batch: CoatingBatch) {
    if (!window.confirm("Delete this coating tracker record and all its coat/recoat history? The moved trolley cycle will become available for coating tracking again.")) return;
    setDeletingId(batch.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/coating-batches/" + batch.id, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete this coating record.");
      setNotice("Coating tracker record and its coat history deleted.");
      await loadData();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete this coating record.");
    } finally {
      setDeletingId(null);
    }
  }
  return <main className="app-shell">
    <header className="topbar">
      <div className="header-logo"><Image src="/sks-logo.png" alt="SKS Fasteners Ltd. logo" width={200} height={58} priority /></div>
      <div className="header-brand"><div className="company">SKS FASTENERS LTD.</div><div className="project-name">Shot Blasting Trolley Cooling & Coating Management System</div></div>
    <AccountControl /></header>
    <div className="main-content coating-page">
      <nav className="report-nav" aria-label="Trolley reports">
        <Link className="report-nav-link" href="/"><span className="report-nav-icon" aria-hidden="true">◫</span>Cooling Monitor</Link>
        <Link className="report-nav-link" href="/moved-trolleys"><span className="report-nav-icon" aria-hidden="true">↗</span>Moved Trolleys</Link>
        <Link className="report-nav-link" href="/deleted-trolleys"><span className="report-nav-icon" aria-hidden="true">⌫</span>Deleted Trolleys</Link>
        <Link className="report-nav-link active" href="/coating-tracker"><span className="report-nav-icon" aria-hidden="true">◷</span>Coating Tracker</Link><Link className="report-nav-link" href="/coating-report"><span className="report-nav-icon" aria-hidden="true">▤</span>Coating Report</Link>
      </nav>
      <div className="welcome-row">
        <div><p className="eyebrow">PRODUCTION / COATING LINE</p><h1>Coating tracker</h1><p className="muted">Track the required coats and application history for each moved trolley load.</p></div>
      </div>
      <section className="coating-stats">
        <article className="stat-card"><span className="stat-label">Loads in coating</span><strong>{inProgress}</strong><small>Coats still required</small></article>
        <article className="stat-card"><span className="stat-label">Moved loads available</span><strong>{data.availableMoves.length}</strong><small>Ready to add to coating tracking</small></article>
        <article className="stat-card"><span className="stat-label">Coating complete</span><strong>{completed}</strong><small>Required coats recorded</small></article>
      </section>

      <section className="panel coating-create">
        <div className="panel-title"><div><p className="eyebrow">NEW COATING LOAD</p><h2>Start coating tracking</h2></div><span className="step-badge">01</span></div>
        <p className="muted">Choose a moved trolley cycle so each load has its own coating history.</p>
        <form className="coating-create-form" onSubmit={createBatch}>
          <label>Moved trolley cycle
            <select value={selectedMove} onChange={event => setSelectedMove(event.target.value)} required>
              <option value="">Select a moved trolley</option>
              {data.availableMoves.map(move => <option key={move.moved_trolley_id} value={move.moved_trolley_id}>{move.trolley_no} · {move.paint_type === "G" ? "Geomet" : "Magni"} · {fullDateTime(move.moved_at)}</option>)}
            </select>
          </label>
          <label>Material / part<input value={material} onChange={event => setMaterial(event.target.value)} maxLength={120} placeholder="e.g. M10 fastener" required /></label>
          <label>Quantity<input type="number" min="1" max="1000000" step="1" value={quantity} onChange={event => setQuantity(event.target.value)} required /></label>
          <label>Required coats<select value={requiredCoats} onChange={event => setRequiredCoats(event.target.value)}><option value="1">1 coat</option><option value="2">2 coats</option><option value="3">3 coats</option><option value="4">4 coats</option></select></label><label>Required top coats<select value={requiredTopCoats} onChange={event => setRequiredTopCoats(event.target.value)}><option value="0">No top coats</option><option value="1">1 top coat</option><option value="2">2 top coats</option><option value="3">3 top coats</option><option value="4">4 top coats</option></select></label>
          <button className="primary" disabled={creating || data.availableMoves.length === 0}>{creating ? "Creating…" : "Start coating record"} <span>＋</span></button>
        </form>
        {data.availableMoves.length === 0 && !loading && <p className="coating-help">No untracked moved trolley cycles are available. Complete the Move action in Cooling Monitor first; that cycle will appear here.</p>}
      </section>

      {error && <div className="action-error coating-message">{error}</div>}
      {notice && <div className="notice coating-message">{notice}</div>}
      {latestCoatQr && <section className="panel latest-coat-qr coat-print-label" aria-live="polite"><div><p className="eyebrow">COAT QR CODE · SCAN TO CONTINUE</p><h2>{latestCoatQr.batchNo} · {coatStageLabel(latestCoatQr.coatType, latestCoatQr.coatNumber)}{latestCoatQr.attemptNumber > 1 ? " · Recoat " + latestCoatQr.attemptNumber : ""}</h2><dl className="coat-label-details"><div><dt>Batch No.</dt><dd>{latestCoatQr.batchNo}</dd></div><div><dt>Trolley No.</dt><dd>{latestCoatQr.trolleyNo}</dd></div><div><dt>Part Details</dt><dd>{latestCoatQr.partDetail}</dd></div><div><dt>Required No. of Coats</dt><dd>{latestCoatQr.requiredCoats}</dd></div><div><dt>Running Coat No.</dt><dd>{latestCoatQr.coatType === "base" ? latestCoatQr.coatNumber : latestCoatQr.requiredCoats}</dd></div><div><dt>Required No. of Top Coats</dt><dd>{latestCoatQr.requiredTopCoats}</dd></div><div><dt>Running Top Coat No.</dt><dd>{latestCoatQr.coatType === "top" ? latestCoatQr.coatNumber : "Not started"}</dd></div><div><dt>Date</dt><dd>{dateFormat.format(new Date(latestCoatQr.recordedAt)).replaceAll("/", "-")}</dd></div><div><dt>Time</dt><dd>{timeFormat.format(new Date(latestCoatQr.recordedAt))}</dd></div></dl><p className="latest-coat-qr-meta">{latestCoatQr.completed ? "Batch coating complete." : "Scan this QR code to record the next coat automatically."} Browser print dialog opens after each recorded coat.</p></div><div className="coat-qr-tile"><QRCodeSVG value={latestCoatQr.value} size={180} level="M" marginSize={3} title={latestCoatQr.batchNo + " " + coatStageLabel(latestCoatQr.coatType, latestCoatQr.coatNumber) + " QR code"} /></div><div className="coat-label-buttons"><button type="button" className="secondary" onClick={() => window.print()}>Print QR</button><button type="button" className="secondary" onClick={() => setLatestCoatQr(null)}>Dismiss</button></div></section>}
      <section className="coating-records">
        <div className="panel-title coating-records-title"><div><p className="eyebrow">COAT APPLICATION HISTORY</p><h2>Tracked loads <span className="record-count">{data.batches.length} records</span></h2></div><button type="button" className="secondary export-button" disabled={data.batches.length === 0} onClick={exportActiveLoads}>Export to CSV / Excel</button></div>
        {loading ? <div className="panel empty-state">Loading coating records…</div> : data.batches.length === 0 ? <div className="panel empty-state">No coating loads yet. A moved trolley cycle can be added above.</div> :
          <div className="coating-batch-list">{data.batches.map(batch => {
            const isComplete = batch.completed_coats >= batch.required_coats && batch.completed_top_coats >= batch.required_top_coats;
            const nextType: CoatType = batch.completed_coats < batch.required_coats ? "base" : "top";
            const nextCoat = nextType === "base" ? batch.completed_coats + 1 : batch.completed_top_coats + 1;
            const applications = batch.applications || [];
            const completedStages = Array.from(new Map(applications.map(application => [`${application.coat_type}:${application.coat_number}`, application])).values());
            return <article className="panel coating-batch" key={batch.id}>
              <div className="coating-batch-heading">
                <div><p className="eyebrow">{batchCode(batch.id)} · TROLLEY {batch.trolley_no}</p><h3>{batch.material}</h3><p className="muted">{batch.quantity.toLocaleString()} pieces · {batch.paint_type === "G" ? "G – Geomet" : "M – Magni"} · moved {fullDateTime(batch.moved_at)}</p></div>
                <div className="coating-batch-admin"><span className={"coating-status " + (isComplete ? "complete" : "progress")}>{isComplete ? "Coating complete" : "In coating"}</span></div>
              </div>
                      <div className="coat-qr-row" aria-label="QR codes for each required coat">{Array.from({ length: batch.required_coats + batch.required_top_coats }, (_, index) => {
                const coatType: CoatType = index < batch.required_coats ? "base" : "top";
                const coatNumber = coatType === "base" ? index + 1 : index - batch.required_coats + 1;
                const coatEvent = [...applications].filter(application => application.coat_type === coatType && application.coat_number === coatNumber).sort((a, b) => b.attempt_number - a.attempt_number)[0];
                return <article className="coat-qr-stage" key={coatType + coatNumber}><b>{coatStageLabel(coatType, coatNumber)}</b>{coatEvent ? <><div className="coat-qr-tile"><QRCodeSVG value={makeCoatActionQrUrl({ batchId: batch.id, requiredCoats: batch.required_coats, requiredTopCoats: batch.required_top_coats, batchNo: batchCode(batch.id), trolleyNo: batch.trolley_no, partDetail: batch.material, coatType, coatNumber, recordedAt: coatEvent.recorded_at, attemptNumber: coatEvent.attempt_number, baseUrl: window.location.origin })} size={85} level="M" marginSize={2} title={batchCode(batch.id) + " " + coatStageLabel(coatType, coatNumber) + " QR code"} /></div><small>{fullDateTime(coatEvent.recorded_at)}</small></> : <span className="coat-qr-pending">Waiting for coat</span>}</article>;
              })}</div>
              <div className="coat-progress" aria-label="Coat progress">
                {[...Array.from({ length: batch.required_coats }, (_, index) => ({ type: "base" as CoatType, number: index + 1, done: index < batch.completed_coats })), ...Array.from({ length: batch.required_top_coats }, (_, index) => ({ type: "top" as CoatType, number: index + 1, done: index < batch.completed_top_coats }))].map(stage => <div className={"coat-step " + (stage.done ? "done" : "")} key={stage.type + stage.number}><span>{stage.done ? "✓" : stage.number}</span><b>{coatStageLabel(stage.type, stage.number)}</b></div>)}
                {!isComplete && <button className="primary" disabled={savingId === batch.id} onClick={() => void recordCoat(batch, nextCoat, nextType)}>{savingId === batch.id ? "Saving…" : "Record " + coatStageLabel(nextType, nextCoat)}</button>}
                <strong>{batch.completed_coats}/{batch.required_coats} base · {batch.completed_top_coats}/{batch.required_top_coats} top</strong>
                {isAdmin && <button type="button" className="admin-delete-button" disabled={deletingId === batch.id} onClick={() => void deleteBatch(batch)}>{deletingId === batch.id ? "Deleting…" : "Delete record"}</button>}
              </div>
              <section className="coating-recoat-panel" aria-label="Recoat details"><h4>Recoat details</h4>
                {completedStages.length > 0 ? <div className="recoat-controls"><label>Recoat stage<select value={recoatStage[batch.id] || (completedStages[0].coat_type + ":" + completedStages[0].coat_number)} onChange={event => setRecoatStage(current => ({ ...current, [batch.id]: event.target.value }))}>{completedStages.map(stage => <option key={stage.coat_type + stage.coat_number} value={stage.coat_type + ":" + stage.coat_number}>{coatStageLabel(stage.coat_type, stage.coat_number)}</option>)}</select></label><label>Recoat reason<input value={recoatNote[batch.id] || ""} onChange={event => setRecoatNote(current => ({ ...current, [batch.id]: event.target.value }))} maxLength={500} placeholder="Required to record a recoat" /></label><button type="button" className="secondary" disabled={savingId === batch.id || !(recoatNote[batch.id] || "").trim()} onClick={() => { const [stageType, stageNumber] = (recoatStage[batch.id] || (completedStages[0].coat_type + ":" + completedStages[0].coat_number)).split(":"); void recordCoat(batch, Number(stageNumber), stageType as CoatType, true); }}>Record recoat</button></div> : <p className="muted">Record a coat to enable recoat details.</p>}
              </section>
            </article>;
          })}</div>
        }
      </section>
      <footer><span className="footer-left">SKS FASTENERS LTD. <b>·</b> Shot Blasting Trolley Cooling & Coating Management System</span><span className="footer-center">Created By - Ashish Bhuskat</span><span className="footer-right">Coating history by trolley load</span></footer>
    </div>
  </main>;
}
