import { useEffect } from "react";
import Icon from "./Icons";

export interface DeleteConfirmModalProps {
  title?: string;
  itemName: string;
  itemType?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmModal({
  title,
  itemName,
  itemType = "item",
  busy = false,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div
      className="veil center"
      onClick={() => {
        if (!busy) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-confirm-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(440px, 92vw)",
          background: "var(--surface, #fff)",
          color: "var(--ink, #1e293b)",
          borderRadius: 12,
          border: "1px solid var(--line-soft, #e2e8f0)",
          boxShadow: "0 20px 50px rgba(15, 23, 42, 0.28)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            background: "var(--denim-900, #1e293b)",
            color: "#fff",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: "rgba(239, 68, 68, 0.18)",
                color: "#fca5a5",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="trash" size={17} />
            </span>
            <h3 id="delete-confirm-title" style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#fff" }}>
              {title || `Delete ${itemType}`}
            </h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            style={{ color: "#fff" }}
            disabled={busy}
            onClick={onCancel}
            aria-label="Close"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div style={{ padding: "20px 20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ margin: 0, fontSize: "0.95rem", lineHeight: 1.5, color: "var(--ink, #1e293b)" }}>
            Are you sure you want to delete{" "}
            <strong style={{ wordBreak: "break-word" }}>{itemName}</strong>?
          </p>
          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--muted, #64748b)" }}>
            This {itemType.toLowerCase()} will be deactivated and removed from the active list.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 10,
            padding: "12px 20px 16px",
            borderTop: "1px solid var(--line-soft, #e2e8f0)",
          }}
        >
          <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onConfirm}
            style={{
              background: "var(--red, #dc2626)",
              borderColor: "var(--red, #dc2626)",
              color: "#fff",
            }}
          >
            <Icon name="trash" size={15} />
            {busy ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
