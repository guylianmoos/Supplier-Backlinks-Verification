"use client";

import { useEffect, useState } from "react";
import { csvCell } from "@/lib/csv";

type Placement = {
  id: string;
  sourceUrl: string;
  targetUrl: string | null;
  anchor: string | null;
  complianceStatus: string;
  supplier: { name: string } | null;
  createdAt: string;
};

type Counts = {
  pending: number;
  flagged: number;
  approved: number;
  rejected: number;
};

export default function CompliancePage() {
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [counts, setCounts] = useState<Counts>({
    pending: 0,
    flagged: 0,
    approved: 0,
    rejected: 0,
  });
  const [filter, setFilter] = useState("flagged");
  const [scanning, setScanning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Single data path: the effect is the only fetcher; mutations (scan/review)
  // trigger a reload by bumping refreshKey. setState lives in the async
  // callback, so it doesn't trip react-hooks/set-state-in-effect.
  useEffect(() => {
    let ignore = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/compliance?status=${filter}&page=${page}&limit=25`
        );
        if (ignore) return;
        if (!res.ok) {
          setError("Could not load compliance data. Please try again.");
          return;
        }
        const data = await res.json();
        if (ignore) return;
        setPlacements(data.placements);
        setCounts(data.counts);
        setTotalPages(data.totalPages);
      } catch {
        if (!ignore) setError("Could not load compliance data. Please try again.");
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [filter, page, refreshKey]);

  const reload = () => setRefreshKey((k) => k + 1);

  async function handleScan() {
    setScanning(true);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "scan" }),
      });
      if (res.ok) {
        const data = await res.json();
        alert(`Scanned ${data.scanned} placements, flagged ${data.flagged}`);
        reload();
      }
    } finally {
      setScanning(false);
    }
  }

  async function handleReview(placementId: string, status: string) {
    await fetch("/api/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review", placementId, status }),
    });
    reload();
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const res = await fetch(
        `/api/compliance?status=${filter}&page=1&limit=100000`
      );
      if (!res.ok) return;
      const data = await res.json();
      const rows: Placement[] = data.placements || [];
      const esc = csvCell;
      const header = [
        "sourceUrl",
        "targetUrl",
        "supplier",
        "complianceStatus",
      ];
      const lines = [header.join(",")];
      for (const p of rows) {
        lines.push(
          [p.sourceUrl, p.targetUrl, p.supplier?.name, p.complianceStatus]
            .map(esc)
            .join(",")
        );
      }
      const blob = new Blob([lines.join("\n") + "\n"], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `compliance-${filter}-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  const statusColors: Record<string, string> = {
    pending: "bg-gray-100 text-gray-700",
    flagged: "bg-red-100 text-red-700",
    approved: "bg-green-100 text-green-700",
    rejected: "bg-orange-100 text-orange-700",
  };

  const tabs = [
    { key: "flagged", label: "Flagged", count: counts.flagged },
    { key: "pending", label: "Pending", count: counts.pending },
    { key: "approved", label: "Approved", count: counts.approved },
    { key: "rejected", label: "Rejected", count: counts.rejected },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Compliance Review</h1>
        <div className="flex gap-2">
          <button
            onClick={exportCsv}
            disabled={exporting}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {exporting ? "Exporting…" : "Export CSV"}
          </button>
          <button
            onClick={handleScan}
            disabled={scanning}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {scanning ? "Scanning..." : "Run Compliance Scan"}
          </button>
        </div>
      </div>

      <div className="flex gap-2 mb-6">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => {
              setFilter(tab.key);
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === tab.key
                ? "bg-blue-600 text-white"
                : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
            }`}
          >
            {tab.label}
            <span className="ml-1.5 text-xs opacity-75">({tab.count})</span>
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm p-16 text-center text-sm text-gray-500">
          Loading…
        </div>
      ) : error ? null : (
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-500">
                Source URL
              </th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">
                Target
              </th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">
                Supplier
              </th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">
                Status
              </th>
              <th className="text-right px-4 py-3 font-medium text-gray-500">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {placements.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3">
                  <a
                    href={p.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:underline text-xs break-all"
                  >
                    {p.sourceUrl.length > 60
                      ? p.sourceUrl.slice(0, 60) + "..."
                      : p.sourceUrl}
                  </a>
                </td>
                <td className="px-4 py-3 text-xs text-gray-600 break-all">
                  {p.targetUrl
                    ? p.targetUrl.length > 40
                      ? p.targetUrl.slice(0, 40) + "..."
                      : p.targetUrl
                    : "—"}
                </td>
                <td className="px-4 py-3 text-xs text-gray-600">
                  {p.supplier?.name || "—"}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`text-xs px-2 py-0.5 rounded ${statusColors[p.complianceStatus] || ""}`}
                  >
                    {p.complianceStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {(p.complianceStatus === "flagged" ||
                    p.complianceStatus === "pending") && (
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => handleReview(p.id, "approved")}
                        className="text-xs text-green-600 hover:text-green-700 font-medium"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReview(p.id, "rejected")}
                        className="text-xs text-red-600 hover:text-red-700 font-medium"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {placements.length === 0 && (
          <p className="p-6 text-sm text-gray-500 text-center">
            No placements with this status.
          </p>
        )}
      </div>
      )}

      {!loading && !error && totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="px-3 py-1 rounded border border-gray-200 text-sm disabled:opacity-50"
          >
            Previous
          </button>
          <span className="px-3 py-1 text-sm text-gray-600">
            Page {page} of {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
            className="px-3 py-1 rounded border border-gray-200 text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
