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

const actionColors: Record<string, string> = {
  "compliance.review": "bg-amber-100 text-amber-700",
  "compliance.scan": "bg-gray-100 text-gray-600",
  "team.role": "bg-blue-100 text-blue-700",
  "team.remove": "bg-red-100 text-red-700",
  "settings.update": "bg-purple-100 text-purple-700",
  "import.confirm": "bg-green-100 text-green-700",
};

export default function AuditPage() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch("/api/audit")
      .then((r) => r.json())
      .then((data) => {
        if (ignore) return;
        if (data.error) setError(data.error);
        else setEntries(data.entries || []);
      })
      .catch((e) => !ignore && setError(String(e)));
    return () => {
      ignore = true;
    };
  }, []);

  if (error) {
    return <div className="text-red-600">Could not load audit log: {error}</div>;
  }
  if (!entries) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        Loading...
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">
          Audit log{" "}
          <span className="text-gray-400 text-lg font-normal">
            ({entries.length})
          </span>
        </h1>
      </div>

      {entries.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          No audited actions yet.
        </div>
      ) : (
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
      )}
    </div>
  );
}
