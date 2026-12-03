"use client";

import Image from "next/image";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import AccountControl from "@/components/AccountControl";
import { exportCsv } from "@/lib/csv-export";
import { coatStageLabel, makeCoatQrPayload, type CoatType } from "@/lib/coating-qr";
import { Fragment, useEffect, useMemo, useState } from "react";

type Application = { coat_type: CoatType; coat_number: number; attempt_number: number; notes: string; recorded_at: string; recorded_by: string | null };
type CompletedBatch = {
  id: number; batch_id: number; batch_code: string; trolley_no: string; paint_type: "G" | "M";
  material: string; quantity: number; required_coats: number; required_top_coats: number; completed_coats: number; applied_top_coats: number;
  total_applications: number; moved_at: string; batch_created_at: string; completed_at: string;
  completed_by: string | null; applications: Application[];
};
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
const dateTime = (value: string) => dateFormat.format(new Date(value)).replaceAll("/", "-") + " " + timeFormat.format(new Date(value));

export default function CoatingReportPage() {
  const [rows, setRows] = useState<CompletedBatch[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [expandedEvents, setExpandedEvents] = useState<Record<number, boolean>>({});

  useEffect(() => {
    void fetch("/api/coating-report", { cache: "no-store" }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load the coating report.");
      setRows(data);
    }).catch(loadError => setError(loadError instanceof Error ? loadError.message : "Could not load the coating report."))
      .finally(() => setLoading(false));
    void fetch("/api/auth/session", { cache: "no-store" }).then(response => response.json()).then(result => setIsAdmin(result.user?.role === "admin")).catch(() => setIsAdmin(false));
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter(row => [row.batch_code,row.trolley_no,row.material,row.completed_by || ""].some(value => value.toLowerCase().includes(query)));
  }, [rows, search]);

  function exportVisibleRows() {
    const headers = ["Batch ID", "Trolley No.", "Material / Part", "Quantity", "Paint Type", "Req. / Actual Coats", "Req. / Actual Top Coats", "Moved Date / Time", "Coating Completed", "Completed By", "Coat Event Log"];
    const exported = filtered.map(row => [
      row.batch_code, row.trolley_no, row.material, row.quantity,
      row.paint_type === "G" ? "G – Geomet" : "M – Magni", row.required_coats + "/" + row.completed_coats, row.required_top_coats + "/" + row.applied_top_coats,
      dateTime(row.moved_at), dateTime(row.completed_at), row.completed_by || "",
      row.applications.map(application => coatStageLabel(application.coat_type, application.coat_number) + (application.attempt_number > 1 ? " recoat " + application.attempt_number : "") + " at " + dateTime(application.recorded_at) + " by " + (application.recorded_by || "") + (application.notes ? " (" + application.notes + ")" : "")).join(" | ")
    ]);
    exportCsv("coating-report-" + new Date().toISOString().slice(0, 10) + ".csv", headers, exported);
  }
  async function deleteCompleted(row: CompletedBatch) {
    if (!window.confirm("Permanently delete this completed coating report and all coat/recoat history? The moved trolley record will remain.")) return;
    setDeletingId(row.id); setError(""); setMessage("");
    try {
      const response = await fetch("/api/coating-report/" + row.id, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete this coating report.");
      setRows(current => current.filter(item => item.id !== row.id));
      setMessage("Completed coating report and its coat history deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete this coating report.");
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
        <Link className="report-nav-link" href="/coating-tracker"><span className="report-nav-icon" aria-hidden="true">◷</span>Coating Tracker</Link>
        <Link className="report-nav-link active" href="/coating-report"><span className="report-nav-icon" aria-hidden="true">▤</span>Coating Report</Link>
      </nav>
      <div className="welcome-row">
        <div><p className="eyebrow">COATING HISTORY</p><h1>Coating Report</h1><p className="muted">Completed coating loads are saved here automatically.</p></div>
      </div>
      <section className="panel archive-report-panel coating-report-panel">
        <div className="panel-title"><div><p className="eyebrow">COMPLETED LOADS</p><h2>Coating completed data <span className="record-count">{rows.length} records</span></h2></div></div>
        <div className="table-toolbar"><label className="search-box"><span>⌕</span><input placeholder="Search batch, trolley, or material…" value={search} onChange={event => setSearch(event.target.value)} /></label><div className="report-toolbar-actions"><button type="button" className="secondary export-button" disabled={filtered.length === 0} onClick={exportVisibleRows}>Export to CSV / Excel</button><span className="refresh-label">Saved after required coats and top coats are recorded</span></div></div>
        {error && <div className="action-error inline-notice">{error}</div>}{message && <div className="notice inline-notice">{message}</div>}
        {loading ? <div className="empty-state">Loading coating report…</div> :
          <div className="table-wrap"><table className="coating-report-table">
            <thead><tr><th>Batch ID</th><th>Trolley No.</th><th>Material / Part</th><th>Quantity</th><th>Paint Type</th><th>Req. / Actual Coats</th><th>Req. / Actual Top Coats</th><th>Moved Date / Time</th><th>Coating Completed</th><th>Completed By</th><th>Coat Event Log</th>{isAdmin && <th>Admin action</th>}</tr></thead>
            <tbody>{filtered.length ? filtered.map(row => <Fragment key={row.id}>
              <tr>
                <td className="id-cell">{row.batch_code}</td><td className="trolley-cell">{row.trolley_no}</td><td>{row.material}</td>
                <td>{row.quantity.toLocaleString()}</td><td>{row.paint_type === "G" ? "G – Geomet" : "M – Magni"}</td>
                <td><span className="coating-report-count">{row.required_coats}/{row.completed_coats}</span></td><td><span className="coating-report-count">{row.required_top_coats}/{row.applied_top_coats}</span></td>
                <td>{dateTime(row.moved_at)}</td><td>{dateTime(row.completed_at)}</td><td>{row.completed_by || "—"}</td>
                <td><button type="button" className="coating-event-toggle" aria-expanded={Boolean(expandedEvents[row.id])} onClick={() => setExpandedEvents(current => ({ ...current, [row.id]: !current[row.id] }))}>{expandedEvents[row.id] ? "▴ Hide" : "▾ View"} {row.applications.length} events</button></td>
                {isAdmin && <td><button type="button" className="admin-delete-button" disabled={deletingId === row.id} onClick={() => void deleteCompleted(row)}>{deletingId === row.id ? "Deleting…" : "Delete"}</button></td>}
              </tr>
              {expandedEvents[row.id] && <tr className="coating-event-log-row"><td colSpan={isAdmin ? 12 : 11}><div className="coating-event-log" aria-label="Coat application events">
                {row.applications.map(application => <article className="coating-event-card" key={application.coat_type + "-" + application.coat_number + "-" + application.attempt_number}>
                  <b>{coatStageLabel(application.coat_type, application.coat_number)}{application.attempt_number > 1 ? " · Recoat " + application.attempt_number : ""}</b>
                  <span>{dateTime(application.recorded_at)}</span><span>{application.recorded_by || "—"}</span>{application.notes && <small>{application.notes}</small>}
                  <div className="coat-event-qr"><div className="coat-qr-tile"><QRCodeSVG value={makeCoatQrPayload({ batchNo: row.batch_code, trolleyNo: row.trolley_no, partDetail: row.material, coatNumber: application.coat_number, coatType: application.coat_type, recordedAt: application.recorded_at, attemptNumber: application.attempt_number, requiredCoats: row.required_coats, requiredTopCoats: row.required_top_coats })} size={100} level="M" marginSize={2} title={row.batch_code + " " + coatStageLabel(application.coat_type, application.coat_number) + " QR code"} /></div><span>Scan for this coat record</span></div>
                </article>)}
              </div></td></tr>}
            </Fragment>) : <tr><td colSpan={isAdmin ? 12 : 11} className="empty-state">{rows.length ? "No coating records match your search." : "No completed coating loads yet. Finished loads will appear here."}</td></tr>}</tbody>
          </table></div>}
        <div className="table-foot"><span>Showing <b>{filtered.length}</b> of <b>{rows.length}</b> completed loads</span><span>Coat event details are retained for each batch.</span></div>
      </section>
      <footer><span className="footer-left">SKS FASTENERS LTD. <b>·</b> Shot Blasting Trolley Cooling & Coating Management System</span><span className="footer-center">Created By - Ashish Bhuskat</span><span className="footer-right">Completed coating history</span></footer>
    </div>
  </main>;
}
