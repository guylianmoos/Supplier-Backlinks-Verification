"use client";

import { useEffect, useState } from "react";

interface Placement {
  id: string;
  sourceUrl: string;
  targetUrl: string | null;
  anchor: string | null;
  linkType: string | null;
  liveStatus: string;
  googleStatus: string;
  ahrefsStatus: string;
  complianceStatus: string;
  firstSeenAt: string;
  lastCheckedAt: string | null;
  supplier?: { name: string };
  project?: { name: string };
}

export default function PlacementsPage() {
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("");

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ page: String(page), limit: "50" });
    if (filterStatus) params.set("liveStatus", filterStatus);

    fetch(`/api/placements?${params}`)
      .then((r) => r.json())
      .then((data) => {
        if (ignore) return;
        setPlacements(data.placements || []);
        setTotal(data.total || 0);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [page, filterStatus]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">
          Placements{" "}
          <span className="text-gray-400 text-lg font-normal">({total})</span>
        </h1>
        <div className="flex gap-2">
          {["", "unknown", "live", "dead", "error"].map((status) => (
            <button
              key={status}
              onClick={() => {
                setLoading(true);
                setFilterStatus(status);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                filterStatus === status
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              {status || "All"}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-500">Loading...</div>
      ) : placements.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          No placements found. Upload a file to get started.
        </div>
      ) : (
        <>
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-gray-500 text-xs">
                  <th className="px-4 py-3">Source URL</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Anchor</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Live</th>
                  <th className="px-4 py-3">Google</th>
                  <th className="px-4 py-3">Ahrefs</th>
                  <th className="px-4 py-3">Supplier</th>
                </tr>
              </thead>
              <tbody>
                {placements.map((p) => (
                  <tr
                    key={p.id}
                    className="border-t border-gray-100 hover:bg-gray-50"
                  >
                    <td className="px-4 py-2.5 max-w-[250px] truncate">
                      <a
                        href={p.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        {p.sourceUrl}
                      </a>
                    </td>
                    <td className="px-4 py-2.5 max-w-[150px] truncate text-gray-600">
                      {p.targetUrl || "-"}
                    </td>
                    <td className="px-4 py-2.5 max-w-[100px] truncate">
                      {p.anchor || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">
                      {p.linkType || "-"}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={p.liveStatus} />
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={p.googleStatus} />
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={p.ahrefsStatus} />
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">
                      {p.supplier?.name || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {total > 50 && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <button
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
                disabled={page === 1}
                className="px-3 py-1.5 rounded border border-gray-300 text-sm disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-gray-500">
                Page {page} of {Math.ceil(total / 50)}
              </span>
              <button
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
                disabled={page >= Math.ceil(total / 50)}
                className="px-3 py-1.5 rounded border border-gray-300 text-sm disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    unknown: "bg-gray-100 text-gray-600",
    live: "bg-green-100 text-green-700",
    indexed: "bg-green-100 text-green-700",
    found: "bg-green-100 text-green-700",
    dead: "bg-red-100 text-red-700",
    not_indexed: "bg-red-100 text-red-700",
    not_found: "bg-red-100 text-red-700",
    error: "bg-amber-100 text-amber-700",
  };

  return (
    <span
      className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${styles[status] || styles.unknown}`}
    >
      {status}
    </span>
  );
}
