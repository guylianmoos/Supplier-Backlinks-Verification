"use client";

import { useEffect, useState } from "react";

interface OrderLine {
  id: string;
  targetUrl: string | null;
  anchor: string | null;
  expectedQty: number;
  linkType: string | null;
  supplierStatus: string | null;
  _count?: { assignments: number };
}

interface Order {
  id: string;
  externalRef: string | null;
  orderDate: string | null;
  notes: string | null;
  totalCost: string | null;
  supplier: { name: string };
  project?: { name: string } | null;
  orderLines: OrderLine[];
}

type Fulfillment = "awaiting" | "partial" | "fulfilled";

function lineDelivered(line: OrderLine): number {
  return line._count?.assignments ?? 0;
}

// Aggregate delivery state for an order: sum of placements assigned to its
// lines vs the sum of expected quantities. An order with no lines (pure
// traffic order, say) has nothing to fulfil, so it reads as awaiting.
function orderFulfillment(order: Order): {
  status: Fulfillment;
  delivered: number;
  expected: number;
} {
  let delivered = 0;
  let expected = 0;
  for (const line of order.orderLines) {
    delivered += lineDelivered(line);
    expected += line.expectedQty || 0;
  }
  let status: Fulfillment = "awaiting";
  if (expected > 0 && delivered >= expected) status = "fulfilled";
  else if (delivered > 0) status = "partial";
  return { status, delivered, expected };
}

const FULFILLMENT_BADGE: Record<Fulfillment, { label: string; className: string }> = {
  awaiting: { label: "Awaiting delivery", className: "bg-amber-100 text-amber-700" },
  partial: { label: "Partial", className: "bg-blue-100 text-blue-700" },
  fulfilled: { label: "Delivered", className: "bg-green-100 text-green-700" },
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/orders")
      .then((r) => r.json())
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="text-center py-16 text-gray-500">Loading...</div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Orders</h1>

      {orders.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          No orders yet. Import a supplier file to create orders.
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200">
          {orders.map((order) => (
            <div
              key={order.id}
              className="border-b border-gray-100 last:border-b-0"
            >
              <button
                onClick={() =>
                  setExpandedOrder(
                    expandedOrder === order.id ? null : order.id
                  )
                }
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 text-left"
              >
                <div>
                  <span className="font-medium text-sm">
                    {order.externalRef || "Unnamed Order"}
                  </span>
                  <span className="text-gray-500 text-sm ml-2">
                    ({order.supplier.name})
                  </span>
                  {order.orderDate && (
                    <span className="text-gray-400 text-xs ml-2">
                      {new Date(order.orderDate).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {(() => {
                    const f = orderFulfillment(order);
                    const badge = FULFILLMENT_BADGE[f.status];
                    return (
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${badge.className}`}
                        title={`${f.delivered} of ${f.expected} expected link(s) delivered`}
                      >
                        {badge.label}
                        {f.expected > 0 ? ` · ${f.delivered}/${f.expected}` : ""}
                      </span>
                    );
                  })()}
                  <span className="text-xs text-gray-500">
                    {order.orderLines.length} line(s)
                  </span>
                  <span className="text-gray-400">
                    {expandedOrder === order.id ? "-" : "+"}
                  </span>
                </div>
              </button>
              {expandedOrder === order.id && (
                <div className="px-4 pb-3">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-500 border-b">
                        <th className="pb-2 pr-3">Target URL</th>
                        <th className="pb-2 pr-3">Anchor</th>
                        <th className="pb-2 pr-3">Expected Qty</th>
                        <th className="pb-2 pr-3">Delivered</th>
                        <th className="pb-2 pr-3">Type</th>
                        <th className="pb-2">Supplier Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.orderLines.map((line) => {
                        const delivered = lineDelivered(line);
                        const short =
                          line.expectedQty > 0 && delivered < line.expectedQty;
                        return (
                        <tr key={line.id} className="border-b border-gray-50">
                          <td className="py-1.5 pr-3 max-w-[250px] truncate">
                            {line.targetUrl || "-"}
                          </td>
                          <td className="py-1.5 pr-3">{line.anchor || "-"}</td>
                          <td className="py-1.5 pr-3">{line.expectedQty}</td>
                          <td
                            className={`py-1.5 pr-3 ${
                              short ? "text-amber-600" : "text-green-600"
                            }`}
                          >
                            {delivered}
                          </td>
                          <td className="py-1.5 pr-3">
                            {line.linkType || "-"}
                          </td>
                          <td className="py-1.5">{line.supplierStatus || "-"}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
