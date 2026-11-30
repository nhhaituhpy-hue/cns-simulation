"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getSimulatorCatalogueImage } from "@/modules/core/simulator-catalogue-images";
import { SIMULATOR_MODULES } from "@/modules/core/registry";

export function SimulatorCatalog() {
  const router = useRouter();
  const [loadingRoute, setLoadingRoute] = useState<string | null>(null);

  const handleRun = (route: string) => {
    if (loadingRoute) return;
    setLoadingRoute(route);
    router.push(route);
  };

  const loadingModule = SIMULATOR_MODULES.find((module) => module.routes.simulator === loadingRoute);

  return (
    <div className="w-full max-w-none px-4 py-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12">
      <section aria-label="Danh sách công cụ mô phỏng">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {SIMULATOR_MODULES.map((module) => {
            const available = module.status === "available";
            const moduleIcon = getSimulatorCatalogueImage(module.id);
            const route = module.routes.simulator;
            const isLoading = loadingRoute === route;
            return (
              <article key={module.id} className="rounded-xl border border-[#d1d5db] bg-[#e5e7eb] p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className={`inline-flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl ${available ? "bg-[var(--accent-muted)]" : "bg-[#d1d5db]"}`}>
                    <Image src={moduleIcon} alt="" width={80} height={80} sizes="80px" className="size-full object-contain p-1" />
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{module.shortName}</h3>
                {available ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingRoute !== null}
                      onClick={() => handleRun(route)}
                      className="inline-flex min-h-9 items-center justify-center gap-2 rounded-full enabled:cursor-pointer bg-[var(--accent)] px-3.5 catalog-primary-action font-semibold text-white hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      {isLoading ? (
                        <>
                          <svg className="size-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden>
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          <span>Đang mở…</span>
                        </>
                      ) : (
                        "Phần mềm khai thác"
                      )}
                    </button>
                    <Link
                      href={module.routes.blockDiagram}
                      aria-label={`Sơ đồ khối ${module.shortName}`}
                      className="inline-flex min-h-9 items-center justify-center rounded-full border border-slate-400 px-3.5 text-sm font-semibold text-slate-800 hover:border-slate-600 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
                    >
                      Sơ đồ khối
                    </Link>
                  </div>
                ) : (
                  <span aria-disabled="true" className="mt-4 inline-flex min-h-9 items-center justify-center rounded-full bg-[#d1d5db] px-3.5 text-sm font-semibold text-slate-500">
                    Đang hoàn thiện
                  </span>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Loading overlay (mờ) */}
      {loadingRoute ? (
        <div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-black/40 backdrop-blur-sm"
          role="status"
          aria-live="assertive"
          aria-label="Đang mở simulator"
        >
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--cns-btn-ghost-border)] bg-[var(--cns-surface-card)]/90 px-8 py-6 shadow-2xl">
            <svg className="size-10 animate-spin text-[var(--accent)]" viewBox="0 0 24 24" fill="none" aria-hidden>
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            <p className="text-sm font-semibold text-[var(--cns-text-primary)]">
              Đang mở {loadingModule?.shortName ?? "simulator"}…
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
