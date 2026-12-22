import React, { useEffect, useState, useRef, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { api, fdate, qty } from "../api";
import { OverlayPanel } from "primereact/overlaypanel";
import { Empty, Skeleton, StitchLoader, Btn } from "../components/Loaders";
import Lookup from "../components/Lookup";
import Pagination from "../components/Pagination";
import { ExcelFilter } from "../components/ExcelFilter";
import Icon from "../components/Icons";

export default function Stock() {
  const [activeTab, setActiveTab] = useState<"summary" | "batch">("summary");

  // =========================================================================
  // TAB 1: Stock Summary State (Existing untouched logic & views)
  // =========================================================================
  const [mode, setMode] = useState<"product" | "lot">("product");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [searchParams] = useSearchParams();
  const lowOnly = searchParams.get("low") === "true";
  const [category, setCategory] = useState<{ id: any; label: string }>({ id: "", label: "" });
  const [rows, setRows] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const filterPanel = useRef<OverlayPanel>(null);
  const [activeFilterCol, setActiveFilterCol] = useState<string | null>(null);

  useEffect(() => {
    setRows(null);
  }, [mode]);

  useEffect(() => {
    if (activeTab !== "summary") return;
    let current = true;
    setPage(1);
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await api<any[]>(`/stock/report?mode=${mode}&q=${encodeURIComponent(q)}`, { quiet: true });
        if (current) setRows(data);
      } catch {
        if (current) setRows([]);
      } finally {
        if (current) setLoading(false);
      }
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [activeTab, mode, q]);

  const filteredRows =
    rows?.filter((r) => {
      if (category.id && r.category !== category.label) return false;
      if (lowOnly && mode === "product") {
        const low = r.min_stock && r.free < r.min_stock;
        if (!low) return false;
      }
      for (const [k, v] of Object.entries(filters)) {
        if (!v || v.length === 0) continue;
        if (!v.includes(String(r[k] || ""))) return false;
      }
      return true;
    }) || null;

  // =========================================================================
  // TAB 2: Batch-wise Stock State & Logic
  // =========================================================================
  const [batchRows, setBatchRows] = useState<any[] | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchQ, setBatchQ] = useState("");
  const [batchCategory, setBatchCategory] = useState<{ id: any; label: string }>({ id: "", label: "" });
  const [batchGodown, setBatchGodown] = useState<{ id: any; label: string }>({ id: "", label: "" });
  const [availableOnly, setAvailableOnly] = useState(false);
  const [batchPage, setBatchPage] = useState(1);
  const batchPageSize = 10;

  // Batch History Modal State
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<{ summary: any; history: any[] } | null>(null);

  const loadBatchStock = useCallback(() => {
    setBatchLoading(true);
    const params = new URLSearchParams();
    if (batchQ.trim()) params.set("q", batchQ.trim());
    if (batchCategory.id) params.set("category_id", String(batchCategory.id));
    if (batchGodown.id) params.set("godown_id", String(batchGodown.id));
    if (availableOnly) params.set("available_only", "1");

    api<any[]>(`/stock/batch-report?${params.toString()}`, { quiet: true })
      .then((data) => {
        setBatchRows(data || []);
      })
      .catch(() => setBatchRows([]))
      .finally(() => setBatchLoading(false));
  }, [batchQ, batchCategory.id, batchGodown.id, availableOnly]);

  useEffect(() => {
    if (activeTab === "batch") {
      const t = setTimeout(loadBatchStock, 200);
      return () => clearTimeout(t);
    }
  }, [activeTab, loadBatchStock]);

  const openBatchHistory = async (productId: number, batchNo: string, godownId?: number) => {
    setHistoryModalOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const gidParam = godownId ? `&godown_id=${godownId}` : "";
      const res = await api<any>(
        `/stock/batch-history?product_id=${productId}&batch_no=${encodeURIComponent(batchNo)}${gidParam}`
      );
      setHistoryData(res);
    } catch {
      setHistoryData(null);
    } finally {
      setHistoryLoading(false);
    }
  };

  const formatDocType = (docType: string) => {
    const map: Record<string, string> = {
      grn: "GRN",
      purchase: "Purchase",
      purchase_order: "Purchase Order",
      purchase_return: "Purchase Return",
      sales_invoice: "Sales Invoice",
      sales_order: "Sales Order",
      challan: "Packing List / Challan",
      sales_return: "Sales Return",
      production_issue: "Material Issue",
      production_receipt: "Finished Receipt",
      stock_transfer: "Stock Transfer",
      stock_adjustment: "Stock Adjustment",
    };
    return map[docType] || docType?.replace(/_/g, " ").toUpperCase() || "Transaction";
  };

  const resetBatchFilters = () => {
    setBatchQ("");
    setBatchCategory({ id: "", label: "" });
    setBatchGodown({ id: "", label: "" });
    setAvailableOnly(false);
    setBatchPage(1);
  };

  const hasBatchFilters = Boolean(batchQ.trim() || batchCategory.id || batchGodown.id || availableOnly);

  return (
    <>
      {/* Page Header */}
      <div className="page-head">
        <div className="grow">
          <h1>Stock Management</h1>
          <p>
            {activeTab === "summary"
              ? "Free stock is what is on hand minus quantities reserved by accepted production plans."
              : "Batch-wise inventory details showing inward, outward, and available stock for batch-tracked items."}
          </p>
        </div>
      </div>

      {/* Primary Tabs */}
      <div className="tabs" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={activeTab === "summary" ? "on" : ""}
          onClick={() => setActiveTab("summary")}
        >
          Stock Summary
        </button>
        <button
          type="button"
          className={activeTab === "batch" ? "on" : ""}
          onClick={() => {
            setActiveTab("batch");
            setBatchPage(1);
          }}
        >
          Batch-wise Stock
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: Stock Summary View (Existing unchanged)                     */}
      {/* =================================================================== */}
      {activeTab === "summary" && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <input
              placeholder="Search here"
              style={{ width: 260 }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "product" | "lot")}
              style={{ width: 180 }}
            >
              <option value="product">View by item</option>
              <option value="lot">View by barcode lot</option>
            </select>
            <OverlayPanel ref={filterPanel}>
              {activeFilterCol && (
                <ExcelFilter
                  rows={rows || []}
                  column={activeFilterCol}
                  filters={filters}
                  setFilters={(f) => {
                    setFilters(f);
                    setPage(1);
                  }}
                />
              )}
            </OverlayPanel>
          </div>

          <div className="tbl-wrap">
            {loading || filteredRows === null ? (
              <Skeleton rows={8} />
            ) : !filteredRows.length ? (
              <Empty icon="layers" title="No stock to show" />
            ) : mode === "product" ? (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        Item
                        <i
                          className="pi pi-caret-down"
                          style={{
                            fontSize: "0.75rem",
                            cursor: "pointer",
                            color: filters.item_name ? "var(--denim-600)" : "var(--muted)",
                          }}
                          onClick={(e) => {
                            setActiveFilterCol("item_name");
                            filterPanel.current?.toggle(e);
                          }}
                        />
                      </div>
                    </th>
                    <th>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        Category
                        <i
                          className="pi pi-caret-down"
                          style={{
                            fontSize: "0.75rem",
                            cursor: "pointer",
                            color: filters.category ? "var(--denim-600)" : "var(--muted)",
                          }}
                          onClick={(e) => {
                            setActiveFilterCol("category");
                            filterPanel.current?.toggle(e);
                          }}
                        />
                      </div>
                    </th>
                    <th>UOM</th>
                    <th className="num">On hand</th>
                    <th className="num">Reserved</th>
                    <th className="num">Free</th>
                    <th className="num">Minimum</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.slice((page - 1) * 10, page * 10).map((r) => {
                    const low = r.min_stock && r.free < r.min_stock;
                    return (
                      <tr key={r.product_id}>
                        <td>
                          <b>{r.item_name}</b>
                        </td>
                        <td>{r.category}</td>
                        <td>
                          <div>
                            <b>{r.uom}</b>
                          </div>
                          {r.composite_free && (
                            <div style={{ fontSize: 11, color: "var(--denim-600)", fontWeight: 600 }}>
                              {r.composite_free}
                            </div>
                          )}
                        </td>
                        <td className="num">
                          <div>{qty(r.on_hand)}</div>
                          {r.composite_on_hand && (
                            <div style={{ fontSize: 11, color: "var(--muted)" }}>{r.composite_on_hand}</div>
                          )}
                        </td>
                        <td className="num">{qty(r.reserved)}</td>
                        <td className="num">
                          <b style={{ color: low ? "var(--red)" : "inherit" }}>{qty(r.free)}</b>
                          {r.composite_free && (
                            <div style={{ fontSize: 11, color: "var(--denim-600)", fontWeight: 600 }}>
                              {r.composite_free}
                            </div>
                          )}
                        </td>
                        <td className="num">
                          {r.min_stock ? qty(r.min_stock) : "—"} {low && <span className="htag Pending">Low</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        Barcode
                        <i
                          className="pi pi-caret-down"
                          style={{
                            fontSize: "0.75rem",
                            cursor: "pointer",
                            color: filters.barcode ? "var(--denim-600)" : "var(--muted)",
                          }}
                          onClick={(e) => {
                            setActiveFilterCol("barcode");
                            filterPanel.current?.toggle(e);
                          }}
                        />
                      </div>
                    </th>
                    <th>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        Item
                        <i
                          className="pi pi-caret-down"
                          style={{
                            fontSize: "0.75rem",
                            cursor: "pointer",
                            color: filters.item_name ? "var(--denim-600)" : "var(--muted)",
                          }}
                          onClick={(e) => {
                            setActiveFilterCol("item_name");
                            filterPanel.current?.toggle(e);
                          }}
                        />
                      </div>
                    </th>
                    <th>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        Godown
                        <i
                          className="pi pi-caret-down"
                          style={{
                            fontSize: "0.75rem",
                            cursor: "pointer",
                            color: filters.godown ? "var(--denim-600)" : "var(--muted)",
                          }}
                          onClick={(e) => {
                            setActiveFilterCol("godown");
                            filterPanel.current?.toggle(e);
                          }}
                        />
                      </div>
                    </th>
                    <th>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        Bin
                        <i
                          className="pi pi-caret-down"
                          style={{
                            fontSize: "0.75rem",
                            cursor: "pointer",
                            color: filters.bin_no ? "var(--denim-600)" : "var(--muted)",
                          }}
                          onClick={(e) => {
                            setActiveFilterCol("bin_no");
                            filterPanel.current?.toggle(e);
                          }}
                        />
                      </div>
                    </th>
                    <th className="num">Balance</th>
                    <th>Since</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.slice((page - 1) * 10, page * 10).map((r, i) => (
                    <tr key={i}>
                      <td style={{ fontFamily: "ui-monospace,monospace" }}>{r.barcode}</td>
                      <td>{r.item_name}</td>
                      <td>{r.godown}</td>
                      <td>{r.bin_no}</td>
                      <td className="num">
                        <div>
                          <b>
                            {qty(r.balance)} {r.uom}
                          </b>
                        </div>
                        {r.composite && (
                          <div style={{ fontSize: 11, color: "var(--denim-600)", fontWeight: 600 }}>
                            {r.composite}
                          </div>
                        )}
                      </td>
                      <td>{fdate(r.since)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {filteredRows && (
            <Pagination
              page={page}
              total={filteredRows.length}
              size={10}
              onChange={setPage}
              itemName="items"
            />
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* TAB 2: Batch-wise Stock View                                       */}
      {/* =================================================================== */}
      {activeTab === "batch" && (
        <>
          {/* Filters Bar */}
          <div
            className="row"
            style={{
              marginBottom: 14,
              gap: 12,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <input
              placeholder="Search Item or Batch No…"
              style={{ width: 240 }}
              value={batchQ}
              onChange={(e) => {
                setBatchQ(e.target.value);
                setBatchPage(1);
              }}
            />

            <div style={{ width: 200 }}>
              <Lookup
                master="product_category"
                value={batchCategory.id}
                label={batchCategory.label}
                placeholder="Filter by Category"
                onChange={(id, row) => {
                  setBatchCategory({ id: id || "", label: row?.name || row?.label || "" });
                  setBatchPage(1);
                }}
              />
            </div>

            <div style={{ width: 200 }}>
              <Lookup
                master="godown"
                value={batchGodown.id}
                label={batchGodown.label}
                placeholder="Filter by Godown"
                onChange={(id, row) => {
                  setBatchGodown({ id: id || "", label: row?.name || row?.label || "" });
                  setBatchPage(1);
                }}
              />
            </div>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "0.88rem",
                cursor: "pointer",
                userSelect: "none",
                fontWeight: 600,
                color: availableOnly ? "var(--denim-800, #1e3a8a)" : "var(--ink)",
                background: availableOnly ? "rgba(59, 130, 246, 0.08)" : "transparent",
                padding: "6px 10px",
                borderRadius: 4,
                border: "1px solid var(--line-soft, #e2e8f0)",
              }}
            >
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => {
                  setAvailableOnly(e.target.checked);
                  setBatchPage(1);
                }}
              />
              <span>Available stock only</span>
            </label>

            {hasBatchFilters && (
              <button
                type="button"
                className="btn ghost sm"
                style={{ fontSize: "0.82rem", color: "var(--muted)" }}
                onClick={resetBatchFilters}
              >
                Clear Filters
              </button>
            )}
          </div>

          {/* Table Container */}
          <div className="tbl-wrap">
            {batchLoading || batchRows === null ? (
              <Skeleton rows={8} />
            ) : !batchRows.length ? (
              <Empty
                icon="layers"
                title="No batch stock found"
              >
                <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "var(--muted)" }}>
                  {hasBatchFilters
                    ? "Try adjusting your search criteria or clearing filters."
                    : "No batch-tracked products with recorded stock transactions found."}
                </p>
              </Empty>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Category</th>
                    <th>UOM</th>
                    <th>Batch Number</th>
                    <th>Godown</th>
                    <th className="num">Inward Qty</th>
                    <th className="num">Outward Qty</th>
                    <th className="num">Available Qty</th>
                    <th className="num">Minimum Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {batchRows
                    .slice((batchPage - 1) * batchPageSize, batchPage * batchPageSize)
                    .map((r, i) => {
                      const isLow = r.min_stock > 0 && r.available_qty < r.min_stock;
                      return (
                        <tr key={i}>
                          <td>
                            <b>{r.item_name}</b>
                          </td>
                          <td>{r.category || "—"}</td>
                          <td>
                            <div>
                              <b>{r.uom}</b>
                            </div>
                            {r.composite_available && (
                              <div style={{ fontSize: 11, color: "var(--denim-600)", fontWeight: 600 }}>
                                {r.composite_available}
                              </div>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => openBatchHistory(r.product_id, r.batch_no, r.godown_id)}
                              style={{
                                background: "rgba(245, 158, 11, 0.12)",
                                color: "#b45309",
                                border: "1px solid rgba(245, 158, 11, 0.35)",
                                borderRadius: 4,
                                padding: "2px 8px",
                                fontWeight: 700,
                                cursor: "pointer",
                                fontSize: "0.85rem",
                                fontFamily: "ui-monospace, monospace",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                              }}
                              title="Click to view batch transaction history"
                            >
                              <span>{r.batch_no}</span>
                              <i className="pi pi-history" style={{ fontSize: "0.75rem", opacity: 0.7 }} />
                            </button>
                          </td>
                          <td>{r.godown || "—"}</td>
                          <td className="num">{qty(r.inward_qty)}</td>
                          <td className="num">{qty(r.outward_qty)}</td>
                          <td className="num">
                            <b
                              style={{
                                color: r.available_qty <= 0 ? "var(--muted)" : "var(--ink)",
                              }}
                            >
                              {qty(r.available_qty)}
                            </b>
                            {r.composite_available && (
                              <div style={{ fontSize: 11, color: "var(--denim-600)", fontWeight: 600 }}>
                                {r.composite_available}
                              </div>
                            )}
                          </td>
                          <td className="num">
                            {r.min_stock ? qty(r.min_stock) : "—"}{" "}
                            {isLow && <span className="htag Pending">Low</span>}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}
          </div>

          {batchRows && batchRows.length > 0 && (
            <Pagination
              page={batchPage}
              total={batchRows.length}
              size={batchPageSize}
              onChange={setBatchPage}
              itemName="batches"
            />
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* Batch History Detail Modal                                         */}
      {/* =================================================================== */}
      {historyModalOpen && (
        <div
          className="veil"
          style={{ zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setHistoryModalOpen(false)}
        >
          <div
            className="card"
            style={{
              width: "92vw",
              maxWidth: "860px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              padding: 0,
              overflow: "hidden",
              boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid var(--line-soft, #e2e8f0)",
                background: "var(--denim-900, #1e293b)",
                color: "#fff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: "1.2rem" }}>📦</span>
                  <h3 style={{ margin: 0, fontSize: "1.15rem", color: "#fff" }}>
                    Batch History:{" "}
                    <span style={{ fontFamily: "ui-monospace, monospace", color: "#fef08a" }}>
                      {historyData?.summary?.batch_no || "…"}
                    </span>
                  </h3>
                </div>
                <div style={{ fontSize: "0.82rem", color: "var(--denim-200, #cbd5e1)", marginTop: 4 }}>
                  {historyData?.summary?.item_name} · Location: {historyData?.summary?.godown_name}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                style={{ color: "#fff" }}
                onClick={() => setHistoryModalOpen(false)}
                aria-label="Close"
              >
                <Icon name="x" size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1 }}>
              {historyLoading ? (
                <div style={{ padding: 40, textAlign: "center" }}>
                  <StitchLoader label="Loading batch transaction history…" />
                </div>
              ) : !historyData ? (
                <Empty icon="alert-circle" title="Unable to load batch details" />
              ) : (
                <>
                  {/* Summary Metric Pills */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                      gap: 12,
                      marginBottom: 16,
                    }}
                  >
                    <div
                      style={{
                        background: "rgba(16, 185, 129, 0.08)",
                        border: "1px solid rgba(16, 185, 129, 0.25)",
                        borderRadius: 6,
                        padding: "10px 14px",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.75rem",
                          color: "#065f46",
                          textTransform: "uppercase",
                          fontWeight: 700,
                        }}
                      >
                        Total Inward
                      </div>
                      <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "#047857", marginTop: 2 }}>
                        {qty(historyData.summary.total_inward)}{" "}
                        <span style={{ fontSize: "0.8rem", fontWeight: 500 }}>
                          {historyData.summary.uom}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        background: "rgba(239, 68, 68, 0.08)",
                        border: "1px solid rgba(239, 68, 68, 0.25)",
                        borderRadius: 6,
                        padding: "10px 14px",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.75rem",
                          color: "#991b1b",
                          textTransform: "uppercase",
                          fontWeight: 700,
                        }}
                      >
                        Total Outward
                      </div>
                      <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "#b91c1c", marginTop: 2 }}>
                        {qty(historyData.summary.total_outward)}{" "}
                        <span style={{ fontSize: "0.8rem", fontWeight: 500 }}>
                          {historyData.summary.uom}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        background: "rgba(59, 130, 246, 0.08)",
                        border: "1px solid rgba(59, 130, 246, 0.25)",
                        borderRadius: 6,
                        padding: "10px 14px",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.75rem",
                          color: "#1e40af",
                          textTransform: "uppercase",
                          fontWeight: 700,
                        }}
                      >
                        Available Stock
                      </div>
                      <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "#1d4ed8", marginTop: 2 }}>
                        {qty(historyData.summary.available_stock)}{" "}
                        <span style={{ fontSize: "0.8rem", fontWeight: 500 }}>
                          {historyData.summary.uom}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Transactions Table */}
                  <div
                    style={{
                      border: "1px solid var(--line-soft, #e2e8f0)",
                      borderRadius: 6,
                      overflow: "hidden",
                    }}
                  >
                    <table className="tbl" style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Transaction Type</th>
                          <th>Voucher No</th>
                          <th>Party / Supplier / Customer</th>
                          <th>Godown</th>
                          <th className="num">Inward</th>
                          <th className="num">Outward</th>
                          <th className="num">Running Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyData.history.length === 0 ? (
                          <tr>
                            <td
                              colSpan={8}
                              style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}
                            >
                              No transactions recorded for this batch yet.
                            </td>
                          </tr>
                        ) : (
                          historyData.history.map((t, idx) => (
                            <tr key={idx}>
                              <td>{fdate(t.txn_date)}</td>
                              <td>
                                <span
                                  className={`htag ${t.inward_qty > 0 ? "Approved" : "Pending"}`}
                                  style={{ fontSize: "0.75rem" }}
                                >
                                  {formatDocType(t.doc_type)}
                                </span>
                              </td>
                              <td>
                                <b>{t.voucher_no}</b>
                              </td>
                              <td>{t.party_name}</td>
                              <td>
                                {t.godown_name} {t.bin_no ? `(${t.bin_no})` : ""}
                              </td>
                              <td
                                className="num"
                                style={{ color: t.inward_qty > 0 ? "#059669" : "inherit" }}
                              >
                                {t.inward_qty > 0 ? `+${qty(t.inward_qty)}` : "—"}
                              </td>
                              <td
                                className="num"
                                style={{ color: t.outward_qty > 0 ? "#dc2626" : "inherit" }}
                              >
                                {t.outward_qty > 0 ? `-${qty(t.outward_qty)}` : "—"}
                              </td>
                              <td className="num">
                                <b>
                                  {qty(t.balance)} {historyData.summary.uom}
                                </b>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: "12px 20px",
                borderTop: "1px solid var(--line-soft, #e2e8f0)",
                background: "var(--slate-50, #f8fafc)",
                display: "flex",
                justifyContent: "flex-end",
              }}
            >
              <Btn className="ghost" onClick={() => setHistoryModalOpen(false)}>
                Close
              </Btn>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
