"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { logoutAction } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { roleLabels } from "@/lib/labels";
import { ProofReviewHost } from "@/components/ProofReviewLink";
import { ScrollToTopButton } from "@/components/ScrollToTopButton";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";
import {
  ownerMobileMenus,
  primaryMenusForRole,
  secondaryMenusForRole,
} from "@/lib/nav/app-menus";

const AssistantKas = dynamic(
  () => import("@/components/AssistantKas").then((m) => m.AssistantKas),
  { ssr: false },
);

type NavItem = { href: string; label: string; short?: string };

function navForRole(role: SessionUser["role"]): {
  primary: NavItem[];
  secondary: NavItem[];
  mobile: NavItem[];
  showAssistant: boolean;
} {
  const toItem = (m: { href: string; label: string; short?: string }): NavItem => ({
    href: m.href,
    label: m.label,
    short: m.short,
  });

  if (
    role === "MANDOR" ||
    role === "PELAKSANA" ||
    role === "ADM_FOTO" ||
    role === "PENGAWAS"
  ) {
    return { primary: [], secondary: [], mobile: [], showAssistant: false };
  }

  const primary = primaryMenusForRole(role).map(toItem);
  const secondary = secondaryMenusForRole(role).map(toItem);
  const mobile =
    role === "OWNER" ? ownerMobileMenus().map(toItem) : primary;

  return {
    primary,
    secondary,
    mobile,
    showAssistant: true,
  };
}

function navLinkClass(active: boolean, nested = false) {
  return `block w-full rounded-sm text-sm transition ${
    nested ? "px-3 py-2" : "px-3 py-2.5"
  } ${
    active
      ? "bg-[var(--circuit-blue)]/15 font-medium text-white shadow-[inset_3px_0_0_var(--cyan-bright)]"
      : nested
        ? "text-[var(--side-muted)] hover:bg-white/6 hover:text-[var(--side-ink)]"
        : "text-[var(--side-ink)]/85 hover:bg-white/6 hover:text-white"
  }`;
}

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const nav = useMemo(() => navForRole(user.role), [user.role]);

  const isActive = (href: string) => {
    if (href === "/transactions") {
      return pathname === "/transactions" || pathname.startsWith("/transactions/new") || /^\/transactions\/[^/]+\/edit/.test(pathname);
    }
    if (href === "/transactions/project") {
      return pathname === "/transactions/project" || pathname.startsWith("/transactions/project/");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const secondaryActive = nav.secondary.some((item) => isActive(item.href));
  const [setupOpen, setSetupOpen] = useState(secondaryActive);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [moreOpen]);

  const mobileCols = nav.mobile.length + (nav.secondary.length > 0 ? 1 : 0);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr] print:block">
      <aside className="relative z-[1] hidden flex-col border-r-2 border-[var(--cyan-bright)]/40 bg-[var(--side-bg)] text-[var(--side-ink)] print:hidden lg:flex lg:min-h-screen">
        <div className="border-b-2 border-[var(--circuit-blue)]/35 px-5 py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href="/" className="flex items-center gap-2.5">
                <img
                  src="/icons/logo.svg"
                  alt=""
                  width={28}
                  height={28}
                  className="h-7 w-7 shrink-0"
                />
                <p className="text-xl font-semibold tracking-tight text-white">
                  Kas Proyek
                </p>
              </Link>
              <p className="mt-2 truncate text-sm text-[var(--side-ink)]/90">
                {user.name}
              </p>
              <p className="truncate text-xs text-[var(--side-muted)]">
                {roleLabels[user.role] ?? user.role} · @{user.username}
              </p>
            </div>
            <form action={logoutAction} className="shrink-0 pt-0.5">
              <button
                type="submit"
                className="inline-flex min-h-9 items-center rounded-sm border-2 border-[var(--circuit-blue)]/50 bg-white/5 px-3 text-sm font-medium text-[var(--side-ink)] transition hover:border-[var(--cyan-bright)] hover:bg-white/10 hover:text-white"
              >
                Keluar
              </button>
            </form>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-3 py-4">
          {nav.primary.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={navLinkClass(isActive(item.href))}
            >
              {item.label}
            </Link>
          ))}

          {nav.secondary.length > 0 ? (
            <div className="mt-4 border-t-2 border-[var(--circuit-blue)]/30 pt-3">
              <button
                type="button"
                onClick={() => setSetupOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-[11px] font-medium tracking-[0.12em] text-[var(--side-muted)] uppercase transition hover:text-[var(--cyan-bright)]"
                aria-expanded={setupOpen || secondaryActive}
              >
                <span>Pengaturan</span>
                <span
                  className={`text-[10px] normal-case tracking-normal transition-transform ${
                    setupOpen || secondaryActive ? "rotate-0" : "-rotate-90"
                  }`}
                  aria-hidden
                >
                  ▾
                </span>
              </button>

              {setupOpen || secondaryActive ? (
                <div className="mt-1 ml-2 flex flex-col gap-0.5 border-l-2 border-[var(--cyan-bright)]/40 pl-2">
                  {nav.secondary.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={navLinkClass(isActive(item.href), true)}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </nav>
      </aside>

      <div className="sticky top-0 z-30 border-b-2 border-[var(--circuit-blue)]/30 bg-[var(--side-bg)] print:hidden lg:hidden">
        <div className="safe-top-bar flex items-center justify-between pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src="/icons/logo.svg"
              alt=""
              width={24}
              height={24}
              className="h-6 w-6 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-lg font-semibold text-white">Kas Proyek</p>
              <p className="truncate text-[11px] text-[var(--side-muted)]">
                {user.name} · {roleLabels[user.role] ?? user.role}
              </p>
            </div>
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

      <main className="app-paper relative min-h-screen print:bg-white">
        <div className="mobile-main-pad relative z-[1] mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8 print:max-w-none print:px-0 print:py-0 print:pb-0">
          <div className="mb-3 print:hidden lg:hidden">
            <PwaInstallPrompt compact />
          </div>
          {children}
        </div>
      </main>

      <nav className="safe-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t-2 border-[var(--circuit-blue)]/35 bg-[var(--surface)] print:hidden lg:hidden">
        <div
          className="mx-auto grid max-w-lg px-1 pt-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(mobileCols, 1)}, minmax(0, 1fr))` }}
        >
          {nav.mobile.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-sm px-0.5 text-[11px] leading-tight ${
                  active
                    ? "font-semibold text-[var(--circuit-blue)]"
                    : "text-[var(--ink-faint)]"
                }`}
              >
                <span
                  className={`h-1 w-3 rounded-sm ${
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
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-sm px-0.5 text-[11px] leading-tight ${
                moreOpen || secondaryActive
                  ? "font-semibold text-[var(--circuit-blue)]"
                  : "text-[var(--ink-faint)]"
              }`}
            >
              <span
                className={`h-1 w-3 rounded-sm ${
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

      {moreOpen && nav.secondary.length > 0 ? (
        <div className="fixed inset-0 z-50 print:hidden lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-[var(--ink)]/40"
            aria-label="Tutup menu"
            onClick={() => setMoreOpen(false)}
          />
          <div className="safe-bottom-nav absolute inset-x-0 bottom-0 rounded-t-lg border-2 border-[var(--circuit-blue)]/30 bg-[var(--surface)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-lg font-semibold text-[var(--ink)]">
                  Pengaturan
                </p>
                <p className="text-xs text-[var(--ink-faint)]">
                  {user.name} · {roleLabels[user.role] ?? user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="min-h-10 rounded-sm px-3 text-sm text-[var(--ink-muted)]"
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
                  className={`rounded-sm px-3 py-3.5 text-sm ${
                    isActive(item.href)
                      ? "border-l-2 border-[var(--cyan-bright)] bg-[var(--paper-tint)] font-medium text-[var(--circuit-blue)]"
                      : "text-[var(--ink)]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              <form
                action={logoutAction}
                className="mt-2 border-t-2 border-[var(--circuit-blue)]/25 pt-2"
              >
                <button
                  type="submit"
                  className="w-full rounded-sm px-3 py-3.5 text-left text-sm text-[var(--rose-ink)]"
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
