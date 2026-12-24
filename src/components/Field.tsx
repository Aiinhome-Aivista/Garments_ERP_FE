import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import Lookup from "./Lookup";
import { useApp } from "../store";

export interface FieldDef {
  name: string;
  label: string;
  type: string;
  ref?: string;
  options?: string[];
  required?: boolean;
  help?: string;
  default?: any;
  show_if?: Record<string, any[]>;
  filter?: Record<string, any>;
  depends?: string;
  unique?: boolean;
  no_empty?: boolean;
  full?: boolean;
  disabled?: boolean;
}

export const showIf = (f: FieldDef, form: Record<string, any>): boolean =>
  !f.show_if || Object.entries(f.show_if).every(([k, vals]) => vals.includes(form[k]));

export interface InputProps {
  f: FieldDef;
  value: any;
  label?: string;
  onChange: (val: any, row?: any) => void;
  form?: Record<string, any>;
  compact?: boolean;
  invalid?: boolean;
  disabled?: boolean;
}

const INDIA_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

function AutoTextarea({ value, disabled, invalid, onChange }: { value: string; disabled?: boolean; invalid?: boolean; onChange: (val: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      className={invalid ? "err" : ""}
      style={{ minHeight: 0, height: "auto", resize: "none", overflow: "hidden" }}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Bare input for a field definition (used in forms and grid cells). */
export function Input({ f, value, label, onChange, compact, invalid, disabled }: InputProps) {
  const { meta } = useApp();
  const v = value ?? "";
  const set = (x: any, row?: any) => onChange(x, row);

  switch (f.type) {
    case "ref":
      return (
        <Lookup
          master={f.ref!}
          value={value}
          label={label}
          filter={f.filter || {}}
          quickAdd={!!meta?.masters?.[f.ref!]?.quick_add}
          disabled={disabled}
          invalid={invalid}
          onChange={(id: any, row: any) => set(id, row)}
          placeholder={compact ? "" : "Search…"}
        />
      );
    case "select": {
      const baseOpts = (f.options || []).filter(Boolean);
      const opts = v && !baseOpts.includes(v) ? [v, ...baseOpts] : baseOpts;
      return (
        <select
          value={v || (f.no_empty ? f.default || opts[0] : "")}
          disabled={disabled}
          className={invalid ? "err" : ""}
          onChange={(e) => set(e.target.value || null)}
        >
          {!f.no_empty && <option value="">Select…</option>}
          {opts.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    }
    case "radio": {
      const opts = (f.options || []).filter(Boolean);
      const curVal = v || f.default || opts[0];
      return (
        <div style={{ display: "flex", gap: "24px", alignItems: "center", paddingTop: "6px", paddingBottom: "4px" }}>
          {opts.map((opt) => (
            <label
              key={opt}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                cursor: disabled ? "not-allowed" : "pointer",
                fontWeight: 600,
                fontSize: "13.5px",
                color: "var(--ink)",
                userSelect: "none",
              }}
            >
              <input
                type="radio"
                name={f.name}
                value={opt}
                checked={curVal === opt}
                disabled={disabled}
                onChange={() => set(opt)}
                style={{
                  cursor: disabled ? "not-allowed" : "pointer",
                  width: "16px",
                  height: "16px",
                  margin: 0,
                  accentColor: "var(--tape, #f59e0b)",
                }}
              />
              <span>{opt}</span>
            </label>
          ))}
        </div>
      );
    }
    case "textarea":
      return <textarea value={v} disabled={disabled} onChange={(e) => set(e.target.value)} />;
    case "bool":
      return <input type="checkbox" checked={!!value} disabled={disabled} onChange={(e) => set(e.target.checked)} />;
    case "toggle": {
      const isChecked = !!value;
      return (
        <div
          role="switch"
          aria-checked={isChecked}
          tabIndex={disabled ? -1 : 0}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              set(isChecked ? 0 : 1);
            }
          }}
          onClick={() => {
            if (!disabled) set(isChecked ? 0 : 1);
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "10px",
            userSelect: "none",
            cursor: disabled ? "not-allowed" : "pointer",
            outline: "none",
          }}
        >
          <div
            style={{
              width: "44px",
              height: "24px",
              borderRadius: "12px",
              background: isChecked ? "var(--tape, #f59e0b)" : "#cbd5e1",
              transition: "background 0.2s ease",
              position: "relative",
              padding: "2px",
              boxShadow: isChecked ? "0 2px 5px rgba(245, 158, 11, 0.4)" : "inset 0 1px 2px rgba(0,0,0,0.1)",
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: "20px",
                height: "20px",
                borderRadius: "50%",
                background: "#ffffff",
                boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
                transform: isChecked ? "translateX(20px)" : "translateX(0px)",
                transition: "transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
              }}
            />
          </div>
          <span
            style={{
              fontWeight: 700,
              fontSize: "12px",
              letterSpacing: "0.5px",
              color: isChecked ? "var(--tape, #d97706)" : "#64748b",
            }}
          >
            {isChecked ? "ON" : "OFF"}
          </span>
        </div>
      );
    }
    case "int":
    case "decimal":
      return (
        <input
          inputMode="decimal"
          className={"n " + (invalid ? "err" : "")}
          value={v === 0 ? "" : v}
          placeholder="0"
          disabled={disabled}
          onChange={(e) => /^-?\d*\.?\d*$/.test(e.target.value) && set(e.target.value)}
        />
      );
    case "date":
      return (
        <input
          type="date"
          value={v ? String(v).slice(0, 10) : ""}
          disabled={disabled}
          className={invalid ? "err" : ""}
          onChange={(e) => set(e.target.value || null)}
        />
      );
    case "readonly":
      return (
        <input
          value={v || ""}
          readOnly
          tabIndex={-1}
          placeholder=""
          style={{ background: "var(--field-bg, rgba(0,0,0,0.03))", cursor: "not-allowed", caretColor: "transparent" }}
        />
      );
    default:
      if (f.name === "address" && !compact) {
        return <AutoTextarea value={v} disabled={disabled} invalid={invalid} onChange={set} />;
      }
      if (f.name === "state" && !compact) {
        const opts = v && !INDIA_STATES.includes(v) ? [v, ...INDIA_STATES] : INDIA_STATES;
        return (
          <select value={v} disabled={disabled} className={invalid ? "err" : ""} onChange={(e) => set(e.target.value || null)}>
            <option value="">Select…</option>
            {opts.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        );
      }
      return (
        <input
          value={v}
          disabled={disabled}
          tabIndex={disabled ? -1 : undefined}
          style={disabled ? { cursor: "not-allowed", caretColor: "transparent", pointerEvents: "none" } : undefined}
          className={invalid ? "err" : ""}
          onChange={(e) => set(e.target.value)}
        />
      );
  }
}

export interface FieldProps {
  f: FieldDef;
  form: Record<string, any>;
  setForm: React.Dispatch<React.SetStateAction<any>>;
  error?: string;
  disabled?: boolean;
  clearError?: () => void;
}

export function Field({ f, form, setForm, error, disabled, clearError }: FieldProps) {
  if (!showIf(f, form)) return null;
  if (f.type === "attrs") return <AttrPanel f={f} form={form} setForm={setForm} disabled={disabled} />;

  const isFieldDisabled = disabled || !!f.disabled;

  const set = (val: any, row?: any) => {
    setForm((p: any) => {
      const next: any = {
        ...p,
        [f.name]: val,
        [f.name + "__label"]: row ? row.label || row.name : undefined,
      };
      if (f.name === "product_type") {
        if (val === "Finished" || val === "Semi-Finished") {
          next.name = "";
        }
      }
      if (f.name === "product_id" && row && row.uom_id && !p.uom_id) {
        next.uom_id = row.uom_id;
        next.uom_id__label = row.uom_id__label || row.uom__label;
      }
      return next;
    });
    if (clearError) clearError();
  };

  const isFull = f.type === "textarea" || !!f.full || f.type === "radio";

  if (f.type === "toggle") {
    return (
      <div
        className={"fld" + (isFull ? " full" : "")}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "6px",
          font: "600 13px var(--f-body)",
          color: "var(--muted)",
        }}
      >
        <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--ink, #1e293b)" }}>
          {f.label}
          {f.required && <span className="req" style={{ color: "var(--red)" }}> *</span>}
        </span>
        <div style={{ padding: "4px 0", display: "flex", alignItems: "center" }}>
          <Input
            f={f}
            value={form[f.name]}
            label={form[f.name + "__label"]}
            onChange={set}
            form={form}
            invalid={!!error}
            disabled={isFieldDisabled}
          />
        </div>
        {error ? (
          <span className="hint" style={{ color: "var(--red)", fontSize: "12px", fontWeight: 500 }}>
            {error}
          </span>
        ) : f.help ? (
          <span className="hint" style={{ color: "var(--muted, #64748b)", fontSize: "12px", fontWeight: 500 }}>
            {f.help}
          </span>
        ) : null}
      </div>
    );
  }

  if (f.type === "radio") {
    return (
      <div className={"fld" + (isFull ? " full" : "")}>
        <span>
          {f.label}
          {f.required && <span className="req"> *</span>}
        </span>
        <Input f={f} value={form[f.name]} label={form[f.name + "__label"]} onChange={set} form={form} invalid={!!error} disabled={isFieldDisabled} />
        {error ? <span className="hint" style={{ color: "var(--red)" }}>{error}</span> : f.help && <span className="hint">{f.help}</span>}
      </div>
    );
  }

  const Tag = isFieldDisabled ? "div" : "label";

  return (
    <Tag className={"fld" + (isFull ? " full" : "")} style={isFieldDisabled ? { cursor: "not-allowed" } : undefined}>
      <span>
        {f.label}
        {f.required && <span className="req"> *</span>}
      </span>
      <Input f={f} value={form[f.name]} label={form[f.name + "__label"]} onChange={set} form={form} invalid={!!error} disabled={isFieldDisabled} />
      {error ? <span className="hint" style={{ color: "var(--red)" }}>{error}</span> : f.help && <span className="hint">{f.help}</span>}
    </Tag>
  );
}

/** Product attribute panel: fields come from the chosen category's attribute definition. */
function AttrPanel({ f, form, setForm, disabled }: { f: FieldDef; form: Record<string, any>; setForm: React.Dispatch<React.SetStateAction<any>>; disabled?: boolean }) {
  const [attrs, setAttrs] = useState<any[]>([]);
  const [attrsLoaded, setAttrsLoaded] = useState(false);
  const cat = form[f.depends || ""];

  useEffect(() => {
    if (!cat) {
      setAttrs([]);
      setAttrsLoaded(true);
      return;
    }
    setAttrsLoaded(false);
    api(`/masters/product_category/${cat}`, { quiet: true })
      .then((c) => {
        setAttrs(c.attributes || []);
        setAttrsLoaded(true);
      })
      .catch(() => {
        setAttrs([]);
        setAttrsLoaded(true);
      });
  }, [cat]);

  const vals = form[f.name] || {};
  const setVal = (no: number | string, v: any) =>
    setForm((p: any) => ({ ...p, [f.name]: { ...(p[f.name] || {}), [no]: v } }));

  const isOthers = form.product_type === "Others";
  const groupName = (form.group_id__label || "").toString().trim();
  const attrParts = attrs.map((a) => (vals[a.attr_no] || "").toString().trim()).filter(Boolean);
  const preview = [groupName, ...attrParts].filter(Boolean).join("-");

  useEffect(() => {
    if (!attrsLoaded) return;
    if (form.item_name !== preview) {
      setForm((p: any) => ({
        ...p,
        item_name: preview,
        ...(!isOthers ? { name: preview } : {}),
      }));
    }
  }, [attrsLoaded, preview, form.item_name, isOthers, setForm]);

  if (!cat) return <div className="full muted">Pick a category to fill in its attributes.</div>;

  return (
    <div className="full">
      <div className="grid">
        {attrs.map((a) => (
          <label className="fld" key={a.attr_no}>
            <span>
              {a.label} <span className="req">*</span>
            </span>
            {a.mode === "List" ? (
              <Lookup
                master="generic"
                filter={{ type_id: a.generic_type_id }}
                quickAdd
                value={vals[a.attr_no] ? 1 : null}
                label={vals[a.attr_no] || ""}
                disabled={disabled}
                onChange={(_id: any, row: any) => setVal(a.attr_no, row ? row.name : "")}
              />
            ) : (
              <input
                type="text"
                value={vals[a.attr_no] || ""}
                disabled={disabled}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-form-type="other"
                data-lpignore="true"
                onChange={(e) => setVal(a.attr_no, e.target.value)}
              />
            )}
          </label>
        ))}
      </div>
      {!attrs.length && <div className="muted">This category has no attributes.</div>}
      <div className="muted" style={{ marginTop: 8 }}>
        Item name will be: <b style={{ color: "var(--ink)" }}>{preview || "—"}</b>
      </div>
    </div>
  );
}
