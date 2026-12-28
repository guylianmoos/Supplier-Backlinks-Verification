"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Project {
  id: string;
  name: string;
  domain: string;
  market: string | null;
  _count?: { placements: number; orders: number };
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canCreate, setCanCreate] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [market, setMarket] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (ignore || !d?.user) return;
        setCanCreate(d.user.role === "admin" || d.user.role === "editor");
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    fetch("/api/projects")
      .then((r) => r.json())
      .then((d) => {
        if (ignore) return;
        if (Array.isArray(d)) {
          setProjects(d);
          setError(null);
        } else setError(d.error || "Failed to load projects");
      })
      .catch((e) => !ignore && setError(String(e)));
    return () => {
      ignore = true;
    };
  }, [refreshKey]);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !domain.trim()) {
      setFormError("Name and domain are required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          domain: domain.trim(),
          market: market.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Could not create project.");
        return;
      }
      setName("");
      setDomain("");
      setMarket("");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setFormError(String(err));
    } finally {
      setSaving(false);
    }
  }

  if (error) {
    return <div className="text-red-600">Could not load projects: {error}</div>;
  }
  if (!projects) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        Loading...
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">
        Projects{" "}
        <span className="text-gray-400 text-lg font-normal">
          ({projects.length})
        </span>
      </h1>

      {canCreate && (
        <form
          onSubmit={createProject}
          className="bg-white rounded-lg border border-gray-200 p-4 mb-6 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[160px]">
            <label htmlFor="proj-name" className="block text-xs text-gray-500 mb-1">
              Name
            </label>
            <input
              id="proj-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Client / campaign name"
              className="w-full rounded border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex-1 min-w-[160px]">
            <label htmlFor="proj-domain" className="block text-xs text-gray-500 mb-1">
              Domain
            </label>
            <input
              id="proj-domain"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="example.com"
              className="w-full rounded border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="min-w-[120px]">
            <label htmlFor="proj-market" className="block text-xs text-gray-500 mb-1">
              Market (optional)
            </label>
            <input
              id="proj-market"
              value={market}
              onChange={(e) => setMarket(e.target.value)}
              placeholder="NL, US…"
              className="w-full rounded border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-blue-600 text-white px-4 py-1.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Adding…" : "Add project"}
          </button>
          {formError && (
            <p className="w-full text-xs text-red-600">{formError}</p>
          )}
        </form>
      )}

      {projects.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          No projects yet.
          {canCreate
            ? " Add one above to segment placements by client/market."
            : " An editor can add one to segment placements by client/market."}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-500 text-xs uppercase">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Domain</th>
                <th className="px-4 py-3">Market</th>
                <th className="px-4 py-3 text-right">Placements</th>
                <th className="px-4 py-3 text-right">Orders</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="px-4 py-2.5 font-medium">{p.name}</td>
                  <td className="px-4 py-2.5 text-gray-600">{p.domain}</td>
                  <td className="px-4 py-2.5 text-gray-500">{p.market || "-"}</td>
                  <td className="px-4 py-2.5 text-right">
                    {p._count?.placements ? (
                      <Link
                        href={`/placements?project=${p.id}`}
                        className="text-blue-600 hover:underline"
                      >
                        {p._count.placements}
                      </Link>
                    ) : (
                      <span className="text-gray-400">0</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right text-gray-600">
                    {p._count?.orders ?? 0}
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
