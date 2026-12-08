"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { logoutAction } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { roleLabels } from "@/lib/labels";
import { ProofReviewHost } from "@/components/ProofReviewLink";
import { ScrollToTopButton } from "@/components/ScrollToTopButton";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";
import {
  childMenusForParent,
  ownerMobileMenus,
  primaryMenusForRole,
  secondaryMenusForRole,
} from "@/lib/nav/app-menus";

const AssistantKas = dynamic(
  () => import("@/components/AssistantKas").then((m) => m.AssistantKas),
  { ssr: false },
);

type NavItem = {
  id?: string;
  href: string;
  label: string;
  short?: string;
  activePrefixes?: string[];
  /** Link kembali — tidak pernah ditandai aktif. */
  noActive?: boolean;
  children?: NavItem[];
};

type ManagedProject = { id: string; name: string };

/** Menu Admin Proyek untuk AdminOK saat membuka proyek mandiri kelolaannya. */
function managedProjectNav(project: ManagedProject) {
  const q = `?projectId=${project.id}`;
  const primary: NavItem[] = [
    { href: "/admin/lpj", label: "← Semua proyek", short: "Semua", noActive: true },
    { href: `/admin-proyek${q}`, label: "Proyek", short: "Proyek" },
    { href: `/admin/lpj/${project.id}`, label: "LPJ", short: "LPJ" },
    {
      href: `/transactions/project${q}`,
      label: "Kas Proyek",
      short: "Kas",
      activePrefixes: ["/transactions/new", "/transactions"],
    },
    { href: `/foto-proyek${q}`, label: "Foto Proyek", short: "Foto" },
  ];
  return { primary, secondary: [], mobile: primary, showAssistant: true };
}

function navForRole(role: SessionUser["role"]): {
  primary: NavItem[];
  secondary: NavItem[];
  mobile: NavItem[];
  showAssistant: boolean;
} {
  const toItem = (m: {
    id?: string;
    href: string;
    label: string;
    short?: string;
    activePrefixes?: string[];
  }): NavItem => ({
    id: m.id,
    href: m.href,
    label: m.label,
    short: m.short,
    activePrefixes: m.activePrefixes,
  });

  if (
    role === "MANDOR" ||
    role === "PELAKSANA" ||
    role === "ADM_FOTO" ||
    role === "PENGAWAS"
  ) {
    return { primary: [], secondary: [], mobile: [], showAssistant: false };
  }

  const withChildren = (
    m: {
      id?: string;
      href: string;
      label: string;
      short?: string;
      activePrefixes?: string[];
    },
  ): NavItem => {
    const item = toItem(m);
    if (!m.id) return item;
    const kids = childMenusForParent(m.id, role).map(toItem);
    return kids.length > 0 ? { ...item, children: kids } : item;
  };

  const primary = primaryMenusForRole(role).map(withChildren);
  const secondary = secondaryMenusForRole(role).map(toItem);
  const mobile =
    role === "OWNER" ? ownerMobileMenus().map(withChildren) : primary;

  return {
    primary,
    secondary,
    mobile,
    showAssistant: true,
  };
}

function navLinkClass(active: boolean, nested = false) {
  return `block w-full rounded-lg text-sm transition ${
    nested ? "px-3 py-2" : "px-3 py-2.5"
  } ${
    active
      ? "relative bg-cyan-400/10 font-medium text-white shadow-[inset_2px_0_0_var(--cyan-bright)]"
      : nested
        ? "text-[var(--side-muted)] hover:bg-white/6 hover:text-[var(--side-ink)]"
        : "text-[var(--side-ink)]/85 hover:bg-white/6 hover:text-white"
  }`;
}

function topLinkClass(active: boolean) {
  return `inline-flex h-14 items-center gap-1 border-b-2 px-3 text-sm whitespace-nowrap transition ${
    active
      ? "border-[var(--circuit-blue)] font-medium text-white"
      : "border-transparent text-[var(--side-ink)]/80 hover:text-white hover:border-[var(--cyan-bright)]/50"
  }`;
}

export function AppShell({
  user,
  managedProjects = [],
  navBadges,
  children,
}: {
  user: SessionUser;
  managedProjects?: ManagedProject[];
  /** Angka di menu per href, mis. { "/transactions": 3 }. */
  navBadges?: Record<string, number>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileSubmenu, setMobileSubmenu] = useState<NavItem | null>(null);
  const [managedList, setManagedList] = useState(managedProjects);
  const checkedProjectIds = useRef(new Set<string>());
  const contextProjectId =
    pathname.match(/^\/admin\/lpj\/([^/]+)/)?.[1] ??
    searchParams.get("projectId");
  const managedProject = contextProjectId
    ? managedList.find((p) => p.id === contextProjectId)
    : undefined;

  // Layout tidak dirender ulang saat navigasi klien — cek ulang proyek baru.
  useEffect(() => {
    if (user.role !== "ADMIN" || !contextProjectId || managedProject) return;
    if (checkedProjectIds.current.has(contextProjectId)) return;
    checkedProjectIds.current.add(contextProjectId);
    fetch("/api/admin/managed-projects", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { projects?: ManagedProject[] } | null) => {
        if (data?.projects) setManagedList(data.projects);
      })
      .catch(() => {});
  }, [user.role, contextProjectId, managedProject]);
  const nav = useMemo(() => {
    const base = managedProject
      ? managedProjectNav(managedProject)
      : navForRole(user.role);
    if (!navBadges) return base;
    const withBadge = (item: NavItem): NavItem => {
      const n = navBadges[item.href];
      return n
        ? { ...item, label: `${item.label} (${n})`, short: `${item.short ?? item.label} (${n})` }
        : item;
    };
    return {
      ...base,
      primary: base.primary.map(withBadge),
      secondary: base.secondary.map(withBadge),
      mobile: base.mobile.map(withBadge),
    };
  }, [managedProject, user.role, navBadges]);

  const isActive = (rawHref: string) => {
    const href = rawHref.split("?")[0].split("#")[0];
    if (href === "/transactions") {
      return pathname === "/transactions" || pathname.startsWith("/transactions/new") || /^\/transactions\/[^/]+\/edit/.test(pathname);
    }
    if (href === "/transactions/project") {
      return pathname === "/transactions/project" || pathname.startsWith("/transactions/project/");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const isItemActive = (item: NavItem) =>
    !item.noActive &&
    (isActive(item.href) ||
      (item.activePrefixes ?? []).some(
        (p) => pathname === p || pathname.startsWith(`${p}/`),
      ));

  const secondaryActive = nav.secondary.some((item) => isItemActive(item));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openPrimaryId, setOpenPrimaryId] = useState<string | null>(null);
  const [primaryMenuPos, setPrimaryMenuPos] = useState<{ top: number; left: number } | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const primaryDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMoreOpen(false);
    setMobileSubmenu(null);
    setSettingsOpen(false);
    setOpenPrimaryId(null);
    setPrimaryMenuPos(null);
  }, [pathname]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!settingsRef.current?.contains(e.target as Node)) setSettingsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!openPrimaryId) return;
    const onPointer = (e: PointerEvent) => {
      if (!primaryDropdownRef.current?.contains(e.target as Node)) {
        setOpenPrimaryId(null);
        setPrimaryMenuPos(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenPrimaryId(null);
        setPrimaryMenuPos(null);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openPrimaryId]);

  useEffect(() => {
    if (!moreOpen && !mobileSubmenu) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [moreOpen, mobileSubmenu]);

  const mobileCols = nav.mobile.length + (nav.secondary.length > 0 ? 1 : 0);

  return (
    <div className="min-h-screen print:block">
      <header
        data-app-topbar
        className="sticky top-0 z-30 hidden border-b-2 border-[var(--circuit-blue)]/50 bg-[var(--side-bg)] text-[var(--side-ink)] print:hidden lg:block"
      >
        <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-4 px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight text-white"
          >
            <img src="/icons/logo.svg" alt="" width={26} height={26} className="h-[26px] w-[26px] shrink-0" />
            Laporan Pekerjaan
          </Link>

          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {nav.primary.map((item) => {
              const kids = item.children ?? [];
              if (kids.length > 0) {
                const menuKey = item.id ?? item.href;
                const childActive = kids.some((c) => isItemActive(c));
                const open = openPrimaryId === menuKey;
                const parentActive = isItemActive(item) || childActive || open;
                return (
                  <div
                    key={item.href}
                    ref={open ? primaryDropdownRef : undefined}
                    className="relative flex shrink-0 items-center"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        if (openPrimaryId === menuKey) {
                          setOpenPrimaryId(null);
                          setPrimaryMenuPos(null);
                          return;
                        }
                        const rect = (
                          e.currentTarget as HTMLButtonElement
                        ).getBoundingClientRect();
                        setPrimaryMenuPos({
                          top: rect.bottom + 4,
                          left: rect.left,
                        });
                        setOpenPrimaryId(menuKey);
                      }}
                      className={topLinkClass(parentActive)}
                      aria-expanded={open}
                      aria-haspopup="menu"
                    >
                      {item.label}{" "}
                      <span aria-hidden className="text-[10px]">
                        ▾
                      </span>
                    </button>
                    {open && primaryMenuPos ? (
                      <div
                        role="menu"
                        className="fixed z-50 min-w-[12rem] rounded-lg border border-white/10 bg-[var(--side-bg)] p-1 shadow-xl"
                        style={{
                          top: primaryMenuPos.top,
                          left: primaryMenuPos.left,
                        }}
                      >
                        <Link
                          href={item.href}
                          role="menuitem"
                          className={navLinkClass(isItemActive(item) && !childActive, true)}
                          onClick={() => {
                            setOpenPrimaryId(null);
                            setPrimaryMenuPos(null);
                          }}
                        >
                          Ringkasan
                        </Link>
                        {kids.map((child) => (
                          <Link
                            key={child.href}
                            href={child.href}
                            role="menuitem"
                            className={navLinkClass(isItemActive(child), true)}
                            onClick={() => {
                              setOpenPrimaryId(null);
                              setPrimaryMenuPos(null);
                            }}
                          >
                            {child.label}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              }

              return (
                <div key={item.href} className="flex shrink-0 items-center gap-1">
                  <Link href={item.href} className={topLinkClass(isItemActive(item))}>
                    {item.label}
                  </Link>
                  {item.noActive && managedProject ? (
                    <span
                      className="mx-1 max-w-[16rem] truncate rounded-md bg-white/8 px-2 py-1 text-xs text-white"
                      title={`Proyek mandiri: ${managedProject.name}`}
                    >
                      {managedProject.name}
                    </span>
                  ) : null}
                </div>
              );
            })}

            {nav.secondary.length > 0 ? (
              <div ref={settingsRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  className={topLinkClass(secondaryActive || settingsOpen)}
                  aria-expanded={settingsOpen}
                  aria-haspopup="menu"
                >
                  Pengaturan <span aria-hidden className="text-[10px]">▾</span>
                </button>
                {settingsOpen ? (
                  <div
                    role="menu"
                    className="fixed z-40 mt-1 min-w-[13rem] rounded-lg border border-white/10 bg-[var(--side-bg)] p-1 shadow-xl"
                  >
                    {nav.secondary.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        className={navLinkClass(isItemActive(item), true)}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <div className="text-right leading-tight">
              <p className="max-w-[12rem] truncate text-sm text-white">{user.name}</p>
              <p className="max-w-[12rem] truncate text-[11px] text-[var(--side-muted)]">
                {roleLabels[user.role] ?? user.role} · @{user.username}
              </p>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex min-h-9 items-center rounded-lg border border-white/20 bg-white/8 px-3 text-sm font-medium text-[var(--side-ink)] transition hover:border-cyan-300/50 hover:bg-white/14 hover:text-white"
              >
                Keluar
              </button>
            </form>
          </div>
        </div>
      </header>

      <div
        data-app-topbar
        className="sticky top-0 z-30 border-b-2 border-[var(--circuit-blue)]/50 bg-[var(--side-bg)] print:hidden lg:hidden"
      >
        <div className="safe-top-bar flex items-center justify-between pb-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-base font-semibold text-white">
              <img src="/icons/logo.svg" alt="" width={22} height={22} className="h-[22px] w-[22px] shrink-0" />
              Laporan Pekerjaan
            </p>
            <p className="truncate text-[11px] text-[var(--side-muted)]">
              {user.name} · {roleLabels[user.role] ?? user.role}
            </p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex min-h-10 items-center rounded-sm px-3 text-sm font-medium text-[var(--cyan-bright)]"
            >
              Keluar
            </button>
          </form>
        </div>
      </div>

      <main className="app-paper relative min-h-screen print:bg-[var(--surface)]">
        <div className="mobile-main-pad relative z-[1] mx-auto max-w-screen-2xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8 print:max-w-none print:px-0 print:py-0 print:pb-0">
          <div className="mb-3 print:hidden lg:hidden">
            <PwaInstallPrompt compact />
          </div>
          {children}
        </div>
      </main>

      <nav className="safe-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t-2 border-[var(--circuit-blue)]/40 bg-[var(--surface)] print:hidden lg:hidden">
        <div
          className="mx-auto grid max-w-lg px-1 pt-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(mobileCols, 1)}, minmax(0, 1fr))` }}
        >
          {nav.mobile.map((item) => {
            const kids = item.children ?? [];
            const childActive = kids.some((c) => isItemActive(c));
            const active =
              isItemActive(item) ||
              childActive ||
              mobileSubmenu?.href === item.href;
            if (kids.length > 0) {
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() =>
                    setMobileSubmenu((v) =>
                      v?.href === item.href ? null : item,
                    )
                  }
                  className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[11px] leading-tight ${
                    active
                      ? "font-semibold text-[var(--circuit-blue)]"
                      : "text-[var(--ink-faint)]"
                  }`}
                >
                  <span
                    className={`h-1 w-1 rounded-full ${
                      active ? "bg-[var(--cyan-bright)]" : "bg-transparent"
                    }`}
                  />
                  {item.short ?? item.label}
                </button>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[11px] leading-tight ${
                  active
                    ? "font-semibold text-[var(--circuit-blue)]"
                    : "text-[var(--ink-faint)]"
                }`}
              >
                <span
                  className={`h-1 w-1 rounded-full ${
                    active ? "bg-[var(--cyan-bright)]" : "bg-transparent"
                  }`}
                />
                {item.short ?? item.label}
              </Link>
            );
          })}
          {nav.secondary.length > 0 ? (
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[11px] leading-tight ${
                moreOpen || secondaryActive
                  ? "font-semibold text-[var(--circuit-blue)]"
                  : "text-[var(--ink-faint)]"
              }`}
            >
              <span
                className={`h-1 w-1 rounded-full ${
                  moreOpen || secondaryActive
                    ? "bg-[var(--cyan-bright)]"
                    : "bg-transparent"
                }`}
              />
              Lain
            </button>
          ) : null}
        </div>
      </nav>

      {mobileSubmenu && (mobileSubmenu.children?.length ?? 0) > 0 ? (
        <div className="fixed inset-0 z-50 print:hidden lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-[var(--ink)]/25"
            aria-label="Tutup menu"
            onClick={() => setMobileSubmenu(null)}
          />
          <div className="safe-bottom-nav absolute inset-x-0 bottom-0 rounded-t-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <p className="font-serif text-lg text-[var(--ink)]">
                {mobileSubmenu.label}
              </p>
              <button
                type="button"
                onClick={() => setMobileSubmenu(null)}
                className="min-h-10 rounded-lg px-3 text-sm text-[var(--ink-muted)]"
              >
                Tutup
              </button>
            </div>
            <div className="grid gap-1">
              <Link
                href={mobileSubmenu.href}
                onClick={() => setMobileSubmenu(null)}
                className={`rounded-lg px-3 py-3.5 text-sm ${
                  isItemActive(mobileSubmenu)
                    ? "bg-[var(--paper-tint)] font-medium text-[var(--circuit-blue)]"
                    : "text-[var(--ink)]"
                }`}
              >
                Ringkasan
              </Link>
              {mobileSubmenu.children!.map((child) => (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={() => setMobileSubmenu(null)}
                  className={`rounded-lg px-3 py-3.5 text-sm ${
                    isItemActive(child)
                      ? "bg-[var(--paper-tint)] font-medium text-[var(--circuit-blue)]"
                      : "text-[var(--ink)]"
                  }`}
                >
                  {child.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {moreOpen && nav.secondary.length > 0 ? (
        <div className="fixed inset-0 z-50 print:hidden lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-[var(--ink)]/25"
            aria-label="Tutup menu"
            onClick={() => setMoreOpen(false)}
          />
          <div className="safe-bottom-nav absolute inset-x-0 bottom-0 rounded-t-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="font-serif text-lg text-[var(--ink)]">
                  Pengaturan
                </p>
                <p className="text-xs text-[var(--ink-faint)]">
                  {user.name} · {roleLabels[user.role] ?? user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="min-h-10 rounded-lg px-3 text-sm text-[var(--ink-muted)]"
              >
                Tutup
              </button>
            </div>
            <div className="grid gap-1">
              {nav.secondary.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className={`rounded-lg px-3 py-3.5 text-sm ${
                    isItemActive(item)
                      ? "bg-[var(--paper-tint)] font-medium text-[var(--circuit-blue)]"
                      : "text-[var(--ink)]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              <form
                action={logoutAction}
                className="mt-2 border-t border-[var(--line-soft)] pt-2"
              >
                <button
                  type="submit"
                  className="w-full rounded-lg px-3 py-3.5 text-left text-sm text-[var(--rose-ink)]"
                >
                  Keluar
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {nav.showAssistant ? <AssistantKas /> : null}
      <ScrollToTopButton />
      <ProofReviewHost />
    </div>
  );
}
