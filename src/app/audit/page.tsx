"use client";

import { useEffect, useState } from "react";

interface AuditEntry {
  id: string;
  userEmail: string;
  action: string;
  entity: string;
  entityId: string | null;
  details: string | null;
  createdAt: string;
}

interface AuditResponse {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  actions: string[];
  entities: string[];
}

const actionColors: Record<string, string> = {
  "compliance.review": "bg-amber-100 text-amber-700",
  "compliance.scan": "bg-gray-100 text-gray-600",
  "team.role": "bg-blue-100 text-blue-700",
  "team.remove": "bg-red-100 text-red-700",
  "settings.update": "bg-purple-100 text-purple-700",
  "import.confirm": "bg-green-100 text-green-700",
};

const PAGE_SIZE = 50;

export default function AuditPage() {
  const [data, setData] = useState<AuditResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (action) params.set("action", action);
    if (entity) params.set("entity", entity);
    fetch(`/api/audit?${params}`)
      .then((r) => r.json())
      .then((d) => {
        if (ignore) return;
        if (d.error) setError(d.error);
        else {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => !ignore && setError(String(e)));
    return () => {
      ignore = true;
    };
  }, [action, entity, page]);

  if (error) {
    return <div className="text-red-600">Could not load audit log: {error}</div>;
  }
  if (!data) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        Loading...
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const entries = data.entries;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold">
          Audit log{" "}
          <span className="text-gray-400 text-lg font-normal">
            ({data.total})
          </span>
        </h1>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by action"
            value={action}
            onChange={(e) => {
              setPage(1);
              setAction(e.target.value);
            }}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm bg-white"
          >
            <option value="">All actions</option>
            {data.actions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by entity"
            value={entity}
            onChange={(e) => {
              setPage(1);
              setEntity(e.target.value);
            }}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm bg-white"
          >
            <option value="">All entities</option>
            {data.entities.map((en) => (
              <option key={en} value={en}>
                {en}
              </option>
            ))}
          </select>
          {(action || entity) && (
            <button
              onClick={() => {
                setPage(1);
                setAction("");
                setEntity("");
              }}
              className="text-sm text-blue-600 hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          {action || entity
            ? "No audited actions match these filters."
            : "No audited actions yet."}
        </div>
      ) : (
        <>
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-gray-500 text-xs">
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap">
                      {new Date(e.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-gray-700">{e.userEmail}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                          actionColors[e.action] || "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {e.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">
                      {e.entity}
                      {e.entityId ? (
                        <span className="text-gray-400">
                          {" "}
                          · {e.entityId.slice(0, 8)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-gray-500 max-w-[320px] truncate">
                      {e.details || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={data.page <= 1}
                className="px-3 py-1.5 rounded border border-gray-300 text-sm disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-gray-500">
                Page {data.page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={data.page >= totalPages}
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
