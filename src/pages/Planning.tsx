import React, { useCallback, useEffect, useState } from "react";
import { api, fdate, qty } from "../api";
import Icon from "../components/Icons";
import { Btn, Empty, Skeleton } from "../components/Loaders";
import { useApp } from "../store";

type ColDef = [string, string, (number | boolean)?, ((val: any, row?: any) => React.ReactNode)?];

const T = ({ rows, cols }: { rows: any[]; cols: ColDef[] }) => (
  <div className="tbl-wrap">
    <table className="tbl">
      <thead>
        <tr>
          {cols.map(([, l, num]) => (
            <th key={l} className={num ? "num" : ""}>
              {l}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {cols.map(([k, l, num, fmt]) => (
              <td key={l} className={num ? "num" : ""}>
                {fmt ? fmt(r[k], r) : num ? qty(r[k]) : r[k]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function Planning() {
  const { toast, can } = useApp();
  const [orders, setOrders] = useState<any[] | null>(null);
  const [orderTotal, setOrderTotal] = useState(0);
  const [orderPage, setOrderPage] = useState(1);
  const [fCustomer, setFCustomer] = useState("");
  const [fOrderType, setFOrderType] = useState("");
  const [fDateFrom, setFDateFrom] = useState("");
  const [fDateTo, setFDateTo] = useState("");
  const [fOrderNo, setFOrderNo] = useState("");
  const [expandedOrders, setExpandedOrders] = useState<Record<number, boolean>>({});
  const [sel, setSel] = useState<number[]>([]);
  const [selItems, setSelItems] = useState<number[]>([]);
  const [planQtys, setPlanQtys] = useState<Record<number, string>>({});
  const [fgOverrides, setFgOverrides] = useState<Record<number, string>>({});
  const [matOverrides, setMatOverrides] = useState<Record<number, string>>({});
  const [idemKey, setIdemKey] = useState<string>("");
  const [res, setRes] = useState<any | null>(null);
  const [plans, setPlans] = useState<any[] | null>(null);
  const [planStatus, setPlanStatus] = useState("");
  const [completingPlanId, setCompletingPlanId] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const [remarks, setRemarks] = useState("");
  const [view, setView] = useState<any | null>(null);
  const [lotModal, setLotModal] = useState<any | null>(null);
  const [lotBusy, setLotBusy] = useState("");
  const [consumeForm, setConsumeForm] = useState({ issue_item_id: "", consumed_qty: "", remarks: "" });
  const [returnForm, setReturnForm] = useState({ issue_item_id: "", qty: "", remarks: "" });
  const [lossForm, setLossForm] = useState({ rejected_qty: "0", wastage_qty: "0" });

  const openLotMaterials = async (lotId: number) => {
    setLotBusy("load");
    try {
      const data = await api<any>(`/planning/lots/${lotId}/materials`);
      setLotModal(data);
      setLossForm({
        rejected_qty: String(data.lot?.rejected_qty ?? 0),
        wastage_qty: String(data.lot?.wastage_qty ?? 0),
      });
      const firstOpen = (data.issued || []).find((i: any) => i.remaining_qty > 0);
      const firstId = firstOpen ? String(firstOpen.issue_item_id) : "";
      setConsumeForm({ issue_item_id: firstId, consumed_qty: "", remarks: "" });
      setReturnForm({ issue_item_id: firstId, qty: "", remarks: "" });
    } catch (e: any) {
      toast(e.message || "Failed to load LOT materials", "err");
    } finally {
      setLotBusy("");
    }
  };

  const submitConsume = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lotModal?.lot?.id) return;
    setLotBusy("consume");
    try {
      await api(`/planning/lots/${lotModal.lot.id}/consume`, {
        method: "POST",
        body: {
          issue_item_id: Number(consumeForm.issue_item_id),
          consumed_qty: Number(consumeForm.consumed_qty),
          remarks: consumeForm.remarks,
        },
      });
      toast("Consumption recorded");
      await openLotMaterials(lotModal.lot.id);
      api<any[]>("/planning").then(setPlans).catch(() => {});
      if (view?.id) api<any>(`/planning/${view.id}`).then(setView).catch(() => {});
    } catch (err: any) {
      toast(err.message || "Failed to record consumption", "err");
    } finally {
      setLotBusy("");
    }
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lotModal?.lot?.id) return;
    setLotBusy("return");
    try {
      await api(`/planning/lots/${lotModal.lot.id}/return`, {
        method: "POST",
        body: {
          issue_item_id: Number(returnForm.issue_item_id),
          qty: Number(returnForm.qty),
          remarks: returnForm.remarks,
        },
      });
      toast("Unused material returned");
      await openLotMaterials(lotModal.lot.id);
      api<any[]>("/planning").then(setPlans).catch(() => {});
      if (view?.id) api<any>(`/planning/${view.id}`).then(setView).catch(() => {});
    } catch (err: any) {
      toast(err.message || "Failed to return material", "err");
    } finally {
      setLotBusy("");
    }
  };

  const submitLoss = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lotModal?.lot?.id) return;
    setLotBusy("loss");
    try {
      await api(`/planning/lots/${lotModal.lot.id}/production-loss`, {
        method: "POST",
        body: {
          rejected_qty: Number(lossForm.rejected_qty || 0),
          wastage_qty: Number(lossForm.wastage_qty || 0),
        },
      });
      toast("Production loss quantities updated");
      api<any[]>("/planning").then(setPlans).catch(() => {});
      await openLotMaterials(lotModal.lot.id);
      if (view?.id) api<any>(`/planning/${view.id}`).then(setView).catch(() => {});
    } catch (err: any) {
      toast(err.message || "Failed to update loss quantities", "err");
    } finally {
      setLotBusy("");
    }
  };

  const cancelLot = async (lotId: number, lotNo: string) => {
    if (!confirm(`Cancel LOT ${lotNo}? Cancelled LOTs cannot accept new issues, receipts, consumption, or returns.`)) return;
    setLotBusy(`cancel_${lotId}`);
    try {
      await api(`/planning/lots/${lotId}/cancel`, { method: "POST" });
      toast(`LOT ${lotNo} cancelled`);
      api<any[]>("/planning").then(setPlans).catch(() => {});
      if (lotModal?.lot?.id === lotId) await openLotMaterials(lotId);
      if (view?.id) api<any>(`/planning/${view.id}`).then(setView).catch(() => {});
    } catch (err: any) {
      toast(err.message || "Failed to cancel LOT", "err");
    } finally {
      setLotBusy("");
    }
  };

  const reverseReturn = async (rid: number) => {
    if (!lotModal?.lot?.id) return;
    if (!confirm("Reverse this material return? Stock ledger and reservations will be updated.")) return;
    setLotBusy(`rev_${rid}`);
    try {
      await api(`/planning/lots/${lotModal.lot.id}/return/${rid}`, { method: "DELETE" });
      toast("Material return reversed");
      await openLotMaterials(lotModal.lot.id);
      api<any[]>("/planning").then(setPlans).catch(() => {});
      if (view?.id) api<any>(`/planning/${view.id}`).then(setView).catch(() => {});
    } catch (err: any) {
      toast(err.message || "Failed to reverse return", "err");
    } finally {
      setLotBusy("");
    }
  };

  const filteredPlans = plans?.filter(p => !planStatus || p.status === planStatus) || null;
  const canReconcileMaterials = lotModal?.lot.plan_status === "Accepted"
    && ["Open", "Completed"].includes(lotModal.lot.status)
    && (lotModal.issued || []).some((item: any) => item.remaining_qty > 0);

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (fCustomer.trim()) params.set("customer", fCustomer.trim());
    if (fOrderType) params.set("order_type", fOrderType);
    if (fDateFrom) params.set("date_from", fDateFrom);
    if (fDateTo) params.set("date_to", fDateTo);
    if (fOrderNo.trim()) params.set("order_no", fOrderNo.trim());
    params.set("page", String(orderPage));
    params.set("page_size", "20");
    api<any>(`/planning/open-orders?${params.toString()}`).then((r) => {
      if (Array.isArray(r)) {
        setOrders(r);
        setOrderTotal(r.length);
      } else {
        setOrders(r.rows || []);
        setOrderTotal(r.total || 0);
      }
    });
    api<any[]>("/planning").then(setPlans);
  }, [fCustomer, fOrderType, fDateFrom, fDateTo, fOrderNo, orderPage]);

  useEffect(load, [load]);

  const toggleOrder = (o: any) => {
    setRes(null);
    const eligibleIds = (o.items || []).filter((it: any) => it.balance_qty > 0).map((it: any) => it.order_item_id);
    const allSelected = eligibleIds.length > 0 && eligibleIds.every((id: number) => selItems.includes(id));
    if (allSelected) {
      setSel((s) => s.filter((x) => x !== o.id));
      setSelItems((si) => si.filter((id) => !eligibleIds.includes(id)));
    } else {
      setSel((s) => (s.includes(o.id) ? s : [...s, o.id]));
      setSelItems((si) => Array.from(new Set([...si, ...eligibleIds])));
      setPlanQtys((pq) => {
        const next = { ...pq };
        for (const it of o.items || []) {
          if (it.balance_qty > 0 && next[it.order_item_id] === undefined) {
            next[it.order_item_id] = String(it.balance_qty);
          }
        }
        return next;
      });
    }
  };

  const toggleItem = (o: any, itemId: number) => {
    setRes(null);
    const itObj = (o.items || []).find((it: any) => it.order_item_id === itemId);
    setSelItems((si) => {
      const next = si.includes(itemId) ? si.filter((x) => x !== itemId) : [...si, itemId];
      if (!si.includes(itemId) && itObj) {
        setPlanQtys((pq) => (pq[itemId] === undefined ? { ...pq, [itemId]: String(itObj.balance_qty) } : pq));
      }
      const orderItemIds = (o.items || []).map((it: any) => it.order_item_id);
      const anyLeft = orderItemIds.some((id: number) => next.includes(id));
      setSel((s) => (anyLeft ? (s.includes(o.id) ? s : [...s, o.id]) : s.filter((x) => x !== o.id)));
      return next;
    });
  };

  const buildPlanItems = () => {
    const byId: Record<number, any> = {};
    for (const o of orders || []) {
      for (const it of o.items || []) byId[it.order_item_id] = it;
    }
    const out: { order_item_id: number; planned_qty: number }[] = [];
    for (const iid of selItems) {
      const it = byId[iid];
      if (!it) continue;
      const raw = planQtys[iid] !== undefined ? planQtys[iid] : String(it.balance_qty);
      const q = Number(raw);
      if (!Number.isFinite(q) || q <= 0) {
        toast(`Plan Qty for ${it.item_name} must be greater than 0`, "err");
        return null;
      }
      if (q > Number(it.balance_qty)) {
        toast(`Plan Qty (${q}) for ${it.item_name} exceeds Balance Qty (${it.balance_qty})`, "err");
        return null;
      }
      out.push({ order_item_id: iid, planned_qty: q });
    }
    return out;
  };

  const runAnalyze = async (fgOv = fgOverrides, matOv = matOverrides, resetOverrides = false) => {
    const itemsPayload = buildPlanItems();
    if (!itemsPayload) return;
    setBusy("an");
    try {
      const nextFg = resetOverrides ? {} : fgOv;
      const nextMat = resetOverrides ? {} : matOv;
      if (resetOverrides) {
        setFgOverrides({});
        setMatOverrides({});
        setIdemKey(
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `plan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
        );
      }
      const data = await api<any>("/planning/analyze", {
        method: "POST",
        body: {
          order_ids: sel,
          item_ids: selItems,
          items: itemsPayload,
          fg_overrides: nextFg,
          material_overrides: nextMat,
        },
      });
      setRes(data);
    } catch (e: any) {
      toast(e.message, "err");
    } finally {
      setBusy("");
    }
  };

  const analyse = () => runAnalyze({}, {}, true);

  const submitPlan = async (targetStatus: "Draft" | "Accepted") => {
    const itemsPayload = buildPlanItems();
    if (!itemsPayload) return;
    for (const [pid, val] of Object.entries(fgOverrides)) {
      if (val !== "" && Number(val) < 0) {
        toast(`Planned production qty for product #${pid} cannot be negative`, "err");
        return;
      }
    }
    for (const [mid, val] of Object.entries(matOverrides)) {
      if (val !== "" && Number(val) < 0) {
        toast(`Requisition qty for material #${mid} cannot be negative`, "err");
        return;
      }
    }
    setBusy(targetStatus === "Draft" ? "draft" : "ok");
    try {
      const r = await api<{ plan_no: string; status?: string; requisition_no?: string }>("/planning", {
        method: "POST",
        body: {
          order_ids: sel,
          item_ids: selItems,
          items: itemsPayload,
          fg_overrides: fgOverrides,
          material_overrides: matOverrides,
          status: targetStatus,
          idempotency_key: idemKey || undefined,
          remarks,
        },
      });
      if (targetStatus === "Draft") {
        toast(`Draft plan ${r.plan_no} saved`);
      } else {
        toast(
          `Plan ${r.plan_no} accepted${
            r.requisition_no ? ` · requisition ${r.requisition_no} raised` : " · no purchase needed"
          }`
        );
      }
      setSel([]);
      setSelItems([]);
      setPlanQtys({});
      setFgOverrides({});
      setMatOverrides({});
      setIdemKey("");
      setRes(null);
      setRemarks("");
      load();
    } catch (e: any) {
      toast(e.message, "err");
    } finally {
      setBusy("");
    }
  };

  const executeDraft = async (p: any) => {
    setBusy(`exec_${p.id}`);
    try {
      const r = await api<{ plan_no: string; requisition_no?: string }>(`/planning/${p.id}/execute`, { method: "POST" });
      toast(`Plan ${r.plan_no} executed${r.requisition_no ? ` · requisition ${r.requisition_no} raised` : ""}`);
      load();
    } catch (e: any) {
      toast(e.message, "err");
    } finally {
      setBusy("");
    }
  };

  const cancel = async (p: any) => {
    if (!confirm(`Cancel plan ${p.plan_no}? Reserved stock is released and its requisition is cancelled.`)) return;
    try {
      await api(`/planning/${p.id}/cancel`, { method: "POST" });
      toast("Plan cancelled");
      load();
    } catch (e: any) {
      toast(e.message, "err");
    }
  };

  const complete = async (p: any) => {
    setCompletingPlanId(p.id);
    try {
      await api(`/planning/${p.id}/complete`, { method: "POST" });
      toast("Production plan completed.");
      load();
    } catch (e: any) {
      toast(e.message, "err");
      api<any[]>("/planning").then(setPlans).catch(() => {});
    } finally {
      setCompletingPlanId(null);
    }
  };

  const open = async (p: any) => setView(await api(`/planning/${p.id}`));

  return (
    <>
      <div className="page-head">
        <div className="grow">
          <h1>Production planning</h1>
          <p>
            Choose approved sales orders. The plan checks free finished stock, explodes the BOM for the balance, checks raw
            material stock and open POs, then raises the requisition and reserves stock when you accept.
          </p>
        </div>
      </div>
      <div className="card">
        <h3>1 · Open sales orders</h3>
        <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <input
            placeholder="Order No"
            style={{ width: 140 }}
            value={fOrderNo}
            onChange={(e) => { setFOrderNo(e.target.value); setOrderPage(1); }}
          />
          <input
            placeholder="Customer / Party"
            style={{ width: 180 }}
            value={fCustomer}
            onChange={(e) => { setFCustomer(e.target.value); setOrderPage(1); }}
          />
          <select
            style={{ width: 160 }}
            value={fOrderType}
            onChange={(e) => { setFOrderType(e.target.value); setOrderPage(1); }}
          >
            <option value="">All Order Types</option>
            <option value="Customer Order">Customer Order</option>
            <option value="Own Stock">Own Stock</option>
          </select>
          <input
            type="date"
            title="Date"
            style={{ width: 150 }}
            value={fDateFrom}
            onChange={(e) => { setFDateFrom(e.target.value); setOrderPage(1); }}
          />
        </div>
        {orders === null ? (
          <Skeleton />
        ) : !orders.length ? (
          <Empty icon="cart" title="No orders waiting for a plan">
            Approved sales orders with pending quantity appear here.
          </Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th />
                  <th />
                  <th>Order</th>
                  <th>Date</th>
                  <th>Customer / Party</th>
                  <th>Order Type</th>
                  <th className="num">Ordered</th>
                  <th className="num">Already Planned</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const eligibleIds = (o.items || []).filter((it: any) => it.balance_qty > 0).map((it: any) => it.order_item_id);
                  const orderChecked = eligibleIds.length > 0 && eligibleIds.every((id: number) => selItems.includes(id));
                  const isExp = !!expandedOrders[o.id];
                  return (
                    <React.Fragment key={o.id}>
                      <tr className="click" onClick={() => toggleOrder(o)}>
                        <td style={{ width: 32 }} onClick={(e) => { e.stopPropagation(); setExpandedOrders((prev) => ({ ...prev, [o.id]: !prev[o.id] })); }}>
                          <button type="button" className="icon-btn" title={isExp ? "Hide items" : "Show items"}>
                            <Icon name={isExp ? "minus" : "plus"} size={14} />
                          </button>
                        </td>
                        <td>
                          <input type="checkbox" checked={orderChecked} readOnly />
                        </td>
                        <td>
                          <b>{o.voucher_no}</b>
                        </td>
                        <td>{fdate(o.voucher_date)}</td>
                        <td>{o.party}</td>
                        <td>
                          <span className="htag">{o.order_type || "Customer Order"}</span>
                        </td>
                        <td className="num">{qty(o.ordered_qty)}</td>
                        <td className="num">{qty(o.already_planned_qty)}</td>
                        <td className="num">
                          <b>{qty(o.balance_qty)}</b>
                        </td>
                      </tr>
                      {isExp && (
                        <tr>
                          <td colSpan={9} style={{ background: "var(--paper)", padding: "8px 16px" }}>
                            <table className="tbl" style={{ margin: 0 }}>
                              <thead>
                                <tr>
                                  <th />
                                  <th>Item</th>
                                  <th>UOM</th>
                                  <th className="num">Ordered</th>
                                  <th className="num">Already Planned</th>
                                  <th className="num">Balance</th>
                                  <th className="num">Plan Qty</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(o.items || []).map((it: any) => {
                                  const isChecked = selItems.includes(it.order_item_id);
                                  const pqVal = planQtys[it.order_item_id] !== undefined ? planQtys[it.order_item_id] : String(it.balance_qty);
                                  return (
                                    <tr
                                      key={it.order_item_id}
                                      className={it.balance_qty > 0 ? "click" : ""}
                                      onClick={() => it.balance_qty > 0 && toggleItem(o, it.order_item_id)}
                                    >
                                      <td>
                                        <input
                                          type="checkbox"
                                          disabled={it.balance_qty <= 0}
                                          checked={isChecked}
                                          readOnly
                                        />
                                      </td>
                                      <td>{it.item_name}</td>
                                      <td>{it.uom}</td>
                                      <td className="num">{qty(it.ordered_qty)}</td>
                                      <td className="num">{qty(it.already_planned_qty)}</td>
                                      <td className="num">
                                        <b>{qty(it.balance_qty)}</b>
                                      </td>
                                      <td className="num" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="number"
                                          step="any"
                                          min="0"
                                          max={it.balance_qty}
                                          disabled={!isChecked || it.balance_qty <= 0}
                                          style={{ width: 90, textAlign: "right" }}
                                          value={pqVal}
                                          onChange={(e) => {
                                            setRes(null);
                                            setPlanQtys((pq) => ({ ...pq, [it.order_item_id]: e.target.value }));
                                          }}
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {orderTotal > 20 && (
          <div className="row" style={{ justifyContent: "space-between", marginTop: 10 }}>
            <span className="muted">
              Page {orderPage} of {Math.ceil(orderTotal / 20)} ({orderTotal} orders)
            </span>
            <div className="row" style={{ gap: 6 }}>
              <Btn type="button" disabled={orderPage <= 1} onClick={() => setOrderPage((p) => p - 1)}>
                Prev
              </Btn>
              <Btn type="button" disabled={orderPage * 20 >= orderTotal} onClick={() => setOrderPage((p) => p + 1)}>
                Next
              </Btn>
            </div>
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <Btn icon="loom" disabled={!selItems.length} busy={busy === "an"} onClick={analyse}>
            Proceed to Planning ({selItems.length} item{selItems.length === 1 ? "" : "s"})
          </Btn>
        </div>
      </div>

      {res && (
        <>
          <div className="section card">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>2 · Finished goods: stock against demand</h3>
              <Btn type="button" className="ghost sm" busy={busy === "an"} onClick={() => runAnalyze(fgOverrides, matOverrides, false)}>
                Recalculate BOM
              </Btn>
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Ordered</th>
                    <th className="num">Free stock</th>
                    <th className="num">Order balance</th>
                    <th className="num">Plan to produce</th>
                    <th>Allocation</th>
                  </tr>
                </thead>
                <tbody>
                  {(res.fg || []).map((f: any) => {
                    const ovVal = fgOverrides[f.product_id] !== undefined
                      ? fgOverrides[f.product_id]
                      : String(f.planned_produce_qty ?? f.balance_qty);
                    return (
                      <tr key={f.product_id}>
                        <td><b>{f.item_name}</b></td>
                        <td className="num">{qty(f.required_qty)}</td>
                        <td className="num">
                          {qty(f.free_stock)}
                          {f.free_stock > 0 && (
                            <div className="muted" style={{ fontSize: 11 }}>
                              {qty(f.free_stock)} free available
                            </div>
                          )}
                        </td>
                        <td className="num">{qty(f.balance_qty)}</td>
                        <td className="num">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            style={{ width: 96, textAlign: "right" }}
                            value={ovVal}
                            onChange={(e) => setFgOverrides((prev) => ({ ...prev, [f.product_id]: e.target.value }))}
                          />
                        </td>
                        <td>
                          {f.excess_free_qty > 0 ? (
                            <span className="htag Pending">
                              {qty(f.order_tagged_qty)} order + {qty(f.excess_free_qty)} free stock
                            </span>
                          ) : (
                            <span className="htag">
                              {qty(f.order_tagged_qty)} order-tagged
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="section card">
            <h3>3 · Material required (process-wise BOM)</h3>
            {res.no_bom.length > 0 && (
              <div className="banner err">
                <Icon name="alert" size={18} />
                Add a valid process-wise BOM in Products before accepting this plan. Production is required for {res.no_bom.join(", ")}.
              </div>
            )}
            {res.materials.length ? (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th>UOM</th>
                      <th className="num">Required</th>
                      <th className="num">In Hand</th>
                      <th className="num">Blocked</th>
                      <th className="num">Free stock</th>
                      <th className="num">On order (PO)</th>
                      <th className="num">Suggested PR</th>
                      <th className="num">PR Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.materials.map((m: any) => {
                      const prVal = matOverrides[m.product_id] !== undefined
                        ? matOverrides[m.product_id]
                        : String(m.shortfall_qty);
                      const numPr = Number(prVal || 0);
                      return (
                        <tr key={m.product_id}>
                          <td><b>{m.item_name}</b></td>
                          <td>{m.uom}</td>
                          <td className="num">{qty(m.required_qty)}</td>
                          <td className="num">{qty(m.total_stock ?? 0)}</td>
                          <td className="num">{qty(m.blocked_qty ?? 0)}</td>
                          <td className="num">{qty(m.free_stock)}</td>
                          <td className="num">{qty(m.po_pending)}</td>
                          <td className="num">
                            <b style={{ color: (m.suggested_requisition_qty ?? m.shortfall_qty) > 0 ? "var(--red)" : "var(--moss)" }}>
                              {qty(m.suggested_requisition_qty ?? m.shortfall_qty)}
                            </b>
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              style={{
                                width: 96,
                                textAlign: "right",
                                borderColor: numPr > 0 ? "var(--red)" : undefined,
                              }}
                              value={prVal}
                              onChange={(e) => setMatOverrides((prev) => ({ ...prev, [m.product_id]: e.target.value }))}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No materials needed for the balance.</p>
            )}
            <details style={{ marginTop: 12 }}>
              <summary style={{ cursor: "pointer" }}>
                <b>Process-wise detail</b>
              </summary>
              <T
                rows={res.detail}
                cols={[
                  ["fg", "Finished item"],
                  ["process", "Process"],
                  ["part_name", "Part"],
                  ["material", "Material"],
                  ["per_unit", "Qty / unit", 1],
                  ["required", "Required", 1],
                  ["out_status", "Output"],
                ]}
              />
            </details>
          </div>
          {can("planning", "create") && (
            <div className="section card no-print">
              <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                <input
                  style={{ maxWidth: 380 }}
                  placeholder="Remarks (optional)"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
                <Btn
                  className="ghost"
                  icon="clipboard"
                  busy={busy === "draft"}
                  disabled={busy !== "" || res.no_bom.length > 0}
                  onClick={() => submitPlan("Draft")}
                >
                  Save Draft
                </Btn>
                <Btn
                  className="tape"
                  icon="check"
                  busy={busy === "ok"}
                  disabled={busy !== "" || res.no_bom.length > 0}
                  onClick={() => submitPlan("Accepted")}
                >
                  Accept plan · raise requisition · reserve stock
                </Btn>
              </div>
            </div>
          )}
        </>
      )}

      <div className="section">
        <div className="sec-head">
          <h3>Plans</h3>
          <select value={planStatus} onChange={(e) => setPlanStatus(e.target.value)} style={{ width: 140, marginLeft: "auto" }}>
            <option value="">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Accepted">Accepted</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>
        <div className="tbl-wrap">
          {filteredPlans === null ? (
            <Skeleton />
          ) : !filteredPlans.length ? (
            <Empty icon="clipboard" title="No plans yet" />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Date</th>
                  <th className="num">Orders</th>
                  <th>Requisition</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredPlans.map((p) => (
                  <tr key={p.id} className="click" onClick={() => open(p)}>
                    <td>
                      <b>{p.plan_no}</b>
                    </td>
                    <td>{fdate(p.plan_date)}</td>
                    <td className="num">{p.orders}</td>
                    <td>{p.req_no || "—"}</td>
                    <td>
                      <span className={"htag " + p.status}>{p.status}</span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {p.status === "Draft" && can("planning", "create") && (
                        <Btn
                          type="button"
                          className="tape sm"
                          style={{ marginRight: 8 }}
                          busy={busy === `exec_${p.id}`}
                          disabled={busy !== ""}
                          onClick={() => executeDraft(p)}
                        >
                          Execute
                        </Btn>
                      )}
                      {p.status === "Accepted" && can("planning", "edit") && (
                        <Btn
                          type="button"
                          className="ghost sm"
                          style={{ marginRight: 8 }}
                          disabled={!p.can_complete || completingPlanId !== null}
                          busy={completingPlanId === p.id}
                          title={p.can_complete ? undefined : "Account for output and reconcile issued materials across all LOTs first"}
                          onClick={() => complete(p)}
                        >
                          Complete
                        </Btn>
                      )}
                      {(p.status === "Draft" || p.status === "Accepted") && can("planning", "delete") && (
                        <button className="btn ghost sm" onClick={() => cancel(p)}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {view && (
        <div className="veil center">
          <div className="modal">
            <div className="modal-head">
              <h2>{view.plan_no}</h2>
              <span className={"htag " + view.status}>{view.status}</span>
              <button className="icon-btn" onClick={() => setView(null)}>
                <Icon name="x" />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                Orders: {view.orders.map((o: any) => o.voucher_no).join(", ")} · Requisition: {view.req_no || "none"}
              </p>
              <T
                rows={view.fg}
                cols={[
                  ["item_name", "Finished item"],
                  ["lot_no", "LOT No"],
                  ["required_qty", "Ordered", 1],
                  ["free_stock", "Free stock", 1],
                  ["balance_qty", "To produce", 1],
                ]}
              />
              <div style={{ height: 12 }} />
              <T
                rows={view.materials}
                cols={[
                  ["item_name", "Material"],
                  ["required_qty", "Required", 1],
                  ["free_stock", "Free stock", 1],
                  ["po_pending", "On order", 1],
                  ["shortfall_qty", "To purchase", 1],
                ]}
              />
              {!!(view.lots || []).length && (
                <div style={{ marginTop: 14 }}>
                  <h4 style={{ marginBottom: 6 }}>Production LOTs</h4>
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>LOT No</th>
                          <th>Finished Item</th>
                          <th className="num">Planned</th>
                          <th className="num">Produced</th>
                          <th className="num">Rejected</th>
                          <th className="num">Wastage</th>
                          <th className="num">Remaining</th>
                          <th>Status</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {view.lots.map((l: any) => (
                          <tr key={l.id}>
                            <td>
                              <b>{l.lot_no}</b>
                            </td>
                            <td>{l.item_name}</td>
                            <td className="num">{qty(l.planned_qty)}</td>
                            <td className="num">{qty(l.produced_qty)}</td>
                            <td className="num">{qty(l.rejected_qty)}</td>
                            <td className="num">{qty(l.wastage_qty)}</td>
                            <td className="num">
                              <b>{qty(l.remaining_qty)}</b>
                            </td>
                            <td>
                              <span className="htag">{l.status}</span>
                            </td>
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              <Btn type="button" onClick={() => openLotMaterials(l.id)}>
                                Manage Materials
                              </Btn>
                              {l.status === "Open" && (
                                <Btn
                                  type="button"
                                  style={{ marginLeft: 6 }}
                                  busy={lotBusy === `cancel_${l.id}`}
                                  onClick={() => cancelLot(l.id, l.lot_no)}
                                >
                                  Cancel LOT
                                </Btn>
                              )}
                            </td>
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
      {lotModal && (
        <div className="veil center" style={{ paddingLeft: 250 }}>
          <div className="modal modal-xl" style={{ maxWidth: "calc(100vw - 280px)", maxHeight: "90vh", overflowY: "auto" }}>
            <div className="modal-head">
              <h3>
                LOT {lotModal.lot.lot_no} · {lotModal.lot.product_name} ({lotModal.lot.plan_no}){" "}
                <span className="htag">{lotModal.lot.status}</span>
              </h3>
              <button type="button" className="icon-btn" onClick={() => setLotModal(null)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="card" style={{ marginBottom: 14 }}>
                <p className="muted" style={{ marginBottom: 8 }}>
                  Planned: <b>{qty(lotModal.lot.planned_qty)}</b> · Produced:{" "}
                  <b>{qty(lotModal.lot.produced_qty)}</b> · Rejected: <b>{qty(lotModal.lot.rejected_qty)}</b> · Wastage:{" "}
                  <b>{qty(lotModal.lot.wastage_qty)}</b> · Remaining: <b>{qty(lotModal.lot.remaining_qty)}</b>
                </p>
                {!lotModal.lot.materials_reconciled && (
                  <p className="muted">Record consumption or return unused materials to reconcile the issued quantities.</p>
                )}
                <form className="row" onSubmit={submitLoss} style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                  <label className="fld" style={{ width: 150 }}>
                    <span>Rejected Qty</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={lossForm.rejected_qty}
                      onChange={(e) => setLossForm((f) => ({ ...f, rejected_qty: e.target.value }))}
                    />
                  </label>
                  <label className="fld" style={{ width: 150 }}>
                    <span>Wastage Qty</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={lossForm.wastage_qty}
                      onChange={(e) => setLossForm((f) => ({ ...f, wastage_qty: e.target.value }))}
                    />
                  </label>
                  <Btn type="submit" busy={lotBusy === "loss"}>
                    Save Rejected / Wastage
                  </Btn>
                </form>
              </div>
              <h4>Issued Raw Materials</h4>
              {!(lotModal.issued || []).length ? (
                <p className="muted">No approved Material Issue vouchers found for this LOT.</p>
              ) : (
                <div className="tbl-wrap" style={{ marginBottom: 14 }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Material</th>
                        <th>Issue Voucher</th>
                        <th className="num">Issued</th>
                        <th className="num">Consumed</th>
                        <th className="num">Returned</th>
                        <th className="num">Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lotModal.issued.map((it: any) => (
                        <tr key={it.issue_item_id}>
                          <td>{it.material_name}</td>
                          <td>{it.voucher_no}</td>
                          <td className="num">{qty(it.issued_qty)}</td>
                          <td className="num">{qty(it.consumed_qty)}</td>
                          <td className="num">{qty(it.returned_qty)}</td>
                          <td className="num">
                            <b>{qty(it.remaining_qty)}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {canReconcileMaterials && (
                <div className="row" style={{ gap: 16, alignItems: "flex-start", marginBottom: 14, flexWrap: "wrap" }}>
                  <form className="card" style={{ flex: 1, minWidth: 280 }} onSubmit={submitConsume}>
                    <h4>Record Consumption</h4>
                    <label className="fld">
                      <span>Issued Material</span>
                      <select
                        required
                        value={consumeForm.issue_item_id}
                        onChange={(e) => setConsumeForm((f) => ({ ...f, issue_item_id: e.target.value }))}
                      >
                        <option value="">Select…</option>
                        {lotModal.issued
                          .filter((i: any) => i.remaining_qty > 0)
                          .map((i: any) => (
                            <option key={i.issue_item_id} value={i.issue_item_id}>
                              {i.material_name} ({i.voucher_no} · Rem: {qty(i.remaining_qty)})
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="fld">
                      <span>Consumed Qty</span>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        required
                        value={consumeForm.consumed_qty}
                        onChange={(e) => setConsumeForm((f) => ({ ...f, consumed_qty: e.target.value }))}
                      />
                    </label>
                    <label className="fld">
                      <span>Remarks</span>
                      <input
                        value={consumeForm.remarks}
                        onChange={(e) => setConsumeForm((f) => ({ ...f, remarks: e.target.value }))}
                      />
                    </label>
                    <Btn type="submit" className="tape" busy={lotBusy === "consume"}>
                      Record Consumption
                    </Btn>
                  </form>

                  <form className="card" style={{ flex: 1, minWidth: 280 }} onSubmit={submitReturn}>
                    <h4>Return Unused Material</h4>
                    <label className="fld">
                      <span>Issued Material</span>
                      <select
                        required
                        value={returnForm.issue_item_id}
                        onChange={(e) => setReturnForm((f) => ({ ...f, issue_item_id: e.target.value }))}
                      >
                        <option value="">Select…</option>
                        {lotModal.issued
                          .filter((i: any) => i.remaining_qty > 0)
                          .map((i: any) => (
                            <option key={i.issue_item_id} value={i.issue_item_id}>
                              {i.material_name} ({i.voucher_no} · Rem: {qty(i.remaining_qty)})
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="fld">
                      <span>Return Qty</span>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        required
                        value={returnForm.qty}
                        onChange={(e) => setReturnForm((f) => ({ ...f, qty: e.target.value }))}
                      />
                    </label>
                    <label className="fld">
                      <span>Remarks</span>
                      <input
                        value={returnForm.remarks}
                        onChange={(e) => setReturnForm((f) => ({ ...f, remarks: e.target.value }))}
                      />
                    </label>
                    <Btn type="submit" busy={lotBusy === "return"}>
                      Return Material
                    </Btn>
                  </form>
                </div>
              )}

              {!!(lotModal.consumptions || []).length && (
                <div style={{ marginBottom: 12 }}>
                  <h4>Consumption History</h4>
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Material</th>
                          <th>Issue Voucher</th>
                          <th className="num">Consumed Qty</th>
                          <th>Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lotModal.consumptions.map((c: any) => (
                          <tr key={c.id}>
                            <td>{fdate(c.consumption_date)}</td>
                            <td>{c.material_name}</td>
                            <td>{c.issue_voucher_no}</td>
                            <td className="num">{qty(c.consumed_qty)}</td>
                            <td>{c.remarks || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {!!(lotModal.returns || []).length && (
                <div>
                  <h4>Return History</h4>
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Return Voucher</th>
                          <th>Material</th>
                          <th>Godown</th>
                          <th className="num">Qty</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {lotModal.returns.map((r: any) => (
                          <tr key={r.id}>
                            <td>{fdate(r.return_date)}</td>
                            <td>{r.return_voucher_no}</td>
                            <td>{r.material_name}</td>
                            <td>{r.godown_name}</td>
                            <td className="num">{qty(r.qty)}</td>
                            <td style={{ textAlign: "right" }}>
                              <Btn
                                type="button"
                                disabled={lotModal.lot.plan_status !== "Accepted" || !!lotBusy}
                                busy={lotBusy === `rev_${r.id}`}
                                onClick={() => reverseReturn(r.id)}
                              >
                                Reverse Return
                              </Btn>
                            </td>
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
    </>
  );
}
