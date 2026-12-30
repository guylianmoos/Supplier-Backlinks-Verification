"use client";

import { useEffect, useState, useCallback } from "react";

interface QueueStats {
  live: { pending: number; checked: number; total: number };
  google: { pending: number; checked: number; total: number };
  ahrefs: { pending: number; checked: number; total: number };
}

interface RecentResult {
  id: string;
  checkType: string;
  status: string;
  evidence: string;
  checkedAt: string;
  placement: {
    sourceUrl: string;
    targetUrl: string | null;
  };
}

interface RunProgress {
  isRunning: boolean;
  progress: Record<
    string,
    {
      total: number;
      completed: number;
      passed: number;
      failed: number;
      errors: number;
    }
  >;
}

export default function VerificationPage() {
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [recentResults, setRecentResults] = useState<RecentResult[]>([]);
  const [runProgress, setRunProgress] = useState<RunProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [selectedChecks, setSelectedChecks] = useState<string[]>(["live"]);
  const [batchSize, setBatchSize] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [showSettings, setShowSettings] = useState(false);
  const [sweeping, setSweeping] = useState(false);

  const loadSettings = useCallback(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => setSettings(data))
      .catch(() => {});
  }, []);

  const loadStats = useCallback(() => {
    fetch("/api/verification")
      .then((r) => r.json())
      .then((data) => {
        setStats(data.stats);
        setRecentResults(data.recentResults || []);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    loadStats();
    loadSettings();
  }, [loadStats, loadSettings]);

  // Poll for progress while running
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => {
      fetch("/api/verification/run")
        .then((r) => r.json())
        .then((data) => {
          setRunProgress(data);
          if (!data.isRunning) {
            setRunning(false);
            loadStats();
          }
        });
    }, 2000);
    return () => clearInterval(interval);
  }, [running, loadStats]);

  const handleRun = async () => {
    if (selectedChecks.length === 0) return;
    setRunning(true);
    setError(null);

    try {
      const res = await fetch("/api/verification/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkTypes: selectedChecks,
          batchSize,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        if (res.status === 409) {
          setError("Verification already running. Wait for it to finish.");
        } else {
          throw new Error(data.error);
        }
        setRunning(false);
        return;
      }

      const data = await res.json();
      setRunning(false);
      loadStats();

      const summary = Object.entries(data.results)
        .map(
          ([type, r]: [string, unknown]) => {
            const result = r as { completed: number; passed: number; failed: number; errors: number };
            return `${type}: ${result.completed} checked (${result.passed} passed, ${result.failed} failed, ${result.errors} errors)`;
          }
        )
        .join("\n");

      alert("Verification complete:\n" + summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Run failed");
      setRunning(false);
    }
  };

  const handleSweep = async () => {
    setSweeping(true);
    setError(null);
    try {
      const res = await fetch("/api/cron/verify", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sweep failed");
      loadStats();
      loadSettings();
      if (data.skipped) {
        alert("Scheduled verification is currently disabled.");
        return;
      }
      const summary = Object.entries(data.results || {})
        .map(([type, r]: [string, unknown]) => {
          const x = r as {
            completed: number;
            passed: number;
            failed: number;
            errors: number;
          };
          return `${type}: ${x.completed} checked (${x.passed} passed, ${x.failed} failed, ${x.errors} errors)`;
        })
        .join("\n");
      alert("Scheduled sweep complete:\n" + (summary || "nothing was due"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sweep failed");
    } finally {
      setSweeping(false);
    }
  };

  const cronEnabled = (settings["verification.cronEnabled"] ?? "true") !== "false";
  const cronCap = settings["verification.cronMaxPlacements"] || "25";
  const lastCronRun = settings["verification.lastCronRun"];
  let lastCronSummary: Record<
    string,
    { completed: number; passed: number; failed: number; errors: number }
  > | null = null;
  try {
    lastCronSummary = settings["verification.lastCronSummary"]
      ? JSON.parse(settings["verification.lastCronSummary"])
      : null;
  } catch {
    lastCronSummary = null;
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Verification Queue</h1>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-4 text-sm">
          {error}
        </div>
      )}

      {/* Queue Status */}
      {stats && (
        <div className="grid grid-cols-3 gap-4 mb-6">
          {(["live", "google", "ahrefs"] as const).map((type) => (
            <div
              key={type}
              className="bg-white rounded-lg border border-gray-200 p-4"
            >
              <h3 className="font-semibold text-sm capitalize mb-2">
                {type === "live" ? "Live Backlink" : type === "google" ? "Google Index" : "Ahrefs Discovery"}
              </h3>
              <div className="flex items-end gap-4">
                <div>
                  <div className="text-2xl font-bold">
                    {stats[type].checked}
                    <span className="text-gray-400 text-base">
                      /{stats[type].total}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500">checked</div>
                </div>
                <div className="text-sm">
                  <span className="text-amber-600 font-medium">
                    {stats[type].pending}
                  </span>{" "}
                  <span className="text-gray-500">pending</span>
                </div>
              </div>
              {stats[type].total > 0 && (
                <div className="mt-2 bg-gray-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-blue-500 h-full rounded-full transition-all"
                    style={{
                      width: `${(stats[type].checked / stats[type].total) * 100}%`,
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Run Controls */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6">
        <h2 className="font-semibold mb-3">Run Verification</h2>
        <div className="flex items-end gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">
              Check types
            </label>
            <div className="flex gap-2">
              {(["live", "google", "ahrefs"] as const).map((type) => (
                <label key={type} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedChecks.includes(type)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedChecks((prev) => [...prev, type]);
                      } else {
                        setSelectedChecks((prev) =>
                          prev.filter((t) => t !== type)
                        );
                      }
                    }}
                    className="rounded"
                  />
                  <span className="capitalize">{type}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">
              Batch size
            </label>
            <select
              aria-label="Batch size"
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value))}
              className="border border-gray-300 rounded px-3 py-1.5 text-sm"
            >
              <option value={1}>1 (slow, safe)</option>
              <option value={5}>5 (balanced)</option>
              <option value={10}>10 (fast)</option>
              <option value={25}>25 (aggressive)</option>
            </select>
          </div>
          <button
            onClick={handleRun}
            disabled={running || selectedChecks.length === 0}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {running ? "Running..." : "Start Verification"}
          </button>
        </div>

        {/* Progress display */}
        {running && runProgress?.progress && (
          <div className="mt-4 space-y-2">
            {Object.entries(runProgress.progress).map(([type, p]) => {
              const prog = p as {
                total: number;
                completed: number;
                passed: number;
                failed: number;
                errors: number;
              };
              return (
                <div key={type} className="text-sm">
                  <div className="flex items-center gap-2">
                    <span className="capitalize font-medium w-16">{type}</span>
                    <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-blue-500 h-full rounded-full transition-all"
                        style={{
                          width: `${prog.total ? (prog.completed / prog.total) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <span className="text-gray-500 text-xs w-20 text-right">
                      {prog.completed}/{prog.total}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Freshness Settings */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Freshness Rules</h2>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="text-sm text-blue-600 hover:text-blue-700"
          >
            {showSettings ? "Hide" : "Configure"}
          </button>
        </div>
        {!showSettings && (
          <p className="text-xs text-gray-500 mt-1">
            Live: {Math.round(parseInt(settings["freshness.live"] || "168") / 24)}d,
            Google: {Math.round(parseInt(settings["freshness.google"] || "168") / 24)}d,
            Ahrefs: {Math.round(parseInt(settings["freshness.ahrefs"] || "336") / 24)}d
          </p>
        )}
        {showSettings && (
          <div className="mt-3 grid grid-cols-3 gap-4">
            {[
              { key: "freshness.live", label: "Live check (hours)" },
              { key: "freshness.google", label: "Google check (hours)" },
              { key: "freshness.ahrefs", label: "Ahrefs check (hours)" },
            ].map(({ key, label }) => (
              <div key={key}>
                <label className="block text-xs text-gray-500 mb-1">
                  {label}
                </label>
                <input
                  type="number"
                  aria-label={label}
                  value={settings[key] || ""}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
                />
              </div>
            ))}
            <div className="col-span-3">
              <button
                onClick={async () => {
                  await fetch("/api/settings", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      "freshness.live": settings["freshness.live"],
                      "freshness.google": settings["freshness.google"],
                      "freshness.ahrefs": settings["freshness.ahrefs"],
                    }),
                  });
                  setShowSettings(false);
                  loadSettings();
                }}
                className="bg-blue-600 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-blue-700"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scheduled re-verification */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold">Scheduled re-verification</h2>
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
              cronEnabled
                ? "bg-green-100 text-green-700"
                : "bg-gray-100 text-gray-600"
            }`}
          >
            {cronEnabled ? "Enabled" : "Disabled"}
          </span>
        </div>
        <p className="text-xs text-gray-500">
          A scheduler calls{" "}
          <code className="bg-gray-100 px-1 rounded">/api/cron/verify</code>{" "}
          (every 6&nbsp;hours via Vercel Cron, authenticated by{" "}
          <code className="bg-gray-100 px-1 rounded">CRON_SECRET</code>) and
          re-checks up to{" "}
          <span className="font-medium text-gray-700">{cronCap}</span>{" "}
          placements per check type, stalest first, honouring the freshness
          windows above.
        </p>

        <div className="mt-2 text-xs text-gray-600">
          {lastCronRun ? (
            <>
              <span className="text-gray-500">Last sweep:</span>{" "}
              {new Date(lastCronRun).toLocaleString()}
              {lastCronSummary && (
                <span className="text-gray-500">
                  {" — "}
                  {Object.entries(lastCronSummary)
                    .map(
                      ([t, s]) =>
                        `${t} ${s.completed} checked (${s.passed}✓ ${s.failed}✗ ${s.errors}!)`
                    )
                    .join(", ")}
                </span>
              )}
            </>
          ) : (
            <span className="text-gray-500">No sweep has run yet.</span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={cronEnabled}
              onChange={async (e) => {
                const next = { ...settings, "verification.cronEnabled": e.target.checked ? "true" : "false" };
                setSettings(next);
                await fetch("/api/settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    "verification.cronEnabled": next["verification.cronEnabled"],
                  }),
                });
                loadSettings();
              }}
              className="rounded"
            />
            <span>Enable scheduled sweeps</span>
          </label>
          <div>
            <label
              htmlFor="cron-cap"
              className="block text-xs text-gray-500 mb-1"
            >
              Max placements per tick
            </label>
            <input
              id="cron-cap"
              type="number"
              min={1}
              max={500}
              value={cronCap}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  "verification.cronMaxPlacements": e.target.value,
                }))
              }
              onBlur={async () => {
                await fetch("/api/settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    "verification.cronMaxPlacements": cronCap,
                  }),
                });
                loadSettings();
              }}
              className="w-28 border border-gray-300 rounded px-3 py-1.5 text-sm"
            />
          </div>
          <button
            onClick={handleSweep}
            disabled={sweeping}
            className="border border-gray-300 text-gray-700 px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
            title="Run a scheduled-style sweep right now"
          >
            {sweeping ? "Sweeping…" : "Run sweep now"}
          </button>
        </div>
      </div>

      {/* Recent Results */}
      {recentResults.length > 0 && (
        <div>
          <h2 className="font-semibold mb-3">Recent Results</h2>
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-gray-500 text-xs">
                  <th className="px-4 py-2">Source URL</th>
                  <th className="px-4 py-2">Check</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Time</th>
                  <th className="px-4 py-2">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {recentResults.map((r) => {
                  const evidence = JSON.parse(r.evidence || "{}");
                  return (
                    <tr
                      key={r.id}
                      className="border-t border-gray-100 hover:bg-gray-50"
                    >
                      <td className="px-4 py-2 max-w-[250px] truncate">
                        <a
                          href={r.placement.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          {r.placement.sourceUrl}
                        </a>
                      </td>
                      <td className="px-4 py-2 capitalize">{r.checkType}</td>
                      <td className="px-4 py-2">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-2 text-gray-500 text-xs">
                        {new Date(r.checkedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-xs text-gray-500 max-w-[200px] truncate">
                        {evidence.reason ||
                          (evidence.targetFound !== undefined
                            ? `target: ${evidence.targetFound ? "found" : "missing"}`
                            : evidence.found !== undefined
                              ? `found: ${evidence.found}`
                              : "")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    passed: "bg-green-100 text-green-700",
    failed: "bg-red-100 text-red-700",
    error: "bg-amber-100 text-amber-700",
    unknown: "bg-gray-100 text-gray-600",
  };

  return (
    <span
      className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${styles[status] || styles.unknown}`}
    >
      {status}
    </span>
  );
}
