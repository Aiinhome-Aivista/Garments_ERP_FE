import React, { useState, useMemo } from "react";
import { api } from "../api";
import Icon from "./Icons";
import Lookup from "./Lookup";
import { Btn, Skeleton } from "./Loaders";
import { useApp } from "../store";
import ProcessBomGrid, { ProcessRow } from "./ProcessBomGrid";

export interface MultiProductCreatorProps {
  onClose: () => void;
  onSuccess: () => void;
}

interface AttributeOption {
  id?: number;
  name: string;
}

interface CategoryAttribute {
  attr_no: number | string;
  label: string;
  mode: "List" | "Manual";
  generic_type_id?: number | null;
  options: AttributeOption[];
  current_value?: string;
}

interface ProductLine {
  id: string; // unique local key
  is_base?: boolean;
  selected: boolean;
  name: string;
  item_name: string;
  attr_values: Record<string, string>;
  product_type: string;
}

export default function MultiProductCreator({ onClose, onSuccess }: MultiProductCreatorProps) {
  const { toast } = useApp();

  // Selection state
  const [baseProdId, setBaseProdId] = useState<number | null>(null);
  const [baseProdLabel, setBaseProdLabel] = useState<string>("");
  const [loadingBase, setLoadingBase] = useState(false);

  // Loaded base product data
  const [baseData, setBaseData] = useState<any | null>(null);
  const [categoryAttrs, setCategoryAttrs] = useState<CategoryAttribute[]>([]);

  // Product lines (editable grid)
  const [productRows, setProductRows] = useState<ProductLine[]>([]);

  // Processes with BOM definitions (Same as New Product)
  const [processes, setProcesses] = useState<ProcessRow[]>([]);

  // Per-item process definitions: key is row id, value is ProcessRow[]
  const [itemProcesses, setItemProcesses] = useState<Record<string, ProcessRow[]>>({});
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  // Saving state
  const [saving, setSaving] = useState(false);

  // Helper to build SKU from attribute values
  const buildSku = (
    attrValues: Record<string, string>,
    attrs: CategoryAttribute[] = categoryAttrs,
    bData: any = baseData
  ) => {
    const groupName = (bData?.group_name || "").trim();
    const attrParts = attrs.map((a) => (attrValues[String(a.attr_no)] || "").trim()).filter(Boolean);
    return [groupName, ...attrParts].filter(Boolean).join("-");
  };

  // Load base product definition from backend
  const handleSelectBaseProduct = async (id: any, row: any) => {
    if (!id) {
      setBaseProdId(null);
      setBaseProdLabel("");
      setBaseData(null);
      setCategoryAttrs([]);
      setProductRows([]);
      setProcesses([]);
      setItemProcesses({});
      setActiveItemId(null);
      return;
    }

    setBaseProdId(id);
    setBaseProdLabel(row?.label || row?.item_name || `Product #${id}`);
    setLoadingBase(true);

    try {
      const res = await api<any>(`/masters/product/${id}/multi-definition`);
      const prod = res.product || {};
      setBaseData(prod);
      const attrs: CategoryAttribute[] = res.category_attributes || [];
      setCategoryAttrs(attrs);

      // Pre-fill initial attribute values from base product (including DESIGN)
      const initialAttrs: Record<string, string> = {};
      attrs.forEach((a) => {
        const val = a.current_value || (prod.attr_values && prod.attr_values[String(a.attr_no)]) || "";
        initialAttrs[String(a.attr_no)] = String(val);
      });

      const pType = prod.product_type || "Finished";
      const bName = (prod.name || "").trim();
      const initialSku = buildSku(initialAttrs, attrs, prod) || prod.item_name || "";

      // Initialize with 1 line pre-filled from base product (Fixed / Non-editable)
      const firstRow: ProductLine = {
        id: `row-base-${id}`,
        is_base: true,
        selected: true,
        name: bName || initialSku,
        item_name: initialSku,
        attr_values: initialAttrs,
        product_type: pType,
      };
      setProductRows([firstRow]);

      // Populate processes with materials
      let loadedProcs: ProcessRow[] = (res.processes || []).map((p: any, idx: number) => ({
        id: p.id,
        process_id: p.process_id,
        process_id__label: p.process_name || `Process #${p.process_id}`,
        seq: p.seq || idx + 1,
        uom_id: p.uom_id,
        uom_id__label: p.uom_name || "Pcs",
        qty: p.qty || 1,
        unit_qty: p.unit_qty || 1,
        process_rate: p.process_rate || 0,
        overhead_pct: p.overhead_pct || 0,
        out_status: p.out_status || "WIP",
        materials: (p.materials || []).map((m: any) => ({
          id: m.id,
          material_id: m.material_id,
          material_id__label: m.material_name || `Item #${m.material_id}`,
          godown_id: m.godown_id,
          godown_id__label: m.godown_name || "",
          item_type: m.item_type || "Raw Material",
          qty_per_unit: m.qty_per_unit || 0,
          uom_id: m.uom_id,
          uom_id__label: m.uom_name || "",
          rate: m.rate || 0,
          rate_pct: m.rate_pct || 0,
        })),
      }));

      // Fallback: If no processes configured in m_product_process but standalone bom exists in m_bom
      if (loadedProcs.length === 0 && res.bom && (res.bom.items || []).length > 0) {
        loadedProcs = [
          {
            process_id: null,
            process_id__label: "",
            seq: 1,
            uom_id: prod.uom_id,
            uom_id__label: prod.uom_name || "Pcs",
            qty: 1,
            unit_qty: 1,
            out_status: "WIP",
            materials: (res.bom.items || []).map((bi: any) => ({
              material_id: bi.material_id,
              material_id__label: bi.material_name || `Item #${bi.material_id}`,
              godown_id: bi.godown_id,
              godown_id__label: bi.godown_name || "",
              item_type: bi.item_type || "Raw Material",
              qty_per_unit: bi.qty_per_unit || 0,
              uom_id: bi.uom_id,
              uom_id__label: bi.uom_name || "",
              rate: bi.rate || 0,
              rate_pct: 0,
            })),
          },
        ];
      }

      setProcesses(loadedProcs);
      setItemProcesses({});
      setActiveItemId(null);
    } catch (e: any) {
      toast(e.message || "Failed to load base product details", "err");
    } finally {
      setLoadingBase(false);
    }
  };

  // Grid line actions
  const handleAddLine = () => {
    const newAttrs: Record<string, string> = {};
    const lastRow = productRows[productRows.length - 1];
    categoryAttrs.forEach((a) => {
      const isDesign = (a.label || "").toLowerCase().includes("design");
      if (isDesign) {
        const designVal =
          lastRow?.attr_values?.[String(a.attr_no)] ||
          productRows[0]?.attr_values?.[String(a.attr_no)] ||
          a.current_value ||
          (baseData?.attr_values && baseData.attr_values[String(a.attr_no)]) ||
          "";
        newAttrs[String(a.attr_no)] = String(designVal).trim();
      } else {
        newAttrs[String(a.attr_no)] = "";
      }
    });

    const pType = baseData?.product_type || "Finished";
    const autoSku = buildSku(newAttrs);

    const newId = `row-${Date.now()}-${productRows.length}`;
    const newLine: ProductLine = {
      id: newId,
      selected: true,
      name: autoSku,
      item_name: autoSku,
      attr_values: newAttrs,
      product_type: pType,
    };

    setProductRows((prev) => [...prev, newLine]);
    // Clone parent/current BOM for this newly added item
    setItemProcesses((prev) => ({
      ...prev,
      [newId]: JSON.parse(JSON.stringify(processes)),
    }));
    setActiveItemId(newId);
  };

  const handleRemoveLine = (id: string) => {
    setProductRows((prev) => prev.filter((r) => r.id !== id));
    setItemProcesses((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    if (activeItemId === id) {
      const remaining = productRows.filter((r) => !r.is_base && r.id !== id);
      setActiveItemId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  const handleUpdateRowAttr = (id: string, attrNo: string | number, val: string) => {
    setProductRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updatedAttrs = { ...row.attr_values, [String(attrNo)]: val };
        const autoSku = buildSku(updatedAttrs);

        return {
          ...row,
          attr_values: updatedAttrs,
          item_name: autoSku,
          name: autoSku,
        };
      })
    );
  };

  const handleUpdateRowSku = (id: string, newSku: string) => {
    setProductRows((prev) => prev.map((row) => (row.id === id ? { ...row, item_name: newSku } : row)));
  };

  const toggleRowSelect = (id: string) => {
    setProductRows((prev) => prev.map((row) => (row.id === id ? { ...row, selected: !row.selected } : row)));
  };

  const toggleSelectAll = (selectAll: boolean) => {
    setProductRows((prev) => prev.map((row) => (row.is_base ? row : { ...row, selected: selectAll })));
  };

  const newRows = useMemo(() => productRows.filter((r) => !r.is_base), [productRows]);
  const selectedNewRows = useMemo(() => newRows.filter((r) => r.selected), [newRows]);
  const selectedNewCount = useMemo(() => selectedNewRows.length, [selectedNewRows]);

  const activeItem = useMemo(() => {
    if (activeItemId) {
      const found = selectedNewRows.find((r) => r.id === activeItemId);
      if (found) return found;
    }
    return selectedNewRows[0] || null;
  }, [selectedNewRows, activeItemId]);

  const currentProcesses = useMemo(() => {
    if (!activeItem) return processes;
    return itemProcesses[activeItem.id] || processes;
  }, [activeItem, itemProcesses, processes]);

  const handleProcessesChange = (newProcs: ProcessRow[]) => {
    if (activeItem) {
      setItemProcesses((prev) => ({
        ...prev,
        [activeItem.id]: newProcs,
      }));
    }
    setProcesses(newProcs);
  };

  const handleCopyBomToAll = () => {
    if (!activeItem) return;
    const currentBOM = itemProcesses[activeItem.id] || processes;
    const updated: Record<string, ProcessRow[]> = {};
    selectedNewRows.forEach((r) => {
      updated[r.id] = JSON.parse(JSON.stringify(currentBOM));
    });
    setItemProcesses((prev) => ({ ...prev, ...updated }));
    setProcesses(currentBOM);
    toast(`Copied BOM to all ${selectedNewRows.length} new items!`, "ok");
  };

  const activeForm = useMemo(() => {
    if (activeItem) {
      return {
        ...baseData,
        id: null,
        name: activeItem.name || activeItem.item_name,
        item_name: activeItem.item_name,
      };
    }
    return baseData;
  }, [activeItem, baseData]);

  // Duplicate SKU check
  const duplicateSkus = useMemo(() => {
    const counts: Record<string, number> = {};
    productRows.forEach((r) => {
      const isComplete =
        r.is_base ||
        (categoryAttrs.length > 0 &&
          categoryAttrs.every((a) => !!(r.attr_values[String(a.attr_no)] || "").trim()));
      if (isComplete) {
        const sku = r.item_name.trim();
        if (sku) counts[sku] = (counts[sku] || 0) + 1;
      }
    });
    return new Set(Object.keys(counts).filter((k) => counts[k] > 1));
  }, [productRows, categoryAttrs]);

  // Final Bulk Save
  const handleBulkSave = async () => {
    if (!baseProdId || !baseData) {
      toast("Please select a base product.", "err");
      return;
    }

    const itemsToCreate = productRows.filter((i) => i.selected && !i.is_base);
    if (!itemsToCreate.length) {
      toast("Please click '+ Add line' to add at least one new product line.", "err");
      return;
    }

    // Check for empty SKUs in new lines
    for (let i = 0; i < itemsToCreate.length; i++) {
      if (!itemsToCreate[i].item_name.trim()) {
        toast(`Line ${i + 2}: SKU / Item Name cannot be empty.`, "err");
        return;
      }
    }

    // Check duplicate SKUs in selection
    if (duplicateSkus.size > 0) {
      toast(`Duplicate SKUs detected in selected list: ${Array.from(duplicateSkus).join(", ")}. Please make them unique before saving.`, "err");
      return;
    }

    // Validate process rows and nested materials for all selected items
    for (let i = 0; i < itemsToCreate.length; i++) {
      const it = itemsToCreate[i];
      const procs = itemProcesses[it.id] || processes;
      for (let pIdx = 0; pIdx < procs.length; pIdx++) {
        const proc = procs[pIdx];
        if (!proc.process_id) {
          toast(`Item "${it.item_name || i + 2}", Process Step ${pIdx + 1}: Please select a Process Name.`, "err");
          return;
        }
        const mats = proc.materials || [];
        const seenMats = new Set<any>();
        for (let mIdx = 0; mIdx < mats.length; mIdx++) {
          const m = mats[mIdx];
          if (!m.material_id) {
            toast(`Item "${it.item_name || i + 2}", Process Step ${pIdx + 1}, Material ${mIdx + 1}: Please select a Material / Item.`, "err");
            return;
          }
          if (seenMats.has(m.material_id)) {
            toast(
              `Item "${it.item_name || i + 2}", Process Step ${pIdx + 1}: Duplicate material "${m.material_id__label || 'Item'}" cannot be added multiple times in the same process.`,
              "err"
            );
            return;
          }
          seenMats.add(m.material_id);
          const q = Number(m.qty_per_unit);
          if (m.qty_per_unit === "" || m.qty_per_unit === null || isNaN(q) || q <= 0) {
            toast(`Item "${it.item_name || i + 2}", Process Step ${pIdx + 1}, Material ${mIdx + 1}: Quantity must be greater than zero.`, "err");
            return;
          }
        }
      }
    }

    setSaving(true);
    try {
      const payload = {
        base_product_id: baseProdId,
        common_fields: {
          product_type: baseData.product_type || "Finished",
          name: baseData.name || "",
          category_id: baseData.category_id,
          group_id: baseData.group_id,
          uom_id: baseData.uom_id,
          gst_type: baseData.gst_type || "Flat",
          gst_rate: baseData.gst_rate || 0,
          hsn_code: "",
          package_qty: baseData.package_qty || 0,
          min_stock: baseData.min_stock || 0,
          enable_batch: baseData.enable_batch ? 1 : 0,
          default_sales_ledger_id: baseData.default_sales_ledger_id,
          default_purchase_ledger_id: baseData.default_purchase_ledger_id,
        },
        items: itemsToCreate.map((it) => {
          const itProcs = itemProcesses[it.id] || processes;
          return {
            name: it.name,
            item_name: it.item_name.trim(),
            attr_values: it.attr_values,
            product_type: it.product_type,
            processes: itProcs.map((p) => ({
              process_id: p.process_id,
              seq: p.seq,
              uom_id: p.uom_id,
              qty: p.qty || p.unit_qty || 1,
              unit_qty: p.unit_qty || p.qty || 1,
              process_rate: p.process_rate || 0,
              overhead_pct: p.overhead_pct || 0,
              out_status: p.out_status || "WIP",
              materials: (p.materials || []).map((m) => ({
                material_id: m.material_id,
                godown_id: m.godown_id,
                item_type: m.item_type,
                qty_per_unit: m.qty_per_unit,
                uom_id: m.uom_id,
                rate: m.rate,
                rate_pct: m.rate_pct,
              })),
            })),
          };
        }),
        alternate_uoms: baseData.alternate_uoms || [],
        gst_slabs: baseData.gst_slabs || [],
        processes: processes.map((p) => ({
          process_id: p.process_id,
          seq: p.seq,
          uom_id: p.uom_id,
          qty: p.qty || p.unit_qty || 1,
          unit_qty: p.unit_qty || p.qty || 1,
          process_rate: p.process_rate || 0,
          overhead_pct: p.overhead_pct || 0,
          out_status: p.out_status || "WIP",
          materials: (p.materials || []).map((m) => ({
            material_id: m.material_id,
            godown_id: m.godown_id,
            item_type: m.item_type,
            qty_per_unit: m.qty_per_unit,
            uom_id: m.uom_id,
            rate: m.rate,
            rate_pct: m.rate_pct,
          })),
        })),
      };

      const res = await api<any>("/masters/product/bulk-create-from-existing", {
        method: "POST",
        body: payload,
      });

      toast(`Successfully created ${res.count || itemsToCreate.length} products with BOM and Processes!`, "ok");
      onSuccess();
      onClose();
    } catch (e: any) {
      toast(e.message || "Failed to create products in bulk", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="veil">
      <div
        className="drawer"
        style={{
          width: "95vw",
          maxWidth: "1280px",
          display: "flex",
          flexDirection: "column",
          maxHeight: "96vh",
        }}
      >
        {/* Header */}
        <div className="drawer-head" style={{ background: "var(--denim-900, #1e293b)", color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: "1.4rem" }}>⚡</span>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.25rem", color: "#fff" }}>
                Multi Product from Existing · Bulk Creation with BOM & Processes
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--denim-200, #cbd5e1)" }}>
                Generate multiple size/color attribute combinations, auto-populate BOM & process flows, and save all in one transaction.
              </p>
            </div>
          </div>
          <button className="icon-btn" style={{ color: "#fff" }} onClick={onClose} aria-label="Close">
            <Icon name="x" size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="drawer-body" style={{ overflowY: "auto", padding: "18px 24px", display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Step 1: Base Product Picker */}
          <div className="card" style={{ padding: "16px 20px", border: "1px solid var(--line-soft)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--ink)" }}>
                1. Select Base Product / Template
              </span>
              <span className="muted" style={{ fontSize: "0.82rem" }}>
                (Attributes, BOM, and Processes will be loaded automatically)
              </span>
            </div>

            <div style={{ maxWidth: 460 }}>
              <Lookup
                master="product"
                value={baseProdId}
                label={baseProdLabel}
                placeholder="Search base product by SKU or name…"
                autoFocus
                onChange={(id, row) => handleSelectBaseProduct(id, row)}
              />
            </div>

            {loadingBase && (
              <div style={{ marginTop: 12 }}>
                <Skeleton rows={2} />
              </div>
            )}

            {baseData && !loadingBase && (
              <div
                style={{
                  marginTop: 14,
                  padding: "10px 14px",
                  background: "var(--slate-50, #f8fafc)",
                  borderRadius: 6,
                  border: "1px solid var(--line-soft)",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                  gap: 10,
                  fontSize: "0.85rem",
                }}
              >
                <div>
                  <span className="muted" style={{ display: "block", fontSize: "0.72rem" }}>Category</span>
                  <strong>{baseData.category_name || "—"}</strong>
                </div>
                <div>
                  <span className="muted" style={{ display: "block", fontSize: "0.72rem" }}>Product Group</span>
                  <strong>{baseData.group_name || "—"}</strong>
                </div>
                <div>
                  <span className="muted" style={{ display: "block", fontSize: "0.72rem" }}>Main Unit (UOM)</span>
                  <strong>{baseData.uom_name || "—"}</strong>
                </div>
                <div>
                  <span className="muted" style={{ display: "block", fontSize: "0.72rem" }}>Product Type</span>
                  <strong>{baseData.product_type || "Finished"}</strong>
                </div>
                <div>
                  <span className="muted" style={{ display: "block", fontSize: "0.72rem" }}>GST Configuration</span>
                  <strong>
                    {baseData.gst_type === "Slab" ? "Slab-based" : `Flat ${baseData.gst_rate || 0}%`}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Product Lines / Variants Grid */}
          {baseData && (
            <div className="card" style={{ padding: "16px 20px", border: "1px solid var(--line-soft)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div>
                  <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--ink)" }}>
                    2. Product Lines / Variants
                  </span>
                  <span className="muted" style={{ fontSize: "0.82rem", marginLeft: 8 }}>
                    Total: {productRows.length} | New variants to create: {selectedNewCount}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <button
                    type="button"
                    className="btn ghost"
                    style={{ fontSize: "0.8rem", padding: "3px 10px" }}
                    onClick={() => toggleSelectAll(true)}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    style={{ fontSize: "0.8rem", padding: "3px 10px" }}
                    onClick={() => toggleSelectAll(false)}
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              {duplicateSkus.size > 0 && (
                <div
                  style={{
                    background: "#fee2e2",
                    color: "#991b1b",
                    padding: "8px 12px",
                    borderRadius: 4,
                    fontSize: "0.85rem",
                    marginBottom: 10,
                    fontWeight: 600,
                  }}
                >
                  ⚠️ Warning: Duplicate SKUs detected: {Array.from(duplicateSkus).join(", ")}. Please ensure all SKUs are unique.
                </div>
              )}

              <div className="tbl-wrap" style={{ maxHeight: "380px", overflowY: "auto", border: "1px solid var(--line-soft)" }}>
                <table className="tbl grid-tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 44, textAlign: "center" }}>
                        <input
                          type="checkbox"
                          checked={selectedNewCount === newRows.length && newRows.length > 0}
                          onChange={(e) => toggleSelectAll(e.target.checked)}
                        />
                      </th>
                      <th className="sl">Sl No.</th>
                      {categoryAttrs.map((a) => (
                        <th key={a.attr_no}>
                          {a.label}
                          <span style={{ fontSize: "0.72rem", color: "var(--muted)", fontWeight: 400, marginLeft: 4 }}>
                            ({a.mode})
                          </span>
                        </th>
                      ))}
                      <th>Item Name (SKU)</th>
                      <th>Barcode</th>
                      <th style={{ width: 60, textAlign: "center" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productRows.map((row, idx) => {
                      const isBase = !!row.is_base || idx === 0;
                      const isDup = duplicateSkus.has(row.item_name.trim());
                      return (
                        <tr key={row.id} style={{ opacity: row.selected ? 1 : 0.5, background: isBase ? "rgba(0,0,0,0.015)" : undefined }}>
                          <td style={{ textAlign: "center" }}>
                            <input
                              type="checkbox"
                              checked={row.selected}
                              disabled={isBase}
                              onChange={() => toggleRowSelect(row.id)}
                              title={isBase ? "Existing Base Product (Fixed)" : "Select line"}
                              style={{ cursor: isBase ? "not-allowed" : "pointer" }}
                            />
                          </td>
                          <td className="sl">
                            {idx + 1}
                            {isBase && (
                              <span style={{ display: "block", fontSize: "0.68rem", color: "var(--denim-700, #1d4ed8)", fontWeight: 700 }}>
                                (Base)
                              </span>
                            )}
                          </td>
                          {categoryAttrs.map((a) => {
                            const curVal = row.attr_values[String(a.attr_no)] || "";
                            return (
                              <td key={a.attr_no} style={{ minWidth: 120 }}>
                                {a.mode === "List" ? (
                                  <select
                                    value={curVal}
                                    disabled={isBase}
                                    onChange={(e) => handleUpdateRowAttr(row.id, a.attr_no, e.target.value)}
                                    style={{
                                      width: "100%",
                                      padding: "5px 24px 5px 8px",
                                      fontSize: "0.85rem",
                                      borderRadius: 4,
                                      border: "1px solid var(--line)",
                                      backgroundColor: isBase ? "var(--field-bg, rgba(0,0,0,0.03))" : "var(--paper, #fff)",
                                      color: isBase ? "var(--muted)" : "var(--ink)",
                                      cursor: isBase ? "not-allowed" : "pointer",
                                    }}
                                  >
                                    <option value="">Select…</option>
                                    {curVal && !a.options.some((opt) => opt.name === curVal) && (
                                      <option value={curVal}>{curVal}</option>
                                    )}
                                    {a.options.map((opt) => (
                                      <option key={opt.name} value={opt.name}>
                                        {opt.name}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    value={curVal}
                                    readOnly={isBase}
                                    disabled={isBase}
                                    placeholder={a.label}
                                    autoComplete="off"
                                    autoCorrect="off"
                                    autoCapitalize="off"
                                    spellCheck={false}
                                    data-form-type="other"
                                    data-lpignore="true"
                                    onChange={(e) => handleUpdateRowAttr(row.id, a.attr_no, e.target.value)}
                                    style={{
                                      width: "100%",
                                      padding: "5px 8px",
                                      fontSize: "0.85rem",
                                      borderRadius: 4,
                                      border: "1px solid var(--line)",
                                      background: isBase ? "var(--field-bg, rgba(0,0,0,0.03))" : "var(--paper, #fff)",
                                      color: isBase ? "var(--muted)" : "var(--ink)",
                                      cursor: isBase ? "not-allowed" : "text",
                                    }}
                                  />
                                )}
                              </td>
                            );
                          })}
                          <td style={{ minWidth: 180 }}>
                            <input
                              type="text"
                              value={row.item_name}
                              readOnly={isBase}
                              disabled={isBase}
                              autoComplete="off"
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              data-form-type="other"
                              data-lpignore="true"
                              onChange={(e) => handleUpdateRowSku(row.id, e.target.value)}
                              className={isDup || !row.item_name.trim() ? "err" : ""}
                              style={{
                                width: "100%",
                                padding: "5px 8px",
                                fontSize: "0.88rem",
                                fontWeight: 600,
                                background: isBase ? "var(--field-bg, rgba(0,0,0,0.03))" : undefined,
                                color: isBase ? "var(--muted)" : "var(--ink)",
                                cursor: isBase ? "not-allowed" : "text",
                              }}
                              placeholder="Item Name (SKU)"
                            />
                          </td>
                          <td style={{ minWidth: 160 }}>
                            <input
                              readOnly
                              tabIndex={-1}
                              value={isBase ? (baseData?.barcode || "Existing") : "Generated on save"}
                              style={{
                                width: "100%",
                                padding: "5px 8px",
                                fontSize: "0.85rem",
                                background: "var(--field-bg, rgba(0,0,0,0.03))",
                                color: "var(--muted)",
                                border: "1px solid var(--line)",
                                borderRadius: 4,
                              }}
                            />
                          </td>
                          <td style={{ textAlign: "center" }}>
                            {isBase ? (
                              <span className="muted" style={{ fontSize: "0.78rem", fontStyle: "italic" }} title="Existing Base Product (Fixed)">
                                Fixed
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="icon-btn del"
                                title="Delete line"
                                onClick={() => handleRemoveLine(row.id)}
                              >
                                <Icon name="trash" size={15} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn ghost"
                  style={{ fontSize: "0.82rem", padding: "4px 12px", display: "inline-flex", alignItems: "center", gap: 6 }}
                  onClick={handleAddLine}
                >
                  <Icon name="plus" size={14} />
                  Add line
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Process Definition with BOM */}
          {baseData && (
            <div className="card" style={{ padding: "16px 20px", border: "1px solid var(--line-soft)" }}>
              {selectedNewRows.length === 0 ? (
                <div
                  style={{
                    padding: "20px",
                    background: "var(--bg-subtle, #f8fafc)",
                    borderRadius: 6,
                    border: "1px dashed var(--line-soft)",
                    textAlign: "center",
                    color: "var(--ink-light)",
                  }}
                >
                  <p style={{ margin: 0, fontWeight: 600 }}>
                    Click <b>"+ Add line"</b> above to add new product variants.
                  </p>
                  <p style={{ margin: "4px 0 0", fontSize: "0.85rem" }}>
                    Each variant's BOM will be automatically populated from base product (<b>{baseData.item_name}</b>), and its name will appear in <b>Components of</b>.
                  </p>
                </div>
              ) : (
                <>
                  {selectedNewRows.length > 1 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 14,
                        flexWrap: "wrap",
                        gap: 10,
                        padding: "10px 14px",
                        background: "var(--bg-subtle, #f1f5f9)",
                        borderRadius: 6,
                        border: "1px solid var(--line-soft)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--ink)" }}>
                          Configuring BOM for Variant:
                        </span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {selectedNewRows.map((r, idx) => {
                            const isAct = r.id === activeItem?.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                style={{
                                  padding: "5px 12px",
                                  fontSize: "0.82rem",
                                  fontWeight: isAct ? 700 : 500,
                                  borderRadius: 6,
                                  background: isAct ? "var(--primary, #0284c7)" : "#ffffff",
                                  color: isAct ? "#ffffff" : "var(--ink)",
                                  border: `1px solid ${isAct ? "var(--primary, #0284c7)" : "var(--line-soft)"}`,
                                  cursor: "pointer",
                                  boxShadow: isAct ? "0 1px 3px rgba(0,0,0,0.15)" : "none",
                                  transition: "all 0.15s ease",
                                }}
                                onClick={() => setActiveItemId(r.id)}
                              >
                                #{idx + 1} · {r.item_name || "(New Line)"}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: "0.8rem", padding: "4px 10px", display: "flex", alignItems: "center", gap: 5 }}
                        onClick={handleCopyBomToAll}
                        title="Copy current BOM configuration to all other selected variants"
                      >
                        <span>📋</span> Copy this BOM to all variants
                      </button>
                    </div>
                  )}

                  {selectedNewRows.length === 1 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 12,
                        padding: "8px 14px",
                        background: "var(--bg-subtle, #f1f5f9)",
                        borderRadius: 6,
                        border: "1px solid var(--line-soft)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--ink)" }}>
                          BOM & Materials for:
                        </span>
                        <span
                          style={{
                            fontWeight: 700,
                            color: "var(--primary, #0284c7)",
                            background: "#fff",
                            padding: "2px 10px",
                            borderRadius: 4,
                            border: "1px solid var(--line-soft)",
                          }}
                        >
                          {activeItem?.item_name || "(New Variant)"}
                        </span>
                        <span style={{ fontSize: "0.78rem", color: "var(--ink-light)" }}>
                          (Auto-populated from parent product)
                        </span>
                      </div>
                    </div>
                  )}

                  <ProcessBomGrid
                    rows={currentProcesses}
                    onChange={handleProcessesChange}
                    form={activeForm}
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="drawer-foot" style={{ padding: "14px 24px", borderTop: "1px solid var(--line-soft)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            {newRows.length > 0 ? (
              <span style={{ fontSize: "0.9rem", color: "var(--ink)", fontWeight: 600 }}>
                Selected to create: <strong style={{ color: "var(--denim-600, #2563eb)" }}>{selectedNewCount}</strong> / {newRows.length} new lines
              </span>
            ) : (
              <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                Click <b>+ Add line</b> to create new variants from this base product.
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <Btn className="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Btn>
            <button
              type="button"
              className="btn tape"
              disabled={saving || selectedNewCount === 0 || duplicateSkus.size > 0}
              onClick={handleBulkSave}
              style={{
                padding: "8px 24px",
                fontWeight: 700,
                fontSize: "0.95rem",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              {saving ? (
                <>Saving {selectedNewCount} Products…</>
              ) : (
                <>
                  <Icon name="check" size={18} />
                  Save ({selectedNewCount}) Products
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
