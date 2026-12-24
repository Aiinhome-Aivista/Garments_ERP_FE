import React, { useState, useMemo, useEffect } from 'react';

export function ExcelFilter({
  rows,
  column,
  filters,
  setFilters,
  options,
  loading,
}: {
  rows: any[];
  column: string;
  filters: Record<string, any>;
  setFilters: (f: any) => void;
  options?: { value: string; label: string }[];
  loading?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [accumulated, setAccumulated] = useState<Set<string>>(new Set());
  const [labels, setLabels] = useState<Record<string, string>>({});

  useEffect(() => {
    setSearch("");
  }, [column]);

  useEffect(() => {
    if (options) return;
    if (!rows) return;
    setAccumulated((prev) => {
      const next = new Set(prev);
      rows.forEach((r) => {
        const val = String(r[column] || "");
        if (val) next.add(val);
      });
      return next;
    });
    setLabels((prev) => {
      const next = { ...prev };
      rows.forEach((r) => {
        const val = String(r[column] || "");
        if (!next[val]) {
          const lbl = r[column + "__label"];
          if (lbl !== undefined && lbl !== null) {
            next[val] = String(lbl);
          } else if (typeof r[column] === "boolean") {
            next[val] = r[column] ? "Yes" : "No";
          }
        }
      });
      return next;
    });
  }, [rows, column]);

  const optionLabels = useMemo(() => {
    if (!options) return labels;
    const map: Record<string, string> = {};
    options.forEach((o) => {
      map[o.value] = o.label;
    });
    return map;
  }, [options, labels]);

  const allValues = useMemo(() => {
    if (options) {
      return options.map((o) => o.value);
    }
    return Array.from(accumulated).sort();
  }, [options, accumulated]);

  const filteredValues = useMemo(() => {
    return allValues.filter((v) => {
      const displayVal = optionLabels[v] || v;
      return displayVal.toLowerCase().includes(search.toLowerCase());
    });
  }, [allValues, search, optionLabels]);

  const currentSelection: string[] | null = filters[column] || null;
  const isAllSelected = currentSelection === null;

  const toggleAll = () => {
    if (isAllSelected) {
      setFilters({ ...filters, [column]: [] }); // select none
    } else {
      const newFilters = { ...filters };
      delete newFilters[column]; // select all
      setFilters(newFilters);
    }
  };

  const toggleVal = (val: string) => {
    let sel = currentSelection === null ? [...allValues] : [...currentSelection];
    if (sel.includes(val)) {
      sel = sel.filter((v) => v !== val);
    } else {
      sel.push(val);
    }

    if (sel.length === allValues.length) {
      const newFilters = { ...filters };
      delete newFilters[column];
      setFilters(newFilters);
    } else {
      setFilters({ ...filters, [column]: sel });
    }
  };

  return (
    <div style={{ minWidth: 220, padding: "8px", display: "flex", flexDirection: "column", gap: 8 }}>
      <input
        autoFocus
        placeholder="Search here"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ width: "100%", padding: "6px", paddingLeft: "28px", fontSize: 14 }}
      />
      <div style={{ maxHeight: 200, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
        {loading ? (
          <div style={{ color: "var(--muted)", fontSize: 13, padding: "4px 0" }}>Loading...</div>
        ) : (
          <>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={isAllSelected}
                onChange={toggleAll}
                style={{ width: "auto", margin: 0 }}
              />
              (Select All)
            </label>
            {filteredValues.map((v) => {
              const checked = currentSelection === null || currentSelection.includes(v);
              const displayVal = optionLabels[v] || v;
              return (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleVal(v)}
                    style={{ width: "auto", margin: 0 }}
                  />
                  {displayVal || "(Blank)"}
                </label>
              );
            })}
            {filteredValues.length === 0 && (
              <div style={{ color: "var(--muted)", fontSize: 13, padding: "4px 0" }}>No matches</div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
