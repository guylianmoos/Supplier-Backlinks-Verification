"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Counts = Record<string, number>;

interface SupplierRow {
  id: string;
  name: string;
  total: number;
  live: number;
  dead: number;
  error: number;
  unknown: number;
}

interface Stats {
  totals: {
    placements: number;
    orders: number;
    suppliers: number;
    projects: number;
  };
  live: Counts;
  google: Counts;
  ahrefs: Counts;
  suppliers: SupplierRow[];
  recentBatches: Array<{
    id: string;
    filename: string;
    confirmedAt: string;
    supplier?: { name: string };
  }>;
  serpApiConfigured?: boolean;
}

interface ReconTotals {
  orders: number;
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  fulfilledOrders: number;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recon, setRecon] = useState<ReconTotals | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setStats(d)))
      .catch((e) => setError(String(e)));
  }, []);

  // Delivery fulfilment ("did we get what we bought?") rollup. Independent of
  // the stats fetch so a slow reconciliation never blocks the main dashboard.
  useEffect(() => {
    let ignore = false;
    fetch("/api/reconciliation")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!ignore && d?.totals) setRecon(d.totals as ReconTotals);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  if (error) {
    return <div className="text-red-600">Failed to load dashboard: {error}</div>;
  }
  if (!stats) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        Loading...
      </div>
    );
  }

  const empty = stats.totals.placements === 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <Link
          href="/upload"
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
        >
          Upload Files
        </Link>
      </div>

      {empty ? (
        <div className="text-center py-16 text-gray-500">
          <p className="text-lg mb-2">No data yet</p>
          <p className="text-sm">
            <Link href="/upload" className="text-blue-600 hover:underline">
              Upload your first Excel file
            </Link>{" "}
            to get started.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <StatCard label="Placements" value={stats.totals.placements} />
            <StatCard label="Orders" value={stats.totals.orders} />
            <StatCard label="Suppliers" value={stats.totals.suppliers} />
            <StatCard label="Projects" value={stats.totals.projects} />
          </div>

          {recon && recon.ordered > 0 && (
            <div className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold">
                  Delivery fulfilment{" "}
                  <span className="text-gray-400 text-sm font-normal">
                    (ordered vs delivered)
                  </span>
                </h2>
                <Link
                  href="/reconciliation"
                  className="text-sm text-blue-600 hover:underline"
                >
                  View reconciliation →
                </Link>
              </div>
              <div className="bg-white rounded-lg border border-gray-200 p-4">
                <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                  <MiniStat label="Ordered" value={recon.ordered} />
                  <MiniStat label="Delivered" value={recon.delivered} />
                  <MiniStat
                    label="Live"
                    value={recon.live}
                    text="text-green-700"
                  />
                  <MiniStat
                    label="Wrong anchor"
                    value={recon.wrongAnchor}
                    text={recon.wrongAnchor ? "text-amber-600" : "text-gray-900"}
                  />
                  <MiniStat
                    label="Missing"
                    value={recon.missing}
                    text={recon.missing ? "text-red-600" : "text-green-700"}
                  />
                  <MiniStat
                    label="Fulfilled orders"
                    value={`${recon.fulfilledOrders}/${recon.orders}`}
                  />
                </div>
                {recon.ordered > 0 && (
                  <div className="mt-4">
                    <div className="flex h-2 rounded-full overflow-hidden bg-gray-100">
                      <div
                        className="bg-green-500"
                        style={{
                          width: `${Math.min(100, (recon.live / recon.ordered) * 100)}%`,
                        }}
                        title={`Live: ${recon.live}`}
                      />
                      <div
                        className="bg-red-400"
                        style={{
                          width: `${Math.min(100, (recon.missing / recon.ordered) * 100)}%`,
                        }}
                        title={`Missing: ${recon.missing}`}
                      />
                    </div>
                    <p className="mt-2 text-xs text-gray-500">
                      {Math.round((recon.live / recon.ordered) * 100)}% of ordered
                      links are confirmed live
                      {recon.missing > 0
                        ? `; ${recon.missing.toLocaleString()} still owed`
                        : ""}
                      .
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          <h2 className="text-lg font-semibold mb-4">Verification status</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <CheckPanel
              title="Live links"
              segments={[
                { label: "Live", value: stats.live.live ?? 0, color: "bg-green-500", text: "text-green-700" },
                { label: "Dead", value: stats.live.dead ?? 0, color: "bg-red-500", text: "text-red-700" },
                { label: "Error", value: stats.live.error ?? 0, color: "bg-amber-500", text: "text-amber-700" },
                { label: "Unchecked", value: stats.live.unknown ?? 0, color: "bg-gray-300", text: "text-gray-500" },
              ]}
            />
            <CheckPanel
              title="Google index"
              segments={[
                { label: "Indexed", value: stats.google.indexed ?? 0, color: "bg-green-500", text: "text-green-700" },
                { label: stats.serpApiConfigured === false ? "Blocks indexing" : "Not indexed", value: stats.google.not_indexed ?? 0, color: "bg-red-500", text: "text-red-700" },
                { label: "Error", value: stats.google.error ?? 0, color: "bg-amber-500", text: "text-amber-700" },
                { label: stats.serpApiConfigured === false ? "Unconfirmed" : "Unchecked", value: stats.google.unknown ?? 0, color: "bg-gray-300", text: "text-gray-500" },
              ]}
              note={
                stats.serpApiConfigured === false
                  ? "No SerpApi key: indexing can't be confirmed. Crawlable pages read as Unconfirmed; only an explicit noindex counts as Blocks indexing."
                  : undefined
              }
            />
            <CheckPanel
              title="Ahrefs backlinks"
              segments={[
                { label: "Found", value: stats.ahrefs.found ?? 0, color: "bg-green-500", text: "text-green-700" },
                { label: "Not found", value: stats.ahrefs.not_found ?? 0, color: "bg-red-500", text: "text-red-700" },
                { label: "Error", value: stats.ahrefs.error ?? 0, color: "bg-amber-500", text: "text-amber-700" },
                { label: "Unchecked", value: stats.ahrefs.unknown ?? 0, color: "bg-gray-300", text: "text-gray-500" },
              ]}
            />
          </div>

          {stats.suppliers.length > 0 && (
            <div className="mb-8">
              <h2 className="text-lg font-semibold mb-4">Supplier health (live links)</h2>
              <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Supplier</th>
                      <th className="text-right px-4 py-2 font-medium">Total</th>
                      <th className="text-right px-4 py-2 font-medium text-green-700">Live</th>
                      <th className="text-right px-4 py-2 font-medium text-red-700">Dead</th>
                      <th className="text-right px-4 py-2 font-medium text-amber-700">Error</th>
                      <th className="text-right px-4 py-2 font-medium text-gray-500">Unchecked</th>
                      <th className="text-right px-4 py-2 font-medium">Live %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.suppliers.map((s) => {
                      const checked = s.live + s.dead + s.error;
                      const pct = checked > 0 ? Math.round((s.live / checked) * 100) : null;
                      return (
                        <tr key={s.id} className="border-t border-gray-100">
                          <td className="px-4 py-2 font-medium">
                            <Link
                              href={`/placements?supplier=${s.id}`}
                              className="text-blue-600 hover:underline"
                            >
                              {s.name}
                            </Link>
                          </td>
                          <td className="px-4 py-2 text-right">{s.total}</td>
                          <td className="px-4 py-2 text-right text-green-700">{s.live}</td>
                          <td className="px-4 py-2 text-right text-red-700">
                            {s.dead > 0 ? (
                              <Link
                                href={`/placements?supplier=${s.id}&status=dead`}
                                className="hover:underline"
                              >
                                {s.dead}
                              </Link>
                            ) : (
                              s.dead
                            )}
                          </td>
                          <td className="px-4 py-2 text-right text-amber-700">
                            {s.error > 0 ? (
                              <Link
                                href={`/placements?supplier=${s.id}&status=error`}
                                className="hover:underline"
                              >
                                {s.error}
                              </Link>
                            ) : (
                              s.error
                            )}
                          </td>
                          <td className="px-4 py-2 text-right text-gray-500">{s.unknown}</td>
                          <td className="px-4 py-2 text-right font-medium">
                            {pct === null ? "—" : `${pct}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {stats.recentBatches.length > 0 && (
            <div>
              <h2 className="text-lg font-semibold mb-4">Recent imports</h2>
              <div className="bg-white rounded-lg border border-gray-200">
                {stats.recentBatches.map((batch) => (
                  <div
                    key={batch.id}
                    className="flex items-center justify-between px-4 py-3 border-b border-gray-100 last:border-b-0"
                  >
                    <div>
                      <span className="font-medium text-sm">{batch.filename}</span>
                      {batch.supplier && (
                        <span className="text-gray-500 text-sm ml-2">
                          ({batch.supplier.name})
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-gray-400">
                      {batch.confirmedAt
                        ? new Date(batch.confirmedAt).toLocaleDateString()
                        : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="text-2xl font-bold text-gray-900">{value.toLocaleString()}</div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  text = "text-gray-900",
}: {
  label: string;
  value: number | string;
  text?: string;
}) {
  return (
    <div>
      <div className={`text-xl font-bold ${text}`}>
        {typeof value === "number" ? value.toLocaleString() : value}
      </div>
      <div className="text-xs text-gray-500 uppercase tracking-wide mt-0.5">
        {label}
      </div>
    </div>
  );
}

function CheckPanel({
  title,
  segments,
  note,
}: {
  title: string;
  segments: Array<{ label: string; value: number; color: string; text: string }>;
  note?: string;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-medium text-sm">{title}</h3>
        <span className="text-xs text-gray-400">{total.toLocaleString()}</span>
      </div>
      <div className="flex h-2 rounded-full overflow-hidden bg-gray-100 mb-3">
        {total > 0 &&
          segments.map((s) =>
            s.value > 0 ? (
              <div
                key={s.label}
                className={s.color}
                style={{ width: `${(s.value / total) * 100}%` }}
                title={`${s.label}: ${s.value}`}
              />
            ) : null
          )}
      </div>
      <div className="space-y-1">
        {segments.map((s) => (
          <div key={s.label} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2">
              <span className={`inline-block w-2 h-2 rounded-full ${s.color}`} />
              <span className="text-gray-600">{s.label}</span>
            </span>
            <span className={`font-medium ${s.text}`}>{s.value.toLocaleString()}</span>
          </div>
        ))}
      </div>
      {note && (
        <p className="mt-3 pt-2 border-t border-gray-100 text-[11px] leading-snug text-gray-400">
          {note}
        </p>
      )}
    </div>
  );
}
