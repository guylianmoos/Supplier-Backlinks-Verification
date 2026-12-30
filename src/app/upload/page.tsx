"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";

interface ImportSummary {
  totalFilesProcessed: number;
  totalSheetsProcessed: number;
  totalRowsExtracted: number;
  newPlacements: number;
  existingPlacements: number;
  changedRecords: number;
  duplicateRows: number;
  excludedRows: number;
  awaitingDelivery: number;
  errors: number;
  trafficOrdersExcluded: number;
}

interface DedupResult {
  row: {
    sourceUrl?: string;
    targetUrl?: string;
    anchor?: string;
    quantity?: number;
    linkType?: string;
    status?: string;
    orderDate?: string;
    sheetName: string;
    rowNumber: number;
    isTrafficOrder: boolean;
    isSubtotal: boolean;
    isSectionHeader: boolean;
    sectionType?: string;
  };
  category: string;
  existingPlacementId?: string;
  changes?: Record<string, { old: unknown; new: unknown }>;
  reason?: string;
}

interface SheetClassification {
  sheetName: string;
  type: string;
  sections?: Array<{
    type: string;
    orderDate?: string;
    sectionLabel?: string;
  }>;
}

interface ImportPreview {
  batchId: string;
  filename: string;
  fileHash: string;
  isDuplicateFile: boolean;
  sheets: SheetClassification[];
  rows: DedupResult[];
  summary: ImportSummary;
}

interface Supplier {
  id: string;
  name: string;
}

interface Project {
  id: string;
  name: string;
  domain: string;
}

export default function UploadPage() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [previews, setPreviews] = useState<ImportPreview[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [expandedCategory, setExpandedCategory] = useState<string | null>("new");
  const [error, setError] = useState<string | null>(null);
  const [googleSheetUrl, setGoogleSheetUrl] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/suppliers").then((r) => r.json()),
      fetch("/api/projects").then((r) => r.json()),
    ]).then(([s, p]) => {
      setSuppliers(Array.isArray(s) ? s : []);
      setProjects(Array.isArray(p) ? p : []);
    });
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const droppedFiles = Array.from(e.dataTransfer.files).filter((f) =>
      /\.(xlsx|xls|csv|pdf|docx)$/i.test(f.name)
    );
    setFiles((prev) => [...prev, ...droppedFiles]);
  }, []);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) {
        setFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
      }
    },
    []
  );

  const handleUpload = async () => {
    if (files.length === 0 && !googleSheetUrl.trim()) return;
    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append("files", file);
      }
      if (googleSheetUrl.trim()) {
        formData.append("googleSheetUrl", googleSheetUrl.trim());
      }
      if (selectedSupplier) {
        formData.append("supplierId", selectedSupplier);
      }

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Upload failed");
      }

      const data = await res.json();
      setPreviews(data.previews);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleConfirm = async (batchId: string) => {
    let supplierId = selectedSupplier;

    if (!supplierId && newSupplierName) {
      const res = await fetch("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSupplierName }),
      });
      const supplier = await res.json();
      supplierId = supplier.id;
      setSelectedSupplier(supplierId);
      setSuppliers((prev) => [...prev, supplier]);
    }

    if (!supplierId) {
      setError("Select or create a supplier before confirming");
      return;
    }

    setConfirming(true);
    setError(null);

    try {
      const res = await fetch(`/api/import/${batchId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId,
          projectId: selectedProject || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Confirm failed");
      }

      const result = await res.json();
      alert(
        `Import confirmed: ${result.placementsCreated} placements created, ${result.orderLinesCreated} order lines created.`
      );
      router.push("/placements");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirm failed");
    } finally {
      setConfirming(false);
    }
  };

  const handleCancel = async (batchId: string) => {
    await fetch(`/api/import/${batchId}`, { method: "DELETE" });
    setPreviews([]);
    setFiles([]);
  };

  // Preview mode
  if (previews.length > 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Import Preview</h1>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {/* Supplier/Project selection */}
        <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6">
          <h2 className="font-semibold mb-3">Assign to</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">
                Supplier
              </label>
              {suppliers.length > 0 ? (
                <select
                  value={selectedSupplier}
                  onChange={(e) => setSelectedSupplier(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="New supplier name"
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                />
              )}
              {suppliers.length > 0 && !selectedSupplier && (
                <input
                  type="text"
                  placeholder="Or create new supplier"
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm mt-2"
                />
              )}
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">
                Project (optional)
              </label>
              <select
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
              >
                <option value="">Select project...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.domain})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {previews.map((preview) => (
          <div key={preview.batchId} className="mb-8">
            {/* File info */}
            <div className="bg-white rounded-lg border border-gray-200 p-4 mb-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">{preview.filename}</h2>
                  <p className="text-sm text-gray-500">
                    {preview.sheets.length} sheet(s):{" "}
                    {preview.sheets
                      .map((s) => `${s.sheetName} (${s.type})`)
                      .join(", ")}
                  </p>
                </div>
                {preview.isDuplicateFile && (
                  <span className="bg-amber-100 text-amber-700 px-3 py-1 rounded-full text-xs font-medium">
                    Duplicate File
                  </span>
                )}
              </div>
            </div>

            {/* Summary cards */}
            <div className="grid grid-cols-3 md:grid-cols-6 gap-3 mb-4">
              <SummaryCard
                label="Total Rows"
                value={preview.summary.totalRowsExtracted}
              />
              <SummaryCard
                label="New"
                value={preview.summary.newPlacements}
                color="bg-green-50 text-green-700"
                onClick={() => setExpandedCategory("new")}
              />
              <SummaryCard
                label="Existing"
                value={preview.summary.existingPlacements}
                color="bg-blue-50 text-blue-700"
                onClick={() => setExpandedCategory("existing")}
              />
              <SummaryCard
                label="Changed"
                value={preview.summary.changedRecords}
                color="bg-amber-50 text-amber-700"
                onClick={() => setExpandedCategory("changed")}
              />
              <SummaryCard
                label="Duplicates"
                value={preview.summary.duplicateRows}
                color="bg-red-50 text-red-700"
                onClick={() => setExpandedCategory("duplicate")}
              />
              <SummaryCard
                label="Awaiting Delivery"
                value={preview.summary.awaitingDelivery}
                color="bg-purple-50 text-purple-700"
                onClick={() => setExpandedCategory("awaiting-delivery")}
              />
              <SummaryCard
                label="Traffic (excluded)"
                value={preview.summary.trafficOrdersExcluded}
                color="bg-gray-50 text-gray-500"
                onClick={() => setExpandedCategory("excluded")}
              />
              <SummaryCard
                label="Other Excluded"
                value={preview.summary.excludedRows}
                color="bg-gray-50 text-gray-500"
                onClick={() => setExpandedCategory("excluded")}
              />
            </div>

            {/* Detailed rows by category */}
            <div className="bg-white rounded-lg border border-gray-200 mb-4">
              {[
                "new",
                "existing",
                "changed",
                "duplicate",
                "awaiting-delivery",
                "excluded",
              ].map((cat) => {
                const rows = preview.rows.filter((r) => r.category === cat);
                if (rows.length === 0) return null;
                return (
                  <CategorySection
                    key={cat}
                    category={cat}
                    rows={rows}
                    expanded={expandedCategory === cat}
                    onToggle={() =>
                      setExpandedCategory(
                        expandedCategory === cat ? null : cat
                      )
                    }
                  />
                );
              })}
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={() => handleConfirm(preview.batchId)}
                disabled={confirming || preview.isDuplicateFile}
                className="bg-blue-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {confirming ? "Confirming..." : "Confirm Import"}
              </button>
              <button
                onClick={() => handleCancel(preview.batchId)}
                className="border border-gray-300 text-gray-700 px-6 py-2 rounded-lg text-sm font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Upload mode
  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Upload Files</h1>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      <div
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        className="border-2 border-dashed border-gray-300 rounded-lg p-12 text-center hover:border-blue-400 transition-colors"
      >
        <p className="text-gray-500 mb-1">
          Drag & drop files here, or click to browse
        </p>
        <p className="text-gray-400 text-xs mb-4">
          Excel (.xlsx/.xls), CSV, Word (.docx) and PDF
        </p>
        <input
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.pdf,.docx"
          onChange={handleFileSelect}
          className="hidden"
          id="file-input"
        />
        <label
          htmlFor="file-input"
          className="bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 cursor-pointer"
        >
          Browse Files
        </label>
      </div>

      <div className="mt-4 bg-white rounded-lg border border-gray-200 p-4">
        <label
          htmlFor="gsheet-url"
          className="block text-sm font-medium mb-1"
        >
          …or import from a Google Sheets link
        </label>
        <p className="text-xs text-gray-400 mb-2">
          The sheet must be shared as “Anyone with the link” (Viewer).
        </p>
        <div className="flex gap-2">
          <input
            id="gsheet-url"
            type="url"
            value={googleSheetUrl}
            onChange={(e) => setGoogleSheetUrl(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
          <button
            onClick={handleUpload}
            disabled={uploading || !googleSheetUrl.trim()}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {uploading ? "Processing…" : "Import link"}
          </button>
        </div>
      </div>

      {files.length > 0 && (
        <div className="mt-6">
          <h2 className="font-semibold mb-3">
            Selected Files ({files.length})
          </h2>
          <ul className="bg-white rounded-lg border border-gray-200 divide-y divide-gray-100">
            {files.map((file, i) => (
              <li
                key={i}
                className="flex items-center justify-between px-4 py-3"
              >
                <div>
                  <span className="font-medium text-sm">{file.name}</span>
                  <span className="text-gray-500 text-xs ml-2">
                    ({(file.size / 1024).toFixed(0)} KB)
                  </span>
                </div>
                <button
                  onClick={() =>
                    setFiles((prev) => prev.filter((_, j) => j !== i))
                  }
                  className="text-red-500 text-sm hover:underline"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>

          <button
            onClick={handleUpload}
            disabled={uploading}
            className="mt-4 bg-blue-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {uploading ? "Processing..." : "Upload & Analyze"}
          </button>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  color,
  onClick,
}: {
  label: string;
  value: number;
  color?: string;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg p-3 text-left ${color || "bg-white"} border border-gray-200 hover:ring-2 hover:ring-blue-200`}
    >
      <div className="text-xs opacity-70 mb-1">{label}</div>
      <div className="text-xl font-bold">{value}</div>
    </button>
  );
}

function CategorySection({
  category,
  rows,
  expanded,
  onToggle,
}: {
  category: string;
  rows: DedupResult[];
  expanded: boolean;
  onToggle: () => void;
}) {
  const labels: Record<string, string> = {
    new: "New Placements",
    existing: "Already Existing",
    changed: "Changed Records",
    duplicate: "Duplicates",
    "awaiting-delivery": "Awaiting Delivery",
    excluded: "Excluded",
  };

  const colors: Record<string, string> = {
    new: "text-green-700",
    existing: "text-blue-700",
    changed: "text-amber-700",
    duplicate: "text-red-700",
    "awaiting-delivery": "text-purple-700",
    excluded: "text-gray-500",
  };

  return (
    <div className="border-b border-gray-100 last:border-b-0">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50"
      >
        <span className={`font-medium text-sm ${colors[category] || ""}`}>
          {labels[category] || category} ({rows.length})
        </span>
        <span className="text-gray-400">{expanded ? "-" : "+"}</span>
      </button>
      {expanded && (
        <div className="px-4 pb-3">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="pb-2 pr-3">Sheet</th>
                  <th className="pb-2 pr-3">Row</th>
                  <th className="pb-2 pr-3">Source URL</th>
                  <th className="pb-2 pr-3">Target</th>
                  <th className="pb-2 pr-3">Anchor</th>
                  <th className="pb-2 pr-3">Type</th>
                  <th className="pb-2">Info</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 100).map((r, i) => (
                  <tr key={i} className="border-b border-gray-50">
                    <td className="py-1.5 pr-3 text-gray-500">
                      {r.row.sheetName}
                    </td>
                    <td className="py-1.5 pr-3 text-gray-500">
                      {r.row.rowNumber}
                    </td>
                    <td className="py-1.5 pr-3 max-w-[200px] truncate">
                      {r.row.sourceUrl || "-"}
                    </td>
                    <td className="py-1.5 pr-3 max-w-[150px] truncate">
                      {r.row.targetUrl || "-"}
                    </td>
                    <td className="py-1.5 pr-3 max-w-[100px] truncate">
                      {r.row.anchor || "-"}
                    </td>
                    <td className="py-1.5 pr-3">{r.row.linkType || "-"}</td>
                    <td className="py-1.5 text-gray-500">
                      {r.reason ||
                        (r.changes
                          ? Object.entries(r.changes)
                              .map(
                                ([k, v]) =>
                                  `${k}: ${v.old} → ${v.new}`
                              )
                              .join(", ")
                          : "")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 100 && (
              <p className="text-gray-400 text-xs mt-2">
                Showing 100 of {rows.length} rows
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
