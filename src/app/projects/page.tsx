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

  // Inline edit / delete state (editors only).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDomain, setEditDomain] = useState("");
  const [editMarket, setEditMarket] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; msg: string } | null>(
    null
  );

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

  function startEdit(p: Project) {
    setRowError(null);
    setEditingId(p.id);
    setEditName(p.name);
    setEditDomain(p.domain);
    setEditMarket(p.market ?? "");
  }

  function cancelEdit() {
    setEditingId(null);
    setRowError(null);
  }

  async function saveEdit(id: string) {
    setRowError(null);
    if (!editName.trim() || !editDomain.trim()) {
      setRowError({ id, msg: "Name and domain are required." });
      return;
    }
    setBusyId(id);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          domain: editDomain.trim(),
          market: editMarket.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRowError({ id, msg: data.error || "Could not save." });
        return;
      }
      setEditingId(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setRowError({ id, msg: String(err) });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteProject(p: Project) {
    setRowError(null);
    if (
      !window.confirm(
        `Delete project "${p.name}"? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusyId(p.id);
    try {
      const res = await fetch(`/api/projects/${p.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRowError({ id: p.id, msg: data.error || "Could not delete." });
        return;
      }
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setRowError({ id: p.id, msg: String(err) });
    } finally {
      setBusyId(null);
    }
  }

  if (error) {
    return (
      <div role="alert" className="text-red-600">
        Could not load projects: {error}
      </div>
    );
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
                {canCreate && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => {
                const isEditing = editingId === p.id;
                const isBusy = busyId === p.id;
                const inputCls =
                  "w-full rounded border border-gray-300 px-2 py-1 text-sm";
                return (
                  <tr key={p.id} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-2.5 font-medium">
                      {isEditing ? (
                        <input
                          aria-label="Edit name"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className={inputCls}
                        />
                      ) : (
                        p.name
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600">
                      {isEditing ? (
                        <input
                          aria-label="Edit domain"
                          value={editDomain}
                          onChange={(e) => setEditDomain(e.target.value)}
                          className={inputCls}
                        />
                      ) : (
                        p.domain
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">
                      {isEditing ? (
                        <input
                          aria-label="Edit market"
                          value={editMarket}
                          onChange={(e) => setEditMarket(e.target.value)}
                          placeholder="(none)"
                          className={inputCls}
                        />
                      ) : (
                        p.market || "-"
                      )}
                    </td>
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
                    {canCreate && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {isEditing ? (
                          <>
                            <button
                              onClick={() => saveEdit(p.id)}
                              disabled={isBusy}
                              className="text-green-700 hover:underline disabled:opacity-50 mr-3"
                            >
                              {isBusy ? "Saving…" : "Save"}
                            </button>
                            <button
                              onClick={cancelEdit}
                              disabled={isBusy}
                              className="text-gray-500 hover:underline disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => startEdit(p)}
                              className="text-blue-600 hover:underline mr-3"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => deleteProject(p)}
                              disabled={isBusy}
                              className="text-red-600 hover:underline disabled:opacity-50"
                            >
                              {isBusy ? "…" : "Delete"}
                            </button>
                          </>
                        )}
                        {rowError?.id === p.id && (
                          <p className="text-xs text-red-600 mt-1 text-left max-w-xs ml-auto">
                            {rowError.msg}
                          </p>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
