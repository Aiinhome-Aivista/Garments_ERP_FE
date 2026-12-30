import React, { useCallback, useEffect, useState } from "react";
import { api, fdate, qty, today } from "../api";
import Icon from "../components/Icons";
import Lookup from "../components/Lookup";
import { Btn, Empty, Skeleton } from "../components/Loaders";
import Pagination from "../components/Pagination";
import { useApp } from "../store";

const EMPTY_ISSUE_LINE = {
  job_material_id: null as number | null,
  material_id: null as number | null,
  material_id__label: "",
  godown_id: null as number | null,
  godown_id__label: "",
  batch_no: "",
  qty: "",
  uom_name: "",
  avail: null as number | null,
  reserved_qty: 0,
  reservations: [] as any[],
  enable_batch: false,
  batches: [] as any[],
};

export default function JobWorkOrder() {
  const { toast, can } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [showCreate, setShowCreate] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportRows, setReportRows] = useState<any[] | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [planDetail, setPlanDetail] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState<any>({
    job_date: today(),
    jobworker_id: null,
    jobworker_id__label: "",
    plan_id: "",
    remarks: "",
  });
  const [fgSelections, setFgSelections] = useState<any[]>([]);
  const [matReqs, setMatReqs] = useState<any[]>([]);

  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [issueDate, setIssueDate] = useState(today());
  const [issueLines, setIssueLines] = useState<any[]>([{ ...EMPTY_ISSUE_LINE }]);
  const [issuing, setIssuing] = useState(false);
  const [savingAction, setSavingAction] = useState("");
  const [receiptForm, setReceiptForm] = useState<any>({
    job_item_id: "",
    product_id: null,
    process_id: null,
    godown_id: null,
    godown_id__label: "",
    qty: "",
    receipt_date: today(),
    batch_no: "",
    enable_batch: false,
    remarks: "",
  });

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    const qs = params.toString() ? `?${params.toString()}` : "";
    api<any[]>(`/job-work${qs}`, { quiet: true })
      .then((res) => {
        setRows(res || []);
        setPage(1);
      })
      .catch(() => setRows([]));
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openNew = async () => {
    setSelectedOrder(null);
    setShowReport(false);
    setForm({
      job_date: today(),
      jobworker_id: null,
      jobworker_id__label: "",
      plan_id: "",
      remarks: "",
    });
    setPlanDetail(null);
    setFgSelections([]);
    setMatReqs([]);
    setShowCreate(true);
    try {
      const p = await api<any[]>("/job-work/plans", { quiet: true });
      setPlans(p || []);
    } catch {
      setPlans([]);
    }
  };

  const rebuildMaterials = (selections: any[], detail: any) => {
    if (!detail) return;
    const nextMats: any[] = [];
    selections.forEach((sel) => {
      if (!sel.selected || !sel.process_id) return;
      const fg = (detail.finished_products || []).find((f: any) => f.product_id === sel.product_id);
      const proc = (fg?.processes || []).find((p: any) => String(p.process_id) === String(sel.process_id));
      if (!proc) return;
      const orderQty = Number(sel.qty || 0);
      const baseQty = Number(proc.base_qty || 1) || 1;
      (proc.materials || []).forEach((m: any) => {
        const reqQty = Number(((Number(m.qty_per_unit || 0) * orderQty) / baseQty).toFixed(3));
        nextMats.push({
          product_id: sel.product_id,
          finished_product_name: sel.item_name,
          process_id: Number(sel.process_id),
          process_name: proc.process_name,
          material_id: m.material_id,
          material_name: m.material_name,
          godown_id: m.godown_id || null,
          godown_id__label: m.godown_name || "",
          required_qty: String(reqQty > 0 ? reqQty : m.qty_per_unit || 0),
          uom_id: m.uom_id,
          uom_name: m.uom_name,
        });
      });
    });
    setMatReqs(nextMats);
  };

  const handlePlanChange = async (planId: string) => {
    setForm((f: any) => ({ ...f, plan_id: planId }));
    setPlanDetail(null);
    setFgSelections([]);
    setMatReqs([]);
    if (!planId) return;
    try {
      const detail = await api<any>(`/job-work/plan-details/${planId}`);
      setPlanDetail(detail);
      const sels = (detail.finished_products || []).map((fg: any) => {
        const firstProc = (fg.processes || [])[0];
        return {
          selected: true,
          product_id: fg.product_id,
          item_name: fg.item_name,
          uom_id: fg.uom_id,
          uom_name: fg.uom_name,
          qty: String(fg.planned_produce_qty || fg.required_qty || 1),
          process_id: firstProc ? String(firstProc.process_id) : "",
          product_process_id: firstProc ? firstProc.product_process_id : null,
          processes: fg.processes || [],
        };
      });
      setFgSelections(sels);
      rebuildMaterials(sels, detail);
    } catch (err: any) {
      toast(err.message || "Failed to load production plan details", "err");
    }
  };

  const updateFgSelection = (idx: number, patch: any) => {
    const next = fgSelections.map((s, i) => {
      if (i !== idx) return s;
      const merged = { ...s, ...patch };
      if ("process_id" in patch) {
        const pr = (s.processes || []).find((p: any) => String(p.process_id) === String(patch.process_id));
        merged.product_process_id = pr ? pr.product_process_id : null;
      }
      return merged;
    });
    setFgSelections(next);
    rebuildMaterials(next, planDetail);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.plan_id) {
      toast("Select a Production Plan.", "err");
      return;
    }
    if (!form.jobworker_id) {
      toast("Select a Job Worker.", "err");
      return;
    }
    const chosenItems = fgSelections.filter((s) => s.selected && s.process_id && Number(s.qty) > 0);
    if (!chosenItems.length) {
      toast("Select at least one finished product and process with positive quantity.", "err");
      return;
    }
    setBusy(true);
    try {
      const created = await api<any>("/job-work", {
        method: "POST",
        body: {
          job_date: form.job_date,
          plan_id: Number(form.plan_id),
          jobworker_id: form.jobworker_id,
          remarks: form.remarks,
          items: chosenItems.map((it) => ({
            product_id: it.product_id,
            process_id: Number(it.process_id),
            product_process_id: it.product_process_id,
            qty: it.qty,
            uom_id: it.uom_id,
          })),
          materials: matReqs
            .filter((m) => m.material_id && Number(m.required_qty) > 0)
            .map((m) => ({
              product_id: m.product_id,
              process_id: m.process_id,
              material_id: m.material_id,
              godown_id: m.godown_id,
              required_qty: m.required_qty,
              uom_id: m.uom_id,
            })),
        },
      });
      toast(`Job Work Order ${created.job_no} created`);
      setShowCreate(false);
      load();
      openOrderDetail(created.id);
    } catch (err: any) {
      toast(err.message || "Failed to create job work order", "err");
    } finally {
      setBusy(false);
    }
  };

  const syncReceiptDefaults = (data: any) => {
    const firstItem = (data.items || []).find((it: any) => Number(it.pending_qty) > 0) || (data.items || [])[0];
    setReceiptForm({
      job_item_id: firstItem ? String(firstItem.id) : "",
      product_id: firstItem ? firstItem.product_id : null,
      process_id: firstItem ? firstItem.process_id : null,
      godown_id: null,
      godown_id__label: "",
      qty: firstItem ? String(Math.max(0, Number(firstItem.pending_qty || firstItem.qty || 1))) : "1",
      receipt_date: today(),
      batch_no: "",
      enable_batch: firstItem ? Boolean(firstItem.enable_batch) : false,
      remarks: "",
    });
  };

  const openOrderDetail = async (id: number) => {
    setShowCreate(false);
    setShowReport(false);
    try {
      const data = await api<any>(`/job-work/${id}`);
      setSelectedOrder(data);
      setIssueDate(today());
      setIssueLines([{ ...EMPTY_ISSUE_LINE }]);
      syncReceiptDefaults(data);
    } catch (err: any) {
      toast(err.message || "Failed to load job work order", "err");
    }
  };

  const updateIssueLine = async (idx: number, patch: any) => {
    const next = issueLines.map((l, i) => (i === idx ? { ...l, ...patch } : l));
    setIssueLines(next);
    const cur = next[idx];
    if (!cur.material_id) return;

    if (cur.godown_id && ("material_id" in patch || "godown_id" in patch)) {
      try {
        const b = await api<{ balance: number; reserved_qty?: number; reservations?: any[] }>(
          `/stock/balance?product_id=${cur.material_id}&godown_id=${cur.godown_id}`,
          { quiet: true }
        );
        let batches: any[] = [];
        if (cur.enable_batch) {
          batches = (await api<any[]>(`/stock/batches?product_id=${cur.material_id}&godown_id=${cur.godown_id}`, { quiet: true })) || [];
        }
        setIssueLines((prev) =>
          prev.map((l, i) =>
            i === idx
              ? { ...l, avail: b.balance, reserved_qty: b.reserved_qty || 0, reservations: b.reservations || [], batches }
              : l
          )
        );
      } catch {
        // ignore
      }
    } else if ("material_id" in patch) {
      try {
        const r = await api<{ reserved_qty?: number; reservations?: any[] }>(
          `/stock/reservations?product_id=${cur.material_id}`,
          { quiet: true }
        );
        setIssueLines((prev) =>
          prev.map((l, i) =>
            i === idx
              ? { ...l, reserved_qty: r.reserved_qty || 0, reservations: r.reservations || [] }
              : l
          )
        );
      } catch {
        // ignore
      }
    }
  };

  const fillPendingIntoIssue = async () => {
    if (!selectedOrder) return;
    const pending = (selectedOrder.materials || []).filter((m: any) => Number(m.pending_qty) > 0);
    if (!pending.length) {
      toast("No pending raw materials left to issue.", "err");
      return;
    }
    const populated = await Promise.all(
      pending.map(async (m: any) => {
        let avail: number | null = null;
        let reserved_qty = 0;
        let reservations: any[] = [];
        let batches: any[] = [];
        try {
          if (m.godown_id) {
            const b = await api<{ balance: number; reserved_qty?: number; reservations?: any[] }>(
              `/stock/balance?product_id=${m.material_id}&godown_id=${m.godown_id}`,
              { quiet: true }
            );
            avail = b.balance;
            reserved_qty = b.reserved_qty || 0;
            reservations = b.reservations || [];
            if (m.enable_batch) {
              batches = (await api<any[]>(`/stock/batches?product_id=${m.material_id}&godown_id=${m.godown_id}`, { quiet: true })) || [];
            }
          } else {
            const r = await api<{ reserved_qty?: number; reservations?: any[] }>(
              `/stock/reservations?product_id=${m.material_id}`,
              { quiet: true }
            );
            reserved_qty = r.reserved_qty || 0;
            reservations = r.reservations || [];
          }
        } catch {
          // ignore
        }
        return {
          job_material_id: m.id,
          material_id: m.material_id,
          material_id__label: m.material_name,
          godown_id: m.godown_id || null,
          godown_id__label: m.godown_name || "",
          batch_no: "",
          qty: String(m.pending_qty),
          uom_name: m.uom_name,
          avail,
          reserved_qty,
          reservations,
          enable_batch: Boolean(m.enable_batch),
          batches,
        };
      })
    );
    setIssueLines(populated);
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const valid = issueLines.filter((l) => l.material_id && l.godown_id && Number(l.qty) > 0);
    if (!valid.length) {
      toast("Select at least one material, godown, and positive quantity.", "err");
      return;
    }
    setIssuing(true);
    try {
      const updated = await api<any>(`/job-work/${selectedOrder.id}/issue`, {
        method: "POST",
        body: {
          issue_date: issueDate,
          items: valid.map((l) => ({
            job_material_id: l.job_material_id || undefined,
            material_id: l.material_id,
            godown_id: l.godown_id,
            batch_no: l.batch_no || undefined,
            qty: l.qty,
          })),
        },
      });
      toast("Raw materials issued to job worker and stock deducted.");
      setSelectedOrder(updated);
      setIssueLines([{ ...EMPTY_ISSUE_LINE }]);
      syncReceiptDefaults(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to issue materials", "err");
    } finally {
      setIssuing(false);
    }
  };

  const handleCompleteReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!receiptForm.product_id || !receiptForm.godown_id || Number(receiptForm.qty) <= 0) {
      toast("Select item, godown, and a positive receipt quantity.", "err");
      return;
    }
    setSavingAction("complete");
    try {
      const updated = await api<any>(`/job-work/${selectedOrder.id}/complete`, {
        method: "POST",
        body: {
          job_item_id: receiptForm.job_item_id ? Number(receiptForm.job_item_id) : undefined,
          product_id: receiptForm.product_id,
          process_id: receiptForm.process_id || undefined,
          godown_id: receiptForm.godown_id,
          qty: receiptForm.qty,
          receipt_date: receiptForm.receipt_date,
          batch_no: receiptForm.batch_no || undefined,
          remarks: receiptForm.remarks || undefined,
        },
      });
      toast("Job work output received into stock.");
      setSelectedOrder(updated);
      syncReceiptDefaults(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to receive job work items", "err");
    } finally {
      setSavingAction("");
    }
  };

  const handleApprove = async () => {
    if (!selectedOrder) return;
    setSavingAction("approve");
    try {
      const updated = await api<any>(`/job-work/${selectedOrder.id}/approve`, { method: "POST" });
      toast(`Job Work Order ${updated.job_no} approved.`);
      setSelectedOrder(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to approve job work order", "err");
    } finally {
      setSavingAction("");
    }
  };

  const openPendingReport = async () => {
    setShowCreate(false);
    setSelectedOrder(null);
    setShowReport(true);
    setReportRows(null);
    try {
      const res = await api<any[]>("/job-work/report");
      setReportRows(res || []);
    } catch {
      setReportRows([]);
    }
  };

  const statusBadge = (s: string) => {
    const label = s || "Open";
    return <span className={"htag " + label}>{label}</span>;
  };

  const perPage = 10;
  const total = rows ? rows.length : 0;
  const paged = rows ? rows.slice((page - 1) * perPage, page * perPage) : [];

  return (
    <>
      <div className="page-head">
        <div className="grow">
          <h1>Job Work Order</h1>
          <p>
            Issue process-wise raw materials to job workers against Production Plans and receive finished output into stock.
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn ghost" onClick={openPendingReport}>
            <Icon name="clipboard" size={16} /> Pending Material Report
          </button>
          {can("planning", "create") && (
            <button type="button" className="btn tape" onClick={openNew}>
              <Icon name="plus" size={17} /> New Job Work Order
            </button>
          )}
        </div>
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <input
          placeholder="Search job order no, plan no, or job worker…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ width: 280 }}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 160 }}>
          <option value="">All Statuses</option>
          <option value="Open">Open</option>
          <option value="Issued">Issued</option>
          <option value="Completed">Completed</option>
          <option value="Approved">Approved</option>
        </select>
      </div>

      <div className="tbl-wrap">
        {!rows ? (
          <Skeleton rows={6} />
        ) : !rows.length ? (
          <Empty icon="clipboard" title="No job work orders yet">
            Create a Job Work Order from an accepted Production Plan.
          </Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Job Order No</th>
                <th>Date</th>
                <th>Plan No</th>
                <th>Job Worker</th>
                <th className="num">Order Qty</th>
                <th className="num">Received</th>
                <th className="num">Mat Issued / Req</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((r) => (
                <tr key={r.id} className="click" onClick={() => openOrderDetail(r.id)}>
                  <td><strong>{r.job_no}</strong></td>
                  <td>{fdate(r.job_date)}</td>
                  <td>{r.plan_no}</td>
                  <td>{r.jobworker_name || "—"}</td>
                  <td className="num">{qty(r.total_order_qty)}</td>
                  <td className="num">{qty(r.total_received_qty)}</td>
                  <td className="num">{qty(r.total_issued_mat)} / {qty(r.total_required_mat)}</td>
                  <td>{statusBadge(r.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rows && rows.length > perPage && (
        <Pagination page={page} total={total} size={perPage} onChange={setPage} itemName="job work orders" />
      )}

      {/* Create Job Work Order Modal */}
      {showCreate && (
        <div
          className="veil center"
          style={{
            position: "fixed",
            inset: 0,
            overflowY: "auto",
            alignItems: "flex-start",
            paddingLeft: 250,
            paddingTop: 24,
            paddingBottom: 180,
          }}
          onClick={() => setShowCreate(false)}
        >
          <div className="modal modal-xl" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "calc(100vw - 280px)", height: "auto", maxHeight: "none", overflow: "visible" }}>
            <div className="modal-head">
              <h2>New Job Work Order</h2>
              <button type="button" className="icon-btn" onClick={() => setShowCreate(false)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="modal-body" style={{ display: "grid", gap: 14 }}>
              <div className="grid3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <label className="fld">
                  <span>Order Date *</span>
                  <input
                    type="date"
                    value={form.job_date}
                    onChange={(e) => setForm({ ...form, job_date: e.target.value })}
                    required
                  />
                </label>
                <div className="fld">
                  <span>Job Worker *</span>
                  <Lookup
                    master="ledger"
                    filter={{ ledger_type: "Jobworker" }}
                    value={form.jobworker_id}
                    label={form.jobworker_id__label}
                    placeholder="Select job worker…"
                    onChange={(v, r) => setForm({ ...form, jobworker_id: v, jobworker_id__label: r?.label || "" })}
                  />
                </div>
                <label className="fld">
                  <span>Production Plan *</span>
                  <select value={form.plan_id} onChange={(e) => handlePlanChange(e.target.value)} required>
                    <option value="">Select production plan…</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.plan_no} ({fdate(p.plan_date)})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {planDetail && (
                <>
                  <div className="card" style={{ padding: 12 }}>
                    <h4 style={{ margin: "0 0 8px" }}>Finished Products &amp; Process</h4>
                    <div className="tbl-wrap">
                      <table className="tbl grid-tbl">
                        <thead>
                          <tr>
                            <th style={{ width: 36 }} />
                            <th>Finished Product</th>
                            <th style={{ minWidth: 200 }}>Process</th>
                            <th className="num" style={{ width: 120 }}>Order Qty</th>
                            <th style={{ width: 80 }}>UOM</th>
                          </tr>
                        </thead>
                        <tbody>
                          {fgSelections.map((fg, idx) => (
                            <tr key={fg.product_id}>
                              <td>
                                <input
                                  type="checkbox"
                                  checked={fg.selected}
                                  onChange={(e) => updateFgSelection(idx, { selected: e.target.checked })}
                                />
                              </td>
                              <td><strong>{fg.item_name}</strong></td>
                              <td>
                                <select
                                  value={fg.process_id}
                                  onChange={(e) => updateFgSelection(idx, { process_id: e.target.value })}
                                  disabled={!fg.selected}
                                >
                                  <option value="">Select process…</option>
                                  {(fg.processes || []).map((pr: any) => (
                                    <option key={pr.product_process_id} value={pr.process_id}>
                                      {pr.process_name}{pr.part_name ? ` (${pr.part_name})` : ""}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  min="0.001"
                                  className="n"
                                  value={fg.qty}
                                  onChange={(e) => updateFgSelection(idx, { qty: e.target.value })}
                                  disabled={!fg.selected}
                                />
                              </td>
                              <td className="muted">{fg.uom_name}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="card" style={{ padding: 12 }}>
                    <h4 style={{ margin: "0 0 8px" }}>
                      Raw Materials Required (Pending Issue on Save)
                    </h4>
                    {!matReqs.length ? (
                      <p className="muted" style={{ margin: 0 }}>
                        No process materials configured for the selected process(es) in Product Master.
                      </p>
                    ) : (
                      <div className="tbl-wrap">
                        <table className="tbl grid-tbl">
                          <thead>
                            <tr>
                              <th>For Item / Process</th>
                              <th>Raw Material</th>
                              <th>Default Godown</th>
                              <th className="num" style={{ width: 120 }}>Required Qty</th>
                              <th style={{ width: 70 }}>UOM</th>
                              <th style={{ width: 40 }} />
                            </tr>
                          </thead>
                          <tbody>
                            {matReqs.map((m, idx) => (
                              <tr key={idx}>
                                <td className="muted">
                                  {m.finished_product_name} · {m.process_name}
                                </td>
                                <td><strong>{m.material_name}</strong></td>
                                <td>{m.godown_id__label || "—"}</td>
                                <td>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    className="n"
                                    value={m.required_qty}
                                    onChange={(e) =>
                                      setMatReqs(
                                        matReqs.map((row, j) => (j === idx ? { ...row, required_qty: e.target.value } : row))
                                      )
                                    }
                                  />
                                </td>
                                <td className="muted">{m.uom_name}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="icon-btn del"
                                    onClick={() => setMatReqs(matReqs.filter((_, j) => j !== idx))}
                                  >
                                    <Icon name="trash" size={14} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}

              <label className="fld">
                <span>Remarks</span>
                <input
                  type="text"
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Optional notes for the job worker…"
                />
              </label>

              <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn ghost" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <Btn type="submit" className="tape" icon="check" busy={busy}>
                  Create Job Work Order
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Job Work Order Detail Modal */}
      {selectedOrder && (
        <div
          className="veil center"
          style={{
            position: "fixed",
            inset: 0,
            overflowY: "auto",
            alignItems: "flex-start",
            paddingLeft: 250,
            paddingTop: 24,
            paddingBottom: 180,
          }}
          onClick={() => setSelectedOrder(null)}
        >
          <div className="modal modal-xl" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "calc(100vw - 280px)", height: "auto", maxHeight: "none", overflow: "visible" }}>
            <div className="modal-head">
              <div style={{ flex: 1 }}>
                <h2 style={{ margin: 0 }}>
                  {selectedOrder.job_no} · {selectedOrder.plan_no}
                </h2>
                <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                  Date: {fdate(selectedOrder.job_date)} · Job Worker: {selectedOrder.jobworker_id__label || "—"}
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                {statusBadge(selectedOrder.status)}
                {selectedOrder.status === "Completed" && can("planning", "approve") && (
                  <Btn type="button" className="tape sm" icon="check" busy={savingAction === "approve"} onClick={handleApprove}>
                    Approve
                  </Btn>
                )}
                <button type="button" className="icon-btn" onClick={() => setSelectedOrder(null)}>
                  <Icon name="x" size={18} />
                </button>
              </div>
            </div>

            <div className="modal-body" style={{ display: "grid", gap: 16 }}>
              {/* Ordered Items & Process */}
              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ margin: "0 0 10px" }}>Ordered Items &amp; Process</h3>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Finished Product</th>
                        <th>Process</th>
                        <th className="num">Ordered Qty</th>
                        <th className="num">Received Qty</th>
                        <th className="num">Pending</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedOrder.items || []).map((it: any) => (
                        <tr key={it.id}>
                          <td><strong>{it.product_name}</strong></td>
                          <td>{it.process_name}</td>
                          <td className="num">{qty(it.qty)} {it.uom_name}</td>
                          <td className="num">{qty(it.received_qty)} {it.uom_name}</td>
                          <td className="num">{qty(it.pending_qty)} {it.uom_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Pending Raw Material Requirements */}
              <div className="card" style={{ padding: 14 }}>
                <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
                  <h3 style={{ margin: 0 }}>Material Requirement Status (Pending vs Issued)</h3>
                  {(selectedOrder.status === "Open" || selectedOrder.status === "Issued") && (
                    <button type="button" className="btn ghost sm" onClick={fillPendingIntoIssue}>
                      <Icon name="arrow-down" size={14} /> Fill Pending to Issue
                    </button>
                  )}
                </div>
                {!(selectedOrder.materials || []).length ? (
                  <p className="muted" style={{ margin: 0 }}>No pre-defined material requirements.</p>
                ) : (
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Raw Material</th>
                          <th>For Process</th>
                          <th>Default Godown</th>
                          <th className="num">Required</th>
                          <th className="num">Issued</th>
                          <th className="num">Pending</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedOrder.materials || []).map((m: any) => (
                          <tr key={m.id}>
                            <td><strong>{m.material_name}</strong></td>
                            <td className="muted">{m.finished_product_name} · {m.process_name}</td>
                            <td>{m.godown_name || "—"}</td>
                            <td className="num">{qty(m.required_qty)} {m.uom_name}</td>
                            <td className="num">{qty(m.issued_qty)} {m.uom_name}</td>
                            <td className="num"><strong>{qty(m.pending_qty)} {m.uom_name}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Issued Raw Materials History */}
              {(selectedOrder.issued_materials || []).length > 0 && (
                <div className="card" style={{ padding: 14 }}>
                  <h3 style={{ margin: "0 0 10px" }}>Issued Raw Materials</h3>
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Voucher No</th>
                          <th>Date</th>
                          <th>Material</th>
                          <th>Godown</th>
                          <th>Batch / Barcode</th>
                          <th className="num">Issued</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedOrder.issued_materials.map((m: any) => (
                          <tr key={m.id}>
                            <td><strong>{m.voucher_no}</strong></td>
                            <td>{fdate(m.issue_date)}</td>
                            <td>{m.material_name}</td>
                            <td>{m.godown_name}</td>
                            <td className="muted">{m.batch_no || m.barcode}</td>
                            <td className="num">{qty(m.qty)} {m.uom_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Issue Raw Materials Form */}
              {(selectedOrder.status === "Open" || selectedOrder.status === "Issued") && can("planning", "create") && (
                <form onSubmit={handleIssueSubmit} className="card" style={{ padding: 14 }}>
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
                    <h3 style={{ margin: 0 }}>Issue Raw Materials</h3>
                    <label className="fld" style={{ width: 170, margin: 0 }}>
                      <span>Issue Date</span>
                      <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required />
                    </label>
                  </div>
                  <div className="tbl-wrap" style={{ overflowX: "auto" }}>
                    <table className="tbl grid-tbl">
                      <thead>
                        <tr>
                          <th style={{ minWidth: 220 }}>Material</th>
                          <th style={{ minWidth: 160 }}>Godown</th>
                          <th style={{ minWidth: 130 }}>Batch</th>
                          <th className="num" style={{ width: 90 }}>Avail</th>
                          <th className="num" style={{ width: 110 }}>Issue Qty</th>
                          <th style={{ width: 44 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {issueLines.map((l, idx) => (
                          <React.Fragment key={idx}>
                            <tr>
                              <td>
                                <Lookup
                                  master="product"
                                  value={l.material_id}
                                  label={l.material_id__label}
                                  placeholder="Select raw material…"
                                  onChange={(v, r) =>
                                    updateIssueLine(idx, {
                                      job_material_id: null,
                                      material_id: v,
                                      material_id__label: r?.label || "",
                                      uom_name: r?.uom_id__label || "",
                                      enable_batch: Boolean(Number(r?.enable_batch)),
                                      batch_no: "",
                                      qty: "",
                                      avail: null,
                                      reserved_qty: 0,
                                      reservations: [],
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <Lookup
                                  master="godown"
                                  value={l.godown_id}
                                  label={l.godown_id__label}
                                  placeholder="Select godown…"
                                  onChange={(v, r) =>
                                    updateIssueLine(idx, { godown_id: v, godown_id__label: r?.label || "", batch_no: "", avail: null })
                                  }
                                />
                              </td>
                              <td>
                                {l.enable_batch ? (
                                  <select
                                    value={l.batch_no}
                                    onChange={(e) => updateIssueLine(idx, { batch_no: e.target.value })}
                                  >
                                    <option value="">Select batch…</option>
                                    {(l.batches || []).map((b: any, bi: number) => (
                                      <option key={bi} value={b.batch_no}>
                                        {b.batch_no} ({qty(b.available_qty)})
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                              <td className="num muted">{l.avail !== null ? `${qty(l.avail)} ${l.uom_name}` : "—"}</td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  min="0.001"
                                  className="n"
                                  value={l.qty}
                                  onChange={(e) => updateIssueLine(idx, { qty: e.target.value })}
                                  placeholder="0"
                                />
                              </td>
                              <td>
                                {issueLines.length > 1 && (
                                  <button
                                    type="button"
                                    className="icon-btn del"
                                    onClick={() => setIssueLines(issueLines.filter((_, j) => j !== idx))}
                                  >
                                    <Icon name="trash" size={16} />
                                  </button>
                                )}
                              </td>
                            </tr>
                            {l.material_id && l.reservations && l.reservations.length > 0 && (
                              <tr>
                                <td colSpan={6} style={{ paddingTop: 4, paddingBottom: 8, borderTop: "none" }}>
                                  <div
                                    style={{
                                      fontSize: 12,
                                      padding: "6px 10px",
                                      background: "#fffbeb",
                                      border: "1px solid #fde68a",
                                      borderRadius: 6,
                                      color: "#92400e",
                                    }}
                                  >
                                    <div style={{ fontWeight: 600, marginBottom: 4 }}>
                                      {qty(l.reserved_qty)} {l.uom_name} is blocked across:
                                    </div>
                                    {l.reservations.map((r: any) => (
                                      <div key={r.plan_id} style={{ lineHeight: 1.5 }}>
                                        <strong>{r.plan_no}</strong> ({r.plan_status}, {r.plan_date}):{" "}
                                        <strong>{qty(r.qty)} {r.uom || l.uom_name}</strong>
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="row" style={{ justifyContent: "space-between", marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setIssueLines([...issueLines, { ...EMPTY_ISSUE_LINE }])}
                    >
                      <Icon name="plus" size={14} /> Add Line
                    </button>
                    <Btn type="submit" className="tape" icon="check" busy={issuing}>
                      Issue Materials
                    </Btn>
                  </div>
                </form>
              )}

              {/* Receive Finished Output into Stock */}
              {(selectedOrder.status === "Open" || selectedOrder.status === "Issued") && can("planning", "create") && (
                <form onSubmit={handleCompleteReceipt} className="card" style={{ padding: 14 }}>
                  <h3 style={{ margin: "0 0 10px" }}>Receive Job Work Output into Stock</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 1fr", gap: 12 }}>
                    <label className="fld">
                      <span>Order Item *</span>
                      <select
                        value={receiptForm.job_item_id}
                        onChange={(e) => {
                          const it = (selectedOrder.items || []).find((x: any) => String(x.id) === e.target.value);
                          setReceiptForm({
                            ...receiptForm,
                            job_item_id: e.target.value,
                            product_id: it ? it.product_id : null,
                            process_id: it ? it.process_id : null,
                            enable_batch: it ? Boolean(it.enable_batch) : false,
                            qty: it ? String(Math.max(0, Number(it.pending_qty || it.qty || 1))) : receiptForm.qty,
                          });
                        }}
                        required
                      >
                        {(selectedOrder.items || []).map((it: any) => (
                          <option key={it.id} value={it.id}>
                            {it.product_name} · {it.process_name} (Pending: {qty(it.pending_qty)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="fld">
                      <span>Godown *</span>
                      <Lookup
                        master="godown"
                        value={receiptForm.godown_id}
                        label={receiptForm.godown_id__label}
                        placeholder="Select godown…"
                        onChange={(v, r) => setReceiptForm({ ...receiptForm, godown_id: v, godown_id__label: r?.label || "" })}
                      />
                    </div>
                    <label className="fld">
                      <span>Receipt Date *</span>
                      <input
                        type="date"
                        value={receiptForm.receipt_date}
                        onChange={(e) => setReceiptForm({ ...receiptForm, receipt_date: e.target.value })}
                        required
                      />
                    </label>
                    <label className="fld">
                      <span>Quantity *</span>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        value={receiptForm.qty}
                        onChange={(e) => setReceiptForm({ ...receiptForm, qty: e.target.value })}
                        required
                      />
                    </label>
                  </div>
                  <div className="row" style={{ justifyContent: "flex-end", marginTop: 10 }}>
                    <Btn type="submit" className="tape" icon="check" busy={savingAction === "complete"}>
                      Receive into Stock
                    </Btn>
                  </div>
                </form>
              )}

              {/* Receipts History */}
              {(selectedOrder.receipts || []).length > 0 && (
                <div className="card" style={{ padding: 14 }}>
                  <h3 style={{ margin: "0 0 10px" }}>Received Output History</h3>
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Voucher No</th>
                          <th>Date</th>
                          <th>Product</th>
                          <th>Process</th>
                          <th>Godown</th>
                          <th>Barcode</th>
                          <th className="num">Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedOrder.receipts.map((rc: any) => (
                          <tr key={rc.id}>
                            <td><strong>{rc.voucher_no}</strong></td>
                            <td>{fdate(rc.receipt_date)}</td>
                            <td>{rc.product_name}</td>
                            <td>{rc.process_name || "—"}</td>
                            <td>{rc.godown_name}</td>
                            <td className="muted">{rc.barcode}</td>
                            <td className="num">{qty(rc.qty)} {rc.uom_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pending Material Report Modal */}
      {showReport && (
        <div
          className="veil center"
          style={{
            position: "fixed",
            inset: 0,
            overflowY: "auto",
            alignItems: "flex-start",
            paddingLeft: 250,
            paddingTop: 24,
            paddingBottom: 180,
          }}
          onClick={() => setShowReport(false)}
        >
          <div className="modal modal-xl" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "calc(100vw - 280px)", height: "auto", maxHeight: "none", overflow: "visible" }}>
            <div className="modal-head">
              <h2>Job Work Pending Material Report</h2>
              <button type="button" className="icon-btn" onClick={() => setShowReport(false)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="modal-body">
              {!reportRows ? (
                <Skeleton rows={5} />
              ) : !reportRows.length ? (
                <Empty icon="clipboard" title="No job work material requirements">
                  Create a Job Work Order to see material requirements.
                </Empty>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Job Order</th>
                        <th>Plan</th>
                        <th>Job Worker</th>
                        <th>Item / Process</th>
                        <th>Raw Material</th>
                        <th className="num">Required</th>
                        <th className="num">Issued</th>
                        <th className="num">Pending</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportRows.map((r, idx) => (
                        <tr key={idx}>
                          <td><strong>{r.job_no}</strong></td>
                          <td>{r.plan_no}</td>
                          <td>{r.jobworker_name || "—"}</td>
                          <td className="muted">{r.finished_product_name} · {r.process_name}</td>
                          <td>{r.material_name}</td>
                          <td className="num">{qty(r.required_qty)} {r.uom_name}</td>
                          <td className="num">{qty(r.issued_qty)} {r.uom_name}</td>
                          <td className="num"><strong>{qty(r.pending_qty)} {r.uom_name}</strong></td>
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

