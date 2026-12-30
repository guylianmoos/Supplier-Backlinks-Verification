"use client";

import { Fragment, useEffect, useState } from "react";
import { csvCell } from "@/lib/csv";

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

interface Supplier {
  id: string;
  name: string;
}

interface VerificationRecord {
  id: string;
  checkType: string;
  status: string;
  evidence: string | null;
  checkedAt: string;
}

const STATUS_FILTERS = ["", "unknown", "live", "dead", "error"];

export default function PlacementsPage() {
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterSupplier, setFilterSupplier] = useState("");
  const [filterProject, setFilterProject] = useState("");
  const [projectName, setProjectName] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, VerificationRecord[]>>({});
  const [detailLoading, setDetailLoading] = useState<string | null>(null);

  // Debounce the search box so typing doesn't fire a request per keystroke.
  // The setState runs in a timeout callback (asynchronous), so it does not
  // trip react-hooks/set-state-in-effect.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Initialise filters from the URL (?status=, ?supplier=) once on mount, so
  // the dashboard can deep-link into a filtered view. Done in an effect (not a
  // lazy initializer) so server and client first-render match — reading
  // window during render would cause a hydration mismatch. The one-time
  // post-mount setState is intentional.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const status = q.get("status");
    const supplier = q.get("supplier");
    const project = q.get("project");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (status && STATUS_FILTERS.includes(status)) setFilterStatus(status);
    if (supplier) setFilterSupplier(supplier);
    if (project) setFilterProject(project);
  }, []);

  // Resolve the filtered project's display name so the chip can name it (an
  // opaque "Project filter" is hard to act on). Only fetches while a project
  // filter is active; the setState lives in the async .then callback, so it
  // does not trip react-hooks/set-state-in-effect.
  useEffect(() => {
    if (!filterProject) return;
    let ignore = false;
    fetch("/api/projects")
      .then((r) => r.json())
      .then((list: { id: string; name: string }[]) => {
        if (ignore || !Array.isArray(list)) return;
        setProjectName(list.find((p) => p.id === filterProject)?.name ?? null);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [filterProject]);

  // Supplier list for the filter dropdown (once).
  useEffect(() => {
    let ignore = false;
    fetch("/api/suppliers")
      .then((r) => r.json())
      .then((data) => {
        if (ignore) return;
        if (Array.isArray(data)) setSuppliers(data);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  function buildParams(limit: number, pageNum: number) {
    const params = new URLSearchParams({
      page: String(pageNum),
      limit: String(limit),
    });
    if (filterStatus) params.set("liveStatus", filterStatus);
    if (filterSupplier) params.set("supplierId", filterSupplier);
    if (filterProject) params.set("projectId", filterProject);
    if (debouncedSearch) params.set("q", debouncedSearch);
    return params;
  }

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ page: String(page), limit: "50" });
    if (filterStatus) params.set("liveStatus", filterStatus);
    if (filterSupplier) params.set("supplierId", filterSupplier);
    if (filterProject) params.set("projectId", filterProject);
    if (debouncedSearch) params.set("q", debouncedSearch);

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
  }, [page, filterStatus, filterSupplier, filterProject, debouncedSearch, refreshKey]);

  async function loadDetail(id: string) {
    setDetailLoading(id);
    try {
      const res = await fetch(`/api/placements/${id}`);
      const data = await res.json();
      setDetails((prev) => ({
        ...prev,
        [id]: data.placement?.verifications || [],
      }));
    } finally {
      setDetailLoading(null);
    }
  }

  async function toggleDetail(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (!details[id]) await loadDetail(id);
  }

  async function reVerify(id: string) {
    setVerifyingId(id);
    try {
      await fetch(`/api/placements/${id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkType: "live" }),
      });
      // Refresh any cached verification history for this row so an expanded
      // detail panel reflects the check we just ran.
      if (expandedId === id) await loadDetail(id);
      else
        setDetails((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      setRefreshKey((k) => k + 1);
    } finally {
      setVerifyingId(null);
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const params = buildParams(100000, 1);
      const res = await fetch(`/api/placements?${params}`);
      const data = await res.json();
      const rows: Placement[] = data.placements || [];
      const header = [
        "sourceUrl",
        "targetUrl",
        "anchor",
        "linkType",
        "liveStatus",
        "googleStatus",
        "ahrefsStatus",
        "complianceStatus",
        "supplier",
        "lastCheckedAt",
      ];
      const esc = csvCell;
      const lines = [header.join(",")];
      for (const p of rows) {
        lines.push(
          [
            p.sourceUrl,
            p.targetUrl,
            p.anchor,
            p.linkType,
            p.liveStatus,
            p.googleStatus,
            p.ahrefsStatus,
            p.complianceStatus,
            p.supplier?.name,
            p.lastCheckedAt,
          ]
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
      a.download = `placements-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / 50));

  return (
    <div>
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <h1 className="text-2xl font-bold">
          Placements{" "}
          <span className="text-gray-400 text-lg font-normal">({total})</span>
        </h1>
        <div className="flex gap-2 items-center flex-wrap">
          {filterProject && (
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs bg-indigo-50 text-indigo-700 border border-indigo-200">
              <span className="max-w-[180px] truncate">
                Project: {projectName || "…"}
              </span>
              <button
                onClick={() => {
                  setLoading(true);
                  setFilterProject("");
                  setProjectName(null);
                  setPage(1);
                }}
                aria-label="Clear project filter"
                className="font-bold hover:text-indigo-900"
              >
                ×
              </button>
            </span>
          )}
          <input
            type="search"
            aria-label="Search placements by URL or anchor"
            placeholder="Search URL or anchor…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-lg text-xs border border-gray-300 bg-white w-56"
          />
          {STATUS_FILTERS.map((status) => (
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
          {suppliers.length > 1 && (
            <select
              aria-label="Filter by supplier"
              value={filterSupplier}
              onChange={(e) => {
                setLoading(true);
                setFilterSupplier(e.target.value);
                setPage(1);
              }}
              className="px-2 py-1.5 rounded-lg text-xs border border-gray-300 bg-white"
            >
              <option value="">All suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={exportCsv}
            disabled={exporting || total === 0}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50"
          >
            {exporting ? "Exporting…" : "Export CSV"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-500">Loading...</div>
      ) : placements.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          {debouncedSearch || filterStatus || filterSupplier || filterProject
            ? "No placements match these filters."
            : "No placements found. Upload a file to get started."}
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
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {placements.map((p) => (
                  <Fragment key={p.id}>
                  <tr className="border-t border-gray-100 hover:bg-gray-50">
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
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        onClick={() => toggleDetail(p.id)}
                        className="text-xs text-gray-600 hover:underline mr-3"
                        aria-expanded={expandedId === p.id}
                        title="Show verification history"
                      >
                        {expandedId === p.id ? "Hide" : "Details"}
                      </button>
                      <button
                        onClick={() => reVerify(p.id)}
                        disabled={verifyingId === p.id}
                        className="text-xs text-blue-600 hover:underline disabled:opacity-50 disabled:no-underline"
                        title="Re-check this link now"
                      >
                        {verifyingId === p.id ? "Checking…" : "Re-verify"}
                      </button>
                    </td>
                  </tr>
                  {expandedId === p.id && (
                    <tr className="bg-gray-50 border-t border-gray-100">
                      <td colSpan={9} className="px-4 py-3">
                        <PlacementDetail
                          records={details[p.id]}
                          loading={detailLoading === p.id}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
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
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
                disabled={page >= totalPages}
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

function parseEvidence(evidence: string | null): Record<string, unknown> | null {
  if (!evidence) return null;
  try {
    const e = JSON.parse(evidence);
    return e && typeof e === "object" ? (e as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const asStr = (v: unknown): string | null => (typeof v === "string" ? v : null);
const asNum = (v: unknown): number | null => (typeof v === "number" ? v : null);
const asBool = (v: unknown): boolean | null =>
  typeof v === "boolean" ? v : null;

/** Dates from Ahrefs arrive as ISO or date-only strings; show just the day. */
function fmtDate(v: unknown): string | null {
  const s = asStr(v);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
}

/** One labelled fact in an evidence panel. */
function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2">
      <span className="text-gray-400 w-28 shrink-0">{label}</span>
      <span className="text-gray-700">{children}</span>
    </div>
  );
}

function YesNo({ value, yes, no }: { value: boolean; yes: string; no: string }) {
  return (
    <span className={value ? "text-green-700" : "text-gray-600"}>
      {value ? yes : no}
    </span>
  );
}

function AhrefsEvidence({ e }: { e: Record<string, unknown> }) {
  const found = asBool(e.found);
  // Not-found / unknown / error shapes carry a reason instead of a match.
  if (found !== true) {
    const reason = asStr(e.reason);
    const rows = asNum(e.rowsReturned);
    return (
      <div className="space-y-1">
        <div className="text-gray-600">
          {found === false
            ? "No matching live backlink found in Ahrefs"
            : reason || "Not checked"}
        </div>
        {found === false && reason && (
          <div className="text-gray-500">{reason}</div>
        )}
        {rows != null && (
          <div className="text-gray-400">{rows} source rows scanned</div>
        )}
      </div>
    );
  }

  const anchorMatch = asBool(e.anchorMatch);
  const exact = asBool(e.anchorExactMatch);
  const expected = asStr(e.expectedAnchor);
  const ahrefsAnchor = asStr(e.ahrefsAnchor);
  const dofollow = asBool(e.isDofollow);
  const dr = asNum(e.domainRatingSource);
  const firstSeen = fmtDate(e.firstSeen);
  const lastSeen = fmtDate(e.lastSeen);
  const httpCode = asNum(e.sourceHttpCode);
  const linkType = asStr(e.linkType);

  let anchorChip: React.ReactNode;
  if (expected == null) {
    anchorChip = (
      <span className="text-gray-500">no anchor was ordered</span>
    );
  } else if (anchorMatch) {
    anchorChip = (
      <span className="text-green-700">
        matches{exact ? " (exact)" : " (contains)"}
      </span>
    );
  } else {
    anchorChip = <span className="text-amber-600">differs from order</span>;
  }

  return (
    <div className="space-y-1">
      <div className="text-green-700 font-medium">Live in Ahrefs</div>
      <Fact label="Anchor">
        {anchorChip}
        {expected != null && (
          <span className="text-gray-500">
            {" "}
            — ordered “{expected || "∅"}”, found “{ahrefsAnchor ?? "∅"}”
          </span>
        )}
        {expected == null && ahrefsAnchor != null && (
          <span className="text-gray-500"> — found “{ahrefsAnchor}”</span>
        )}
      </Fact>
      <Fact label="Link type">
        {dofollow == null ? (
          linkType || "—"
        ) : (
          <YesNo value={dofollow} yes="Dofollow" no="Nofollow" />
        )}
      </Fact>
      {dr != null && <Fact label="Source DR">{dr}</Fact>}
      {firstSeen && <Fact label="First seen">{firstSeen}</Fact>}
      {lastSeen && <Fact label="Last seen">{lastSeen}</Fact>}
      {httpCode != null && httpCode > 0 && (
        <Fact label="Source HTTP">{httpCode}</Fact>
      )}
    </div>
  );
}

function GoogleEvidence({ e }: { e: Record<string, unknown> }) {
  const found = asBool(e.found);
  if (found == null) {
    return (
      <div className="text-gray-600">{asStr(e.reason) || "Not checked"}</div>
    );
  }
  const total = asNum(e.totalResults);
  const top = Array.isArray(e.topResults)
    ? (e.topResults as { link?: string; title?: string }[])
    : [];
  return (
    <div className="space-y-1">
      <div className={found ? "text-green-700 font-medium" : "text-red-700 font-medium"}>
        {found ? "Indexed by Google" : "Not found in Google index"}
      </div>
      {total != null && (
        <Fact label="Results">{total.toLocaleString()} total</Fact>
      )}
      {top.length > 0 && (
        <Fact label="Top result">
          <a
            href={top[0].link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline break-all"
          >
            {top[0].title || top[0].link}
          </a>
        </Fact>
      )}
    </div>
  );
}

function LiveEvidence({ e }: { e: Record<string, unknown> }) {
  const targetFound = asBool(e.targetFound);
  const http = asNum(e.httpStatus);
  const anchor = asStr(e.anchor);
  const reason = asStr(e.reason);
  if (targetFound == null && reason) {
    return <div className="text-gray-600">{reason}</div>;
  }
  return (
    <div className="space-y-1">
      {targetFound != null && (
        <Fact label="Target link">
          <YesNo value={targetFound} yes="Found on page" no="Missing" />
        </Fact>
      )}
      {anchor != null && <Fact label="Anchor on page">“{anchor}”</Fact>}
      {http != null && <Fact label="HTTP">{http}</Fact>}
      {reason && <Fact label="Note">{reason}</Fact>}
    </div>
  );
}

function GenericEvidence({ e }: { e: Record<string, unknown> }) {
  const reason = asStr(e.reason) || asStr(e.note);
  if (reason) return <div className="text-gray-600">{reason}</div>;
  return (
    <div className="text-gray-500 break-all">
      {JSON.stringify(e).slice(0, 240)}
    </div>
  );
}

function EvidenceView({
  checkType,
  evidence,
}: {
  checkType: string;
  evidence: string | null;
}) {
  const e = parseEvidence(evidence);
  if (!e) return <span className="text-gray-400">No evidence recorded</span>;
  if (checkType === "ahrefs") return <AhrefsEvidence e={e} />;
  if (checkType === "google") return <GoogleEvidence e={e} />;
  if (checkType === "live") return <LiveEvidence e={e} />;
  return <GenericEvidence e={e} />;
}

function PlacementDetail({
  records,
  loading,
}: {
  records?: VerificationRecord[];
  loading: boolean;
}) {
  if (loading) {
    return <div className="text-xs text-gray-500">Loading history…</div>;
  }
  if (!records || records.length === 0) {
    return (
      <div className="text-xs text-gray-500">
        No verification history yet — run a check to populate it.
      </div>
    );
  }
  return (
    <div>
      <div className="text-xs font-medium text-gray-500 mb-2">
        Verification history
      </div>
      <ul className="space-y-2">
        {records.map((r) => (
          <li
            key={r.id}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2 mb-1.5">
              <span className="capitalize font-medium text-gray-700">
                {r.checkType}
              </span>
              <StatusBadge status={r.status} />
              <time className="ml-auto text-gray-400">
                {new Date(r.checkedAt).toLocaleString()}
              </time>
            </div>
            <EvidenceView checkType={r.checkType} evidence={r.evidence} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    unknown: "bg-gray-100 text-gray-600",
    live: "bg-green-100 text-green-700",
    indexed: "bg-green-100 text-green-700",
    found: "bg-green-100 text-green-700",
    passed: "bg-green-100 text-green-700",
    dead: "bg-red-100 text-red-700",
    not_indexed: "bg-red-100 text-red-700",
    not_found: "bg-red-100 text-red-700",
    failed: "bg-red-100 text-red-700",
    error: "bg-amber-100 text-amber-700",
  };

  // Human-readable labels — the raw DB values carry underscores and some are
  // ambiguous out of context (e.g. "not_indexed" can mean a noindex directive
  // when Google can only be checked by direct crawl).
  const labels: Record<string, string> = {
    unknown: "Unknown",
    live: "Live",
    indexed: "Indexed",
    found: "Found",
    passed: "Passed",
    dead: "Dead",
    not_indexed: "Not indexed",
    not_found: "Not found",
    failed: "Failed",
    error: "Error",
  };

  return (
    <span
      className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${styles[status] || styles.unknown}`}
    >
      {labels[status] || status}
    </span>
  );
}
