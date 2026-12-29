"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type User = { id: string; name: string; email: string; role: string };

export default function Nav() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (pathname === "/login") return;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setUser(data.user))
      .catch(() => {});
  }, [pathname]);

  if (pathname === "/login") return null;

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  const links = [
    { href: "/upload", label: "Upload" },
    { href: "/placements", label: "Placements" },
    { href: "/orders", label: "Orders" },
    { href: "/reconciliation", label: "Reconciliation" },
    { href: "/projects", label: "Projects" },
    { href: "/verification", label: "Verification" },
    { href: "/compliance", label: "Compliance" },
  ];

  if (user?.role === "admin") {
    links.push({ href: "/team", label: "Team" });
    links.push({ href: "/audit", label: "Audit" });
  }

  return (
    <nav className="bg-white border-b border-gray-200 px-6 py-3">
      <div className="max-w-7xl mx-auto flex items-center gap-8">
        <Link href="/" className="font-semibold text-lg">
          Backlink Monitor
        </Link>
        <div className="flex gap-6 text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? "page" : undefined}
              className={
                pathname === link.href
                  ? "text-blue-600 font-medium"
                  : "text-gray-600 hover:text-gray-900"
              }
            >
              {link.label}
            </Link>
          ))}
        </div>
        {user && (
          <div className="ml-auto flex items-center gap-4 text-sm">
            <span className="text-gray-600">
              {user.name}
              <span className="ml-1.5 text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                {user.role}
              </span>
            </span>
            <button
              onClick={handleLogout}
              className="text-gray-500 hover:text-gray-700"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
