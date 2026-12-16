"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Stats {
  totalPlacements: number;
  livePlacements: number;
  deadPlacements: number;
  unknownPlacements: number;
  totalOrders: number;
  totalSuppliers: number;
  totalProjects: number;
  recentBatches: Array<{
    id: string;
    filename: string;
    confirmedAt: string;
    supplier?: { name: string };
  }>;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then(setStats)
      .catch(console.error);
  }, []);

  if (!stats) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        Loading...
      </div>
    );
  }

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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Placements" value={stats.totalPlacements} />
        <StatCard
          label="Live"
          value={stats.livePlacements}
          color="text-green-600"
        />
        <StatCard
          label="Dead"
          value={stats.deadPlacements}
          color="text-red-600"
        />
        <StatCard
          label="Unchecked"
          value={stats.unknownPlacements}
          color="text-amber-600"
        />
        <StatCard label="Orders" value={stats.totalOrders} />
        <StatCard label="Suppliers" value={stats.totalSuppliers} />
        <StatCard label="Projects" value={stats.totalProjects} />
      </div>

      {stats.recentBatches.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-4">Recent Imports</h2>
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
                  {new Date(batch.confirmedAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {stats.totalPlacements === 0 && (
        <div className="text-center py-16 text-gray-500">
          <p className="text-lg mb-2">No data yet</p>
          <p className="text-sm">
            <Link href="/upload" className="text-blue-600 hover:underline">
              Upload your first Excel file
            </Link>{" "}
            to get started.
          </p>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color?: string;
}) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={`text-2xl font-bold ${color || "text-gray-900"}`}>
        {value.toLocaleString()}
      </div>
    </div>
  );
}
