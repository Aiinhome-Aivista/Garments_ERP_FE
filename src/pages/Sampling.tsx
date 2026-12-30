import React, { useCallback, useEffect, useState } from "react";
import { api, fdate, qty, today } from "../api";
import Icon from "../components/Icons";
import Lookup from "../components/Lookup";
import { Btn, Empty, Skeleton } from "../components/Loaders";
import Pagination from "../components/Pagination";
import { useApp } from "../store";

const EMPTY_ISSUE_LINE = {
  material_id: null,
  material_id__label: "",
  godown_id: null,
  godown_id__label: "",
  batch_no: "",
  qty: "",
  uom_name: "",
  avail: null,
  reserved_qty: 0,
  reservations: [] as any[],
  enable_batch: false,
  batches: [] as any[],
};

export default function Sampling() {
  const { toast, can } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedSample, setSelectedSample] = useState<any | null>(null);
  const [issueDate, setIssueDate] = useState(today());
  const [issueLines, setIssueLines] = useState<any[]>([{ ...EMPTY_ISSUE_LINE }]);
  const [issuing, setIssuing] = useState(false);
  const [consumeEdits, setConsumeEdits] = useState<Record<number, string>>({});
  const [returnEdits, setReturnEdits] = useState<Record<number, string>>({});
  const [savingAction, setSavingAction] = useState("");
  const [receiptForm, setReceiptForm] = useState<any>({
    product_id: null,
    product_id__label: "",
    godown_id: null,
    godown_id__label: "",
    qty: "",
    receipt_date: today(),
    batch_no: "",
    enable_batch: false,
    remarks: "",
  });
  const [form, setForm] = useState<any>({
    sample_date: today(),
    sample_name: "",
    designer_id: null,
    designer_id__label: "",
    target_qty: "1",
    uom_id: null,
    uom_id__label: "",
    remarks: "",
  });

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    const qs = params.toString() ? `?${params.toString()}` : "";
    api<any[]>(`/sampling${qs}`, { quiet: true })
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

  const openNew = () => {
    setForm({
      sample_date: today(),
      sample_name: "",
      designer_id: null,
      designer_id__label: "",
      target_qty: "1",
      uom_id: null,
      uom_id__label: "",
      remarks: "",
    });
    setShowCreate(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.sample_name.trim()) {
      toast("Sample Name / Description is required.", "err");
      return;
    }
    setBusy(true);
    try {
      const created = await api<any>("/sampling", {
        method: "POST",
        body: {
          sample_date: form.sample_date,
          sample_name: form.sample_name.trim(),
          designer_id: form.designer_id,
          target_qty: form.target_qty,
          uom_id: form.uom_id,
          remarks: form.remarks,
        },
      });
      toast(`Sample Order ${created.sample_no} created`);
      setShowCreate(false);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to create sample order", "err");
    } finally {
      setBusy(false);
    }
  };

  const openSampleDetail = async (id: number) => {
    try {
      const data = await api<any>(`/sampling/${id}`);
      setSelectedSample(data);
      const cMap: Record<number, string> = {};
      (data.issued_materials || []).forEach((m: any) => {
        cMap[m.id] = String(m.consumed_qty ?? 0);
      });
      setConsumeEdits(cMap);
      setReturnEdits({});
      setIssueDate(today());
      setReceiptForm({
        product_id: null,
        product_id__label: "",
        godown_id: null,
        godown_id__label: "",
        qty: String(Math.max(0, Number(data.target_qty || 0) - Number(data.received_qty || 0)) || 1),
        receipt_date: today(),
        batch_no: "",
        enable_batch: false,
        remarks: "",
      });
      setIssueLines([{ ...EMPTY_ISSUE_LINE }]);
    } catch (err: any) {
      toast(err.message || "Failed to load sample order", "err");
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

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSample) return;
    const valid = issueLines.filter((l) => l.material_id && l.godown_id && Number(l.qty) > 0);
    if (!valid.length) {
      toast("Select at least one material, godown, and positive quantity.", "err");
      return;
    }
    setIssuing(true);
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/issue`, {
        method: "POST",
        body: {
          issue_date: issueDate,
          items: valid.map((l) => ({
            material_id: l.material_id,
            godown_id: l.godown_id,
            batch_no: l.batch_no || undefined,
            qty: l.qty,
          })),
        },
      });
      toast("Raw materials issued and stock deducted.");
      setSelectedSample(updated);
      const cMap: Record<number, string> = {};
      (updated.issued_materials || []).forEach((m: any) => {
        cMap[m.id] = String(m.consumed_qty ?? 0);
      });
      setConsumeEdits(cMap);
      setIssueLines([{ ...EMPTY_ISSUE_LINE }]);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to issue materials", "err");
    } finally {
      setIssuing(false);
    }
  };

  const handleSaveConsumption = async () => {
    if (!selectedSample) return;
    const items = (selectedSample.issued_materials || []).map((m: any) => ({
      issue_id: m.id,
      consumed_qty: consumeEdits[m.id] ?? m.consumed_qty ?? 0,
    }));
    if (!items.length) return;
    setSavingAction("consume");
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/consume`, {
        method: "POST",
        body: { items },
      });
      toast("Material consumption updated.");
      setSelectedSample(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to save consumption", "err");
    } finally {
      setSavingAction("");
    }
  };

  const handleReturnMaterials = async () => {
    if (!selectedSample) return;
    const items = Object.entries(returnEdits)
      .filter(([, q]) => Number(q) > 0)
      .map(([issueId, q]) => ({ issue_id: Number(issueId), qty: q }));
    if (!items.length) {
      toast("Enter a positive return quantity on at least one issued line.", "err");
      return;
    }
    setSavingAction("return");
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/return`, {
        method: "POST",
        body: { return_date: today(), items },
      });
      toast("Unused materials returned to stock.");
      setSelectedSample(updated);
      setReturnEdits({});
      load();
    } catch (err: any) {
      toast(err.message || "Failed to return materials", "err");
    } finally {
      setSavingAction("");
    }
  };

  const handleCompleteSample = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSample) return;
    if (!receiptForm.product_id || !receiptForm.godown_id || Number(receiptForm.qty) <= 0) {
      toast("Select product, godown, and a positive receipt quantity.", "err");
      return;
    }
    setSavingAction("complete");
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/complete`, {
        method: "POST",
        body: {
          product_id: receiptForm.product_id,
          godown_id: receiptForm.godown_id,
          qty: receiptForm.qty,
          receipt_date: receiptForm.receipt_date,
          batch_no: receiptForm.batch_no || undefined,
          remarks: receiptForm.remarks || undefined,
        },
      });
      toast("Sample completed and received into Finished Goods stock.");
      setSelectedSample(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to complete sample", "err");
    } finally {
      setSavingAction("");
    }
  };

  const [designNoInput, setDesignNoInput] = useState("");

  const handleApproveSample = async () => {
    if (!selectedSample) return;
    setSavingAction("approve");
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/approve`, { method: "POST" });
      toast(`Sample ${updated.sample_no} approved.`);
      setSelectedSample(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to approve sample", "err");
    } finally {
      setSavingAction("");
    }
  };

  const handleAssignDesignNo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSample) return;
    const dn = designNoInput.trim();
    if (!dn) {
      toast("Design Number is required", "err");
      return;
    }
    setSavingAction("design_no");
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/design-no`, {
        method: "POST",
        body: { design_no: dn },
      });
      toast(`Design Number ${updated.design_no} assigned to ${updated.sample_no}.`);
      setDesignNoInput("");
      setSelectedSample(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to assign Design Number", "err");
    } finally {
      setSavingAction("");
    }
  };

  const handleCreateFinishedProduct = async () => {
    if (!selectedSample) return;
    setSavingAction("create_product");
    try {
      const updated = await api<any>(`/sampling/${selectedSample.id}/create-product`, {
        method: "POST",
        body: {},
      });
      toast(`Finished Product ${updated.finished_product_name} (#${updated.finished_product_id}) created.`);
      setSelectedSample(updated);
      load();
    } catch (err: any) {
      toast(err.message || "Failed to create Finished Product", "err");
    } finally {
      setSavingAction("");
    }
  };

  useEffect(() => {
    if (!selectedSample) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selectedSample]);

  return (
    <>
      <div className="page-head">
        <div className="grow">
          <h1>Sampling Orders</h1>
          <p>Create sample orders without a Design Number or BOM. Design Number is assigned after sample approval.</p>
        </div>
        {can("planning", "create") && (
          <button type="button" className="btn tape" onClick={openNew}>
            <Icon name="plus" size={17} />
            New Sample Order
          </button>
        )}
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <input
          placeholder="Search sample no, name, or designer…"
          style={{ width: 280 }}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 160 }}>
          <option value="">All Statuses</option>
          <option value="Open">Open</option>
          <option value="Issued">Issued</option>
          <option value="Completed">Completed</option>
          <option value="Received">Received</option>
          <option value="Approved">Approved</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      <div className="tbl-wrap">
        {rows === null ? (
          <Skeleton rows={6} />
        ) : !rows.length ? (
          <Empty icon="shirt" title="No sample orders yet">
            Click "New Sample Order" to create one without a Design Number or BOM.
          </Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Sample No</th>
                <th>Date</th>
                <th>Sample Name</th>
                <th>Designer / Fabricator</th>
                <th className="num">Target Qty</th>
                <th>UOM</th>
                <th>Design No</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice((page - 1) * 10, page * 10).map((r) => (
                <tr key={r.id} className="click" onClick={() => openSampleDetail(r.id)}>
                  <td>
                    <b>{r.sample_no}</b>
                  </td>
                  <td>{fdate(r.sample_date)}</td>
                  <td>
                    <b>{r.sample_name}</b>
                    {r.remarks && <div className="muted" style={{ fontSize: 12 }}>{r.remarks}</div>}
                  </td>
                  <td>{r.designer_name || "—"}</td>
                  <td className="num">{qty(r.target_qty)}</td>
                  <td className="muted">{r.uom_name || "—"}</td>
                  <td className="muted">{r.design_no || "Pending approval"}</td>
                  <td>
                    <span className={"htag " + r.status}>{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rows && rows.length > 10 && (
        <Pagination page={page} total={rows.length} size={10} onChange={setPage} itemName="sample orders" />
      )}

      {selectedSample && (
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
        >
          <div className="modal modal-xl" style={{ maxWidth: "calc(100vw - 280px)", height: "auto", maxHeight: "none", overflow: "visible" }}>
            <div className="modal-head">
              <Icon name="shirt" size={22} />
              <h2>
                {selectedSample.sample_no} · {selectedSample.sample_name}
              </h2>
              <span className={"htag " + selectedSample.status}>{selectedSample.status}</span>
              <button type="button" className="icon-btn" onClick={() => setSelectedSample(null)}>
                <Icon name="x" />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Date: <b>{fdate(selectedSample.sample_date)}</b> · Designer:{" "}
                <b>{selectedSample.designer_id__label || "—"}</b> · Target:{" "}
                <b>
                  {qty(selectedSample.target_qty)} {selectedSample.uom_id__label || ""}
                </b>
                {selectedSample.status === "Approved" && (
                  <>
                    {" "}· Approved by: <b>{selectedSample.approved_by_name || "Admin"}</b> (
                    {fdate(selectedSample.approved_at)})
                    {selectedSample.design_no && (
                      <>
                        {" "}· Design No: <b>{selectedSample.design_no}</b>
                      </>
                    )}
                    {selectedSample.finished_product_id && (
                      <>
                        {" "}· Finished Product: <b>{selectedSample.finished_product_name}</b> (ID:{" "}
                        <b>#{selectedSample.finished_product_id}</b>)
                      </>
                    )}
                  </>
                )}
              </p>

              {selectedSample.status === "Completed" && can("planning", "approve") && (
                <div className="row" style={{ justifyContent: "flex-end", marginBottom: 12 }}>
                  <Btn type="button" className="tape" icon="check" busy={savingAction === "approve"} onClick={handleApproveSample}>
                    Approve Sample
                  </Btn>
                </div>
              )}

              {selectedSample.status === "Approved" && can("planning", "edit") && (
                <form className="row" onSubmit={handleAssignDesignNo} style={{ gap: 8, marginBottom: 12, alignItems: "center" }}>
                  <input
                    className="inp"
                    style={{ maxWidth: 240 }}
                    placeholder={selectedSample.design_no ? `Current: ${selectedSample.design_no}` : "Enter Design Number"}
                    maxLength={80}
                    value={designNoInput}
                    onChange={(e) => setDesignNoInput(e.target.value)}
                  />
                  <Btn type="submit" className="tape" icon="check" busy={savingAction === "design_no"}>
                    {selectedSample.design_no ? "Update Design No" : "Assign Design No"}
                  </Btn>
                  {selectedSample.design_no && !selectedSample.finished_product_id && (
                    <Btn
                      type="button"
                      className="tape"
                      icon="plus"
                      busy={savingAction === "create_product"}
                      onClick={handleCreateFinishedProduct}
                    >
                      Create Finished Product
                    </Btn>
                  )}
                </form>
              )}

              <h3>Issued Raw Materials (Consumption &amp; Returns)</h3>
              <div className="tbl-wrap" style={{ marginBottom: 12 }}>
                {!(selectedSample.issued_materials || []).length ? (
                  <p className="muted" style={{ padding: "8px 0" }}>
                    No raw materials issued yet.
                  </p>
                ) : (
                  <>
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Voucher No</th>
                          <th>Material</th>
                          <th>Godown</th>
                          <th>Batch / Barcode</th>
                          <th className="num">Issued</th>
                          <th className="num" style={{ width: 105 }}>Consumed</th>
                          <th className="num">Returned</th>
                          <th className="num">Balance</th>
                          <th className="num" style={{ width: 105 }}>Return Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSample.issued_materials.map((m: any) => (
                          <tr key={m.id}>
                            <td><b>{m.voucher_no}</b></td>
                            <td>{m.material_name}</td>
                            <td>{m.godown_name}</td>
                            <td className="muted">{m.batch_no || m.barcode}</td>
                            <td className="num"><b>{qty(m.qty)}</b> {m.uom_name}</td>
                            <td className="num">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                className="n"
                                style={{ width: 85 }}
                                value={consumeEdits[m.id] ?? String(m.consumed_qty ?? 0)}
                                onChange={(e) => setConsumeEdits({ ...consumeEdits, [m.id]: e.target.value })}
                              />
                            </td>
                            <td className="num">{qty(m.returned_qty)}</td>
                            <td className="num"><b>{qty(m.balance_qty)}</b></td>
                            <td className="num">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                className="n"
                                style={{ width: 85 }}
                                placeholder="0"
                                value={returnEdits[m.id] ?? ""}
                                onChange={(e) => setReturnEdits({ ...returnEdits, [m.id]: e.target.value })}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                      <Btn type="button" className="ghost sm" busy={savingAction === "consume"} onClick={handleSaveConsumption}>
                        Save Consumption
                      </Btn>
                      <Btn type="button" className="tape sm" busy={savingAction === "return"} onClick={handleReturnMaterials}>
                        Return Unused to Stock
                      </Btn>
                    </div>
                  </>
                )}
              </div>

              {(selectedSample.receipts || []).length > 0 && (
                <>
                  <h3>Finished Sample Receipt</h3>
                  <div className="tbl-wrap" style={{ marginBottom: 16 }}>
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Receipt Voucher</th>
                          <th>Date</th>
                          <th>Product</th>
                          <th>Godown</th>
                          <th>Batch / Barcode</th>
                          <th className="num">Received Qty</th>
                          <th>UOM</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSample.receipts.map((rc: any) => (
                          <tr key={rc.id}>
                            <td><b>{rc.voucher_no}</b></td>
                            <td>{fdate(rc.receipt_date)}</td>
                            <td>{rc.product_name}</td>
                            <td>{rc.godown_name}</td>
                            <td className="muted">{rc.batch_no || rc.barcode}</td>
                            <td className="num"><b>{qty(rc.qty)}</b></td>
                            <td className="muted">{rc.uom_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {(selectedSample.status === "Open" || selectedSample.status === "Issued") && can("planning", "create") && (
                <form onSubmit={handleCompleteSample} className="card" style={{ padding: 14, marginBottom: 16 }}>
                  <h3 style={{ marginTop: 0 }}>Complete &amp; Receive Sample into Stock</h3>
                  <div className="grid">
                    <label className="fld">
                      <span>Product <span className="req">*</span></span>
                      <Lookup
                        master="product"
                        value={receiptForm.product_id}
                        label={receiptForm.product_id__label}
                        placeholder="Select finished sample item…"
                        onChange={(v, r) =>
                          setReceiptForm({
                            ...receiptForm,
                            product_id: v,
                            product_id__label: r?.label || "",
                            enable_batch: Boolean(Number(r?.enable_batch)),
                          })
                        }
                      />
                    </label>
                    <label className="fld">
                      <span>Godown <span className="req">*</span></span>
                      <Lookup
                        master="godown"
                        value={receiptForm.godown_id}
                        label={receiptForm.godown_id__label}
                        placeholder="Select godown…"
                        onChange={(v, r) => setReceiptForm({ ...receiptForm, godown_id: v, godown_id__label: r?.label || "" })}
                      />
                    </label>
                    <label className="fld">
                      <span>Receipt Date <span className="req">*</span></span>
                      <input
                        type="date"
                        value={receiptForm.receipt_date}
                        onChange={(e) => setReceiptForm({ ...receiptForm, receipt_date: e.target.value })}
                        required
                      />
                    </label>
                    <label className="fld">
                      <span>Quantity <span className="req">*</span></span>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        value={receiptForm.qty}
                        onChange={(e) => setReceiptForm({ ...receiptForm, qty: e.target.value })}
                        required
                      />
                    </label>
                    <label className="fld">
                      <span>UOM</span>
                      <input value={selectedSample.uom_id__label || ""} readOnly />
                    </label>
                    {receiptForm.enable_batch && (
                      <label className="fld">
                        <span>Batch No <span className="req">*</span></span>
                        <input
                          value={receiptForm.batch_no}
                          onChange={(e) => setReceiptForm({ ...receiptForm, batch_no: e.target.value })}
                          placeholder="Enter batch no"
                          required
                        />
                      </label>
                    )}
                  </div>
                  <div className="row" style={{ justifyContent: "flex-end", marginTop: 10 }}>
                    <Btn type="submit" className="tape" icon="check" busy={savingAction === "complete"}>
                      Complete &amp; Receive Sample
                    </Btn>
                  </div>
                </form>
              )}

              {(selectedSample.returned_materials || []).length > 0 && (
                <>
                  <h3>Returned Materials History</h3>
                  <div className="tbl-wrap" style={{ marginBottom: 16 }}>
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Return Voucher</th>
                          <th>Date</th>
                          <th>Material</th>
                          <th>Godown</th>
                          <th className="num">Returned Qty</th>
                          <th>UOM</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSample.returned_materials.map((rm: any) => (
                          <tr key={rm.id}>
                            <td><b>{rm.voucher_no}</b></td>
                            <td>{fdate(rm.return_date)}</td>
                            <td>{rm.material_name}</td>
                            <td>{rm.godown_name}</td>
                            <td className="num"><b>{qty(rm.qty)}</b></td>
                            <td className="muted">{rm.uom_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {(selectedSample.status === "Open" || selectedSample.status === "Issued") && can("planning", "create") && (
                <form onSubmit={handleIssueSubmit} className="card" style={{ padding: 14, width: "100%", maxWidth: "100%", minWidth: 0, overflow: "hidden", boxSizing: "border-box" }}>
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
                    <h3 style={{ margin: 0 }}>Issue Raw Materials</h3>
                    <label className="fld" style={{ width: 170, margin: 0 }}>
                      <span>Issue Date</span>
                      <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required />
                    </label>
                  </div>
                  <div className="tbl-wrap" style={{ overflowX: "auto", maxWidth: "100%" }}>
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
                                        <strong>
                                          {qty(r.qty)} {r.uom || l.uom_name}
                                        </strong>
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
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="veil center">
          <div className="modal">
            <div className="modal-head">
              <Icon name="shirt" size={22} />
              <h2>New Sample Order</h2>
              <button type="button" className="icon-btn" onClick={() => setShowCreate(false)}>
                <Icon name="x" />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body">
                <div className="grid">
                  <label className="fld">
                    <span>
                      Sample Name / Description <span className="req">*</span>
                    </span>
                    <input
                      value={form.sample_name}
                      onChange={(e) => setForm({ ...form, sample_name: e.target.value })}
                      placeholder="e.g. Summer Linen Kurti Sample"
                      required
                    />
                  </label>
                  <label className="fld">
                    <span>
                      Sample Date <span className="req">*</span>
                    </span>
                    <input
                      type="date"
                      value={form.sample_date}
                      onChange={(e) => setForm({ ...form, sample_date: e.target.value })}
                      required
                    />
                  </label>
                  <label className="fld">
                    <span>Designer / Fabricator</span>
                    <Lookup
                      master="ledger"
                      filter={{ ledger_type: "Jobworker" }}
                      value={form.designer_id}
                      label={form.designer_id__label}
                      placeholder="Select designer / jobworker…"
                      onChange={(v, r) => setForm({ ...form, designer_id: v, designer_id__label: r?.label || "" })}
                    />
                  </label>
                  <label className="fld">
                    <span>
                      Target Qty <span className="req">*</span>
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0.001"
                      value={form.target_qty}
                      onChange={(e) => setForm({ ...form, target_qty: e.target.value })}
                      required
                    />
                  </label>
                  <label className="fld">
                    <span>UOM</span>
                    <Lookup
                      master="uom"
                      value={form.uom_id}
                      label={form.uom_id__label}
                      placeholder="Default main UOM"
                      onChange={(v, r) => setForm({ ...form, uom_id: v, uom_id__label: r?.label || "" })}
                    />
                  </label>
                  <label className="fld full">
                    <span>Remarks</span>
                    <input
                      value={form.remarks}
                      onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                      placeholder="Optional notes (no Design No or BOM required)"
                    />
                  </label>
                </div>
              </div>
              <div className="modal-foot" style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "12px 20px", borderTop: "1px solid var(--line-soft)" }}>
                <button type="button" className="btn ghost" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <Btn type="submit" className="tape" icon="check" busy={busy}>
                  Create Sample Order
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
