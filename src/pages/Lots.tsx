import React, { useCallback, useEffect, useState } from "react";
import { api, fdate, qty } from "../api";
import Icon from "../components/Icons";
import { Btn, Empty, Skeleton } from "../components/Loaders";
import { useApp } from "../store";
import Lookup from "../components/Lookup";

export default function Lots() {
  const { toast, can } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [summary, setSummary] = useState<any | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [detail, setDetail] = useState<any | null>(null);
  const [tab, setTab] = useState<"overview" | "process" | "qc" | "receipts">("overview");
  const [busy, setBusy] = useState("");
  const [splitQty, setSplitQty] = useState("");
  const [qcForm, setQcForm] = useState({ inspected_qty: "", passed_qty: "", rejected_qty: "0", rework_qty: "0", wastage_qty: "0", remarks: "" });

  const load = useCallback(() => {
    const p = new URLSearchParams({ all: "1" });
    if (q.trim()) p.set("q", q.trim());
    if (status) p.set("status", status);
    api<any[]>(`/planning/lots?${p.toString()}`).then(setRows).catch(() => setRows([]));
    api<any>("/planning/lots/reports").then((r) => setSummary(r.summary)).catch(() => {});
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openDetail = async (id: number) => {
    setBusy("load");
    try {
      const d = await api<any>(`/planning/lots/${id}`);
      setDetail(d);
      setTab("overview");
      setSplitQty("");
    } catch (e: any) {
      toast(e.message || "Failed to load LOT", "err");
    } finally {
      setBusy("");
    }
  };

  const doSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.lot?.id) return;
    setBusy("split");
    try {
      const r = await api<any>(`/planning/lots/${detail.lot.id}/split`, {
        method: "POST",
        body: { split_qty: Number(splitQty) },
      });
      toast(`Split LOT ${r.lot_no} created (${qty(r.planned_qty)})`);
      await openDetail(detail.lot.id);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to split LOT", "err");
    } finally {
      setBusy("");
    }
  };

  const initProcesses = async () => {
    if (!detail?.lot?.id) return;
    setBusy("proc");
    try {
      await api(`/planning/lots/${detail.lot.id}/processes`, { method: "POST" });
      toast("Processes loaded from BOM");
      await openDetail(detail.lot.id);
    } catch (err: any) {
      toast(err.message || "Failed to load processes", "err");
    } finally {
      setBusy("");
    }
  };

  const updateProcess = async (p: any, patch: any) => {
    if (!detail?.lot?.id) return;
    setBusy(`p_${p.id}`);
    try {
      await api(`/planning/lots/${detail.lot.id}/processes/${p.id}`, {
        method: "PUT",
        body: { ...p, ...patch },
      });
      await openDetail(detail.lot.id);
    } catch (err: any) {
      toast(err.message || "Failed to update process", "err");
    } finally {
      setBusy("");
    }
  };

  const submitQc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.lot?.id) return;
    setBusy("qc");
    try {
      await api(`/planning/lots/${detail.lot.id}/qc`, {
        method: "POST",
        body: {
          inspected_qty: Number(qcForm.inspected_qty),
          passed_qty: Number(qcForm.passed_qty),
          rejected_qty: Number(qcForm.rejected_qty || 0),
          rework_qty: Number(qcForm.rework_qty || 0),
          wastage_qty: Number(qcForm.wastage_qty || 0),
          remarks: qcForm.remarks,
        },
      });
      toast("QC inspection recorded");
      setQcForm({ inspected_qty: "", passed_qty: "", rejected_qty: "0", rework_qty: "0", wastage_qty: "0", remarks: "" });
      await openDetail(detail.lot.id);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to record QC", "err");
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <div className="page-head">
        <div className="grow">
          <h1>LOT Management</h1>
          <p>Track production LOTs, splitting, process WIP, quality control, and finished goods receipts.</p>
        </div>
      </div>

      {summary && (
        <div className="row" style={{ gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
          <div className="card" style={{ flex: 1, minWidth: 140 }}>
            <div className="muted">Total LOTs</div>
            <b style={{ fontSize: 20 }}>{summary.total_lots}</b>
          </div>
          <div className="card" style={{ flex: 1, minWidth: 140 }}>
            <div className="muted">Open / Completed</div>
            <b style={{ fontSize: 20 }}>
              {summary.open} / {summary.completed}
            </b>
          </div>
          <div className="card" style={{ flex: 1, minWidth: 140 }}>
            <div className="muted">Planned Qty</div>
            <b style={{ fontSize: 20 }}>{qty(summary.planned)}</b>
          </div>
          <div className="card" style={{ flex: 1, minWidth: 140 }}>
            <div className="muted">Produced Qty</div>
            <b style={{ fontSize: 20 }}>{qty(summary.produced)}</b>
          </div>
          <div className="card" style={{ flex: 1, minWidth: 140 }}>
            <div className="muted">Rejected / Wastage</div>
            <b style={{ fontSize: 20 }}>
              {qty(summary.rejected)} / {qty(summary.wastage)}
            </b>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <input
            placeholder="Search LOT No, Plan No, or Product"
            style={{ width: 260 }}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>

        {rows === null ? (
          <Skeleton />
        ) : !rows.length ? (
          <Empty icon="layers" title="No LOTs found">
            Accept a Production Plan to generate LOTs.
          </Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>LOT No</th>
                  <th>Plan</th>
                  <th>Finished Product</th>
                  <th className="num">Planned</th>
                  <th className="num">Produced</th>
                  <th className="num">Remaining</th>
                  <th className="num">Progress</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="click" onClick={() => openDetail(r.id)}>
                    <td>
                      <b>{r.lot_no}</b>
                    </td>
                    <td>{r.plan_no}</td>
                    <td>{r.product_name}</td>
                    <td className="num">{qty(r.planned_qty)}</td>
                    <td className="num">{qty(r.produced_qty)}</td>
                    <td className="num">
                      <b>{qty(r.remaining_qty)}</b>
                    </td>
                    <td className="num">{r.progress_pct}%</td>
                    <td>
                      <span className="htag">{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detail && (
        <div className="veil center" style={{ paddingLeft: 250 }}>
          <div className="modal modal-xl" style={{ maxWidth: "calc(100vw - 280px)", maxHeight: "90vh", overflowY: "auto" }}>
            <div className="modal-head">
              <h3>
                LOT {detail.lot.lot_no} · {detail.lot.product_name} ({detail.lot.plan_no}){" "}
                <span className="htag">{detail.lot.status}</span>
              </h3>
              <button type="button" className="icon-btn" onClick={() => setDetail(null)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="row" style={{ gap: 8, marginBottom: 12 }}>
                <Btn type="button" className={tab === "overview" ? "tape" : ""} onClick={() => setTab("overview")}>
                  Overview &amp; BOM
                </Btn>
                <Btn type="button" className={tab === "process" ? "tape" : ""} onClick={() => setTab("process")}>
                  Process &amp; Workers ({(detail.processes || []).length})
                </Btn>
                <Btn type="button" className={tab === "qc" ? "tape" : ""} onClick={() => setTab("qc")}>
                  Quality Control ({(detail.qc_records || []).length})
                </Btn>
                <Btn type="button" className={tab === "receipts" ? "tape" : ""} onClick={() => setTab("receipts")}>
                  Receipts ({(detail.receipts || []).length})
                </Btn>
              </div>

              {tab === "overview" && (
                <>
                  <p className="muted" style={{ marginBottom: 10 }}>
                    Planned: <b>{qty(detail.lot.planned_qty)}</b> · Produced: <b>{qty(detail.lot.produced_qty)}</b> ·
                    Rejected: <b>{qty(detail.lot.rejected_qty)}</b> · Rework: <b>{qty(detail.lot.rework_qty)}</b> ·
                    Wastage: <b>{qty(detail.lot.wastage_qty)}</b> · Remaining: <b>{qty(detail.lot.remaining_qty)}</b> (
                    {detail.lot.progress_pct}%)
                  </p>
                  {detail.lot.status === "Open" && can("planning", "edit") && (
                    <form className="row" onSubmit={doSplit} style={{ gap: 8, marginBottom: 14, alignItems: "flex-end" }}>
                      <label className="fld" style={{ width: 180 }}>
                        <span>Split Qty</span>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          required
                          value={splitQty}
                          onChange={(e) => setSplitQty(e.target.value)}
                        />
                      </label>
                      <Btn type="submit" busy={busy === "split"}>
                        Split LOT
                      </Btn>
                    </form>
                  )}
                  <h4>LOT BOM Requirements</h4>
                  {!(detail.bom || []).length ? (
                    <p className="muted">No BOM defined for this product.</p>
                  ) : (
                    <div className="tbl-wrap">
                      <table className="tbl">
                        <thead>
                          <tr>
                            <th>Process</th>
                            <th>Material</th>
                            <th>UOM</th>
                            <th className="num">Per Unit</th>
                            <th className="num">Required</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.bom.map((b: any, i: number) => (
                            <tr key={i}>
                              <td>{b.process_name}</td>
                              <td>{b.material_name}</td>
                              <td>{b.uom_name}</td>
                              <td className="num">{qty(b.qty_per_unit)}</td>
                              <td className="num">
                                <b>{qty(b.required_qty)}</b>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {tab === "process" && (
                <>
                  {!(detail.processes || []).length ? (
                    <div>
                      <p className="muted">No process tracking rows initialized for this LOT.</p>
                      {can("planning", "edit") && (
                        <Btn type="button" className="tape" busy={busy === "proc"} onClick={initProcesses}>
                          Load Processes from BOM
                        </Btn>
                      )}
                    </div>
                  ) : (
                    <div className="tbl-wrap">
                      <table className="tbl">
                        <thead>
                          <tr>
                            <th>Seq</th>
                            <th>Process</th>
                            <th>Worker / Jobworker</th>
                            <th className="num">Assigned</th>
                            <th className="num">Completed</th>
                            <th className="num">WIP</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.processes.map((p: any) => (
                            <tr key={p.id}>
                              <td>{p.seq}</td>
                              <td>{p.process_name}</td>
                              <td style={{ minWidth: 180 }}>
                                <Lookup
                                  master="ledger"
                                  value={p.worker_id}
                                  label={p.worker_name}
                                  disabled={!can("planning", "edit")}
                                  onChange={(v) => updateProcess(p, { worker_id: v })}
                                />
                              </td>
                              <td className="num">{qty(p.assigned_qty)}</td>
                              <td className="num">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  max={p.assigned_qty}
                                  style={{ width: 80, textAlign: "right" }}
                                  defaultValue={p.completed_qty}
                                  disabled={!can("planning", "edit")}
                                  onBlur={(e) => {
                                    const val = Number(e.target.value);
                                    if (val !== Number(p.completed_qty)) updateProcess(p, { completed_qty: val });
                                  }}
                                />
                              </td>
                              <td className="num">{qty(p.wip_qty)}</td>
                              <td>
                                <span className="htag">{p.status}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {tab === "qc" && (
                <>
                  {detail.lot.status === "Open" && can("planning", "edit") && (
                    <form className="card" onSubmit={submitQc} style={{ marginBottom: 14 }}>
                      <h4>Record Quality Control Inspection</h4>
                      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                        <label className="fld" style={{ width: 130 }}>
                          <span>Inspected *</span>
                          <input
                            type="number"
                            step="any"
                            min="0.001"
                            required
                            value={qcForm.inspected_qty}
                            onChange={(e) => setQcForm((f) => ({ ...f, inspected_qty: e.target.value }))}
                          />
                        </label>
                        <label className="fld" style={{ width: 130 }}>
                          <span>Passed *</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            required
                            value={qcForm.passed_qty}
                            onChange={(e) => setQcForm((f) => ({ ...f, passed_qty: e.target.value }))}
                          />
                        </label>
                        <label className="fld" style={{ width: 120 }}>
                          <span>Rejected</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={qcForm.rejected_qty}
                            onChange={(e) => setQcForm((f) => ({ ...f, rejected_qty: e.target.value }))}
                          />
                        </label>
                        <label className="fld" style={{ width: 120 }}>
                          <span>Rework</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={qcForm.rework_qty}
                            onChange={(e) => setQcForm((f) => ({ ...f, rework_qty: e.target.value }))}
                          />
                        </label>
                        <label className="fld" style={{ width: 120 }}>
                          <span>Wastage</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={qcForm.wastage_qty}
                            onChange={(e) => setQcForm((f) => ({ ...f, wastage_qty: e.target.value }))}
                          />
                        </label>
                        <label className="fld" style={{ flex: 1, minWidth: 160 }}>
                          <span>Remarks</span>
                          <input
                            value={qcForm.remarks}
                            onChange={(e) => setQcForm((f) => ({ ...f, remarks: e.target.value }))}
                          />
                        </label>
                        <Btn type="submit" className="tape" busy={busy === "qc"}>
                          Save QC
                        </Btn>
                      </div>
                    </form>
                  )}
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th className="num">Inspected</th>
                          <th className="num">Passed</th>
                          <th className="num">Rejected</th>
                          <th className="num">Rework</th>
                          <th className="num">Wastage</th>
                          <th>Status</th>
                          <th>Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detail.qc_records || []).map((q: any) => (
                          <tr key={q.id}>
                            <td>{fdate(q.qc_date)}</td>
                            <td className="num">{qty(q.inspected_qty)}</td>
                            <td className="num">{qty(q.passed_qty)}</td>
                            <td className="num">{qty(q.rejected_qty)}</td>
                            <td className="num">{qty(q.rework_qty)}</td>
                            <td className="num">{qty(q.wastage_qty)}</td>
                            <td>
                              <span className="htag">{q.status}</span>
                            </td>
                            <td>{q.remarks || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {tab === "receipts" && (
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Voucher No</th>
                        <th>Date</th>
                        <th className="num">Qty</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.receipts || []).map((r: any) => (
                        <tr key={r.id}>
                          <td>
                            <b>{r.voucher_no}</b>
                          </td>
                          <td>{fdate(r.voucher_date)}</td>
                          <td className="num">{qty(r.total_qty)}</td>
                          <td>
                            <span className="htag">{r.approval_status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
