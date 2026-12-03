"use client";

import Image from "next/image";
import Link from "next/link";
import AccountControl from "@/components/AccountControl";
import { exportCsv } from "@/lib/csv-export";
import { useEffect, useMemo, useState } from "react";

type Kind = "moved" | "deleted";
type RecordRow = { id: number | string; trolley_no: string; paint_type: "G" | "M"; entered_at: string; moved_at: string | null; deleted_at: string | null };
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
const shownDate = (value: string) => dateFormat.format(new Date(value)).replaceAll("/", "-");
const shownPaint = (value: string) => value === "G" ? "G – Geomet" : "M – Magni";

export default function ReportView({ kind }: { kind: Kind }) {
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const isMoved = kind === "moved";

  useEffect(() => {
    void fetch("/api/reports/" + kind).then(async response => {
      const data = await response.json();
      if (!response.ok) setMessage(data.error || "Could not load report.");
      else setRows(data);
      setLoading(false);
    }).catch(() => { setMessage("Could not connect to the report. Refresh to try again."); setLoading(false); });
    void fetch("/api/auth/session").then(response => response.json()).then(data => setIsAdmin(data.user?.role === "admin")).catch(() => setIsAdmin(false));
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [kind]);

  const filtered = useMemo(() => rows.filter(row => row.trolley_no.toLowerCase().includes(search.toLowerCase())), [rows, search]);

  async function deleteRow(row: RecordRow) {
    const warning = isMoved
      ? "Delete this moved trolley record? Any coating tracker or coating report data linked to this move will also be deleted."
      : "Permanently delete this archived trolley record?";
    if (!window.confirm(warning)) return;
    const id = String(row.id);
    setDeletingId(id); setMessage("");
    try {
      const response = await fetch("/api/reports/" + kind + "/" + id, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete this record.");
      setRows(current => current.filter(item => String(item.id) !== id));
      setMessage("Report row deleted.");
    } catch (deleteError) {
      setMessage(deleteError instanceof Error ? deleteError.message : "Could not delete this record.");
    } finally {
      setDeletingId(null);
    }
  }

  function exportVisibleRows() {
    const headers = ["ID", "Trolley No.", "Paint Type", "Entry Date", "Entry Time", isMoved ? "Moved Date" : "Deleted Date", isMoved ? "Moved Time" : "Deleted Time"];
    const exported = filtered.map(row => {
      const actionAt = isMoved ? row.moved_at : row.deleted_at;
      return [String(row.id).padStart(3, "0"), row.trolley_no, shownPaint(row.paint_type), shownDate(row.entered_at), timeFormat.format(new Date(row.entered_at)), actionAt ? shownDate(actionAt) : "", actionAt ? timeFormat.format(new Date(actionAt)) : ""];
    });
    exportCsv((isMoved ? "moved-trolleys-" : "deleted-trolleys-") + new Date().toISOString().slice(0, 10) + ".csv", headers, exported);
  }
  return <main className="app-shell report-page">
    <header className="topbar"><div className="header-logo"><Image src="/sks-logo.png" alt="SKS Fasteners Ltd. logo" width={200} height={58} priority /></div><div className="header-brand"><div className="company">SKS FASTENERS LTD.</div><div className="project-name">Shot Blasting Trolley Cooling & Coating Management System</div></div><AccountControl /></header>
    <div className="main-content"><nav className="report-nav" aria-label="Trolley reports"><Link className="report-nav-link" href="/"><span className="report-nav-icon" aria-hidden="true">◫</span>Cooling Monitor</Link><Link className={"report-nav-link " + (isMoved ? "active" : "")} href="/moved-trolleys"><span className="report-nav-icon" aria-hidden="true">↗</span>Moved Trolleys</Link><Link className={"report-nav-link " + (!isMoved ? "active" : "")} href="/deleted-trolleys"><span className="report-nav-icon" aria-hidden="true">⌫</span>Deleted Trolleys</Link><Link className="report-nav-link" href="/coating-tracker"><span className="report-nav-icon" aria-hidden="true">◷</span>Coating Tracker</Link><Link className="report-nav-link" href="/coating-report"><span className="report-nav-icon" aria-hidden="true">▤</span>Coating Report</Link></nav>
      <div className="welcome-row"><div><p className="eyebrow">TROLLEY HISTORY</p><h1>{isMoved ? "Moved Trolleys Report" : "Deleted Trolleys Report"}</h1><p className="muted">{isMoved ? "Trolleys recorded as moved to the next operation." : "Trolley entries removed from the cooling report."}</p></div><div className="current-clock"><span>System date</span><strong>{shownDate(now.toISOString())}</strong><span>System time</span><strong>{timeFormat.format(now)}</strong></div></div>
      <section className="panel archive-report-panel"><div className="panel-title"><div><p className="eyebrow">{isMoved ? "MOVED RECORDS" : "DELETED RECORDS"}</p><h2>{isMoved ? "Moved trolley report" : "Deleted trolley report"} <span className="record-count">{rows.length} records</span></h2></div></div>
        <div className="table-toolbar"><label className="search-box"><span>⌕</span><input placeholder="Search trolley number…" value={search} onChange={event => setSearch(event.target.value)} /></label><div className="report-toolbar-actions"><button type="button" className="secondary export-button" disabled={filtered.length === 0} onClick={exportVisibleRows}>Export to CSV / Excel</button><span className="refresh-label">{isMoved ? "Moved history" : "Deletion history"}</span></div></div>
        {message && <div className="notice inline-notice">{message}</div>}
        {loading ? <div className="empty-state">Loading report…</div> : <div className="table-wrap"><table><thead><tr><th>ID</th><th>Trolley No.</th><th>Paint Type</th><th>Entry Date</th><th>Entry Time</th><th>{isMoved ? "Moved Date" : "Deleted Date"}</th><th>{isMoved ? "Moved Time" : "Deleted Time"}</th>{isAdmin && <th>Admin action</th>}</tr></thead><tbody>{filtered.length ? filtered.map(row => {
          const actionAt = isMoved ? row.moved_at : row.deleted_at;
          return <tr key={String(row.id)}><td className="id-cell">{String(row.id).padStart(3,"0")}</td><td className="trolley-cell">{row.trolley_no}</td><td>{shownPaint(row.paint_type)}</td><td>{shownDate(row.entered_at)}</td><td>{timeFormat.format(new Date(row.entered_at))}</td><td>{actionAt ? shownDate(actionAt) : "—"}</td><td>{actionAt ? timeFormat.format(new Date(actionAt)) : "—"}</td>{isAdmin && <td><button type="button" className="admin-delete-button" disabled={deletingId === String(row.id)} onClick={() => void deleteRow(row)}>{deletingId === String(row.id) ? "Deleting…" : "Delete"}</button></td>}</tr>;
        }) : <tr><td colSpan={isAdmin ? 8 : 7} className="empty-state">{rows.length ? "No trolley numbers match your search." : "No records in this report yet."}</td></tr>}</tbody></table></div>}
        <div className="table-foot"><span>Showing <b>{filtered.length}</b> of <b>{rows.length}</b> records</span></div>
      </section>
      <footer><span className="footer-left">SKS FASTENERS LTD. <b>·</b> Shot Blasting Trolley Cooling & Coating Management System</span><span className="footer-center">Created By - Ashish Bhuskat</span><span className="footer-right">Cooling window: <b>1–5 hours</b></span></footer>
    </div>
  </main>;
}
