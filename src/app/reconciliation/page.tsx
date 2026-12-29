"use client";

import { useEffect, useState } from "react";

interface LineRec {
  orderLineId: string;
  target: string | null;
  anchor: string | null;
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  placementIds: string[];
}

interface OrderRec {
  orderId: string;
  supplier: string | null;
  project: string | null;
  orderDate: string | null;
  externalRef: string | null;
  lineCount: number;
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  fulfilled: boolean;
  lines: LineRec[];
}

interface Totals {
  orders: number;
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  fulfilledOrders: number;
}

interface ReconData {
  orders: OrderRec[];
  totals: Totals;
}

function StatCard({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className={`text-2xl font-bold ${tone ?? "text-gray-900"}`}>{value}</div>
      <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">{label}</div>
    </div>
  );
}

export default function ReconciliationPage() {
  const [data, setData] = useState<ReconData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch("/api/reconciliation")
      .then((r) => r.json())
      .then((d) => {
        if (ignore) return;
        if (d && Array.isArray(d.orders)) {
          setData(d);
          setError(null);
        } else {
          setError(d?.error || "Failed to load reconciliation");
        }
      })
      .catch((e) => !ignore && setError(String(e)));
    return () => {
      ignore = true;
    };
  }, []);

  if (error) {
    return (
      <div role="alert" className="text-red-600">
        Could not load reconciliation: {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        Loading…
      </div>
    );
  }

  const { orders, totals } = data;

  return (
    <div>
      <h1 className="text-2xl font-bold mb-1">Delivery reconciliation</h1>
      <p className="text-sm text-gray-500 mb-6">
        Did we get what we bought? Ordered links matched to delivered placements
        by target domain + anchor, counting what is confirmed live.
      </p>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-8">
        <StatCard label="Ordered" value={totals.ordered} />
        <StatCard label="Delivered" value={totals.delivered} />
        <StatCard label="Live" value={totals.live} tone="text-green-700" />
        <StatCard
          label="Wrong anchor"
          value={totals.wrongAnchor}
          tone={totals.wrongAnchor ? "text-amber-600" : undefined}
        />
        <StatCard
          label="Missing"
          value={totals.missing}
          tone={totals.missing ? "text-red-600" : "text-green-700"}
        />
        <StatCard
          label="Fulfilled orders"
          value={totals.fulfilledOrders}
          tone="text-gray-900"
        />
      </div>

      {orders.length === 0 ? (
        <div className="text-center py-16 text-gray-500">No orders to reconcile yet.</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-500 text-xs uppercase">
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3 text-right">Ordered</th>
                <th className="px-4 py-3 text-right">Delivered</th>
                <th className="px-4 py-3 text-right">Live</th>
                <th className="px-4 py-3 text-right">Wrong anchor</th>
                <th className="px-4 py-3 text-right">Missing</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const isOpen = expanded === o.orderId;
                return (
                  <OrderRows
                    key={o.orderId}
                    order={o}
                    isOpen={isOpen}
                    onToggle={() =>
                      setExpanded(isOpen ? null : o.orderId)
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function OrderRows({
  order: o,
  isOpen,
  onToggle,
}: {
  order: OrderRec;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const label =
    o.externalRef ||
    (o.orderDate ? new Date(o.orderDate).toISOString().slice(0, 10) : o.orderId.slice(0, 8));
  return (
    <>
      <tr className="border-t border-gray-100">
        <td className="px-4 py-2.5">
          <button
            onClick={onToggle}
            aria-expanded={isOpen}
            className="text-blue-600 hover:underline font-medium"
          >
            {isOpen ? "▾" : "▸"} {label}
          </button>
          <span className="ml-2 text-xs text-gray-400">
            {o.lineCount} line{o.lineCount === 1 ? "" : "s"}
          </span>
        </td>
        <td className="px-4 py-2.5 text-gray-600">{o.supplier ?? "-"}</td>
        <td className="px-4 py-2.5 text-gray-500">{o.project ?? "-"}</td>
        <td className="px-4 py-2.5 text-right">{o.ordered}</td>
        <td className="px-4 py-2.5 text-right">{o.delivered}</td>
        <td className="px-4 py-2.5 text-right text-green-700">{o.live}</td>
        <td className="px-4 py-2.5 text-right">
          {o.wrongAnchor ? (
            <span className="text-amber-600">{o.wrongAnchor}</span>
          ) : (
            <span className="text-gray-400">0</span>
          )}
        </td>
        <td className="px-4 py-2.5 text-right">
          {o.missing ? (
            <span className="text-red-600 font-medium">{o.missing}</span>
          ) : (
            <span className="text-gray-400">0</span>
          )}
        </td>
        <td className="px-4 py-2.5">
          {o.lineCount === 0 ? (
            <span className="inline-block text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">
              No lines
            </span>
          ) : o.fulfilled ? (
            <span className="inline-block text-xs bg-green-100 text-green-800 px-2 py-0.5 rounded">
              Fulfilled
            </span>
          ) : (
            <span className="inline-block text-xs bg-red-100 text-red-800 px-2 py-0.5 rounded">
              Shortfall
            </span>
          )}
        </td>
      </tr>
      {isOpen && (
        <tr className="bg-gray-50/50">
          <td colSpan={9} className="px-4 py-3">
            {o.lines.length === 0 ? (
              <p className="text-gray-500 text-sm">This order has no lines.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-400 uppercase">
                    <th className="px-2 py-1">Target</th>
                    <th className="px-2 py-1">Anchor</th>
                    <th className="px-2 py-1 text-right">Ordered</th>
                    <th className="px-2 py-1 text-right">Delivered</th>
                    <th className="px-2 py-1 text-right">Live</th>
                    <th className="px-2 py-1 text-right">Wrong anchor</th>
                    <th className="px-2 py-1 text-right">Missing</th>
                  </tr>
                </thead>
                <tbody>
                  {o.lines.map((l) => (
                    <tr key={l.orderLineId} className="border-t border-gray-200">
                      <td className="px-2 py-1 text-gray-700 break-all">
                        {l.target || "-"}
                      </td>
                      <td className="px-2 py-1 text-gray-600">{l.anchor || "-"}</td>
                      <td className="px-2 py-1 text-right">{l.ordered}</td>
                      <td className="px-2 py-1 text-right">{l.delivered}</td>
                      <td className="px-2 py-1 text-right text-green-700">{l.live}</td>
                      <td className="px-2 py-1 text-right">
                        {l.wrongAnchor ? (
                          <span className="text-amber-600">{l.wrongAnchor}</span>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td className="px-2 py-1 text-right">
                        {l.missing ? (
                          <span className="text-red-600 font-medium">{l.missing}</span>
                        ) : (
                          "0"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
