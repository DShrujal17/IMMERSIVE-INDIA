"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationControlsProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}

export function PaginationControls({
  page,
  totalPages,
  totalItems,
  pageSize,
  itemLabel = "items",
  onPageChange,
}: PaginationControlsProps) {
  if (totalPages <= 1) {
    return null;
  }

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);

  return (
    <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-charcoal/10 pt-6">
      <p className="font-mono text-xs text-stone">
        Showing {start}–{end} of {totalItems} {itemLabel} (Page {page} of{" "}
        {totalPages})
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex items-center gap-1 rounded-full border border-charcoal/20 px-3.5 py-2 font-mono text-[11px] font-semibold tracking-[0.1em] uppercase transition-colors hover:border-forest hover:text-forest disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Prev</span>
        </button>

        {pages.map((p) => {
          const isCurrent = p === page;
          return (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={isCurrent ? "page" : undefined}
              className={`h-8 min-w-8 rounded-full px-2.5 font-mono text-xs font-semibold transition-colors ${
                isCurrent
                  ? "bg-forest text-cream"
                  : "border border-charcoal/15 text-stone hover:border-forest hover:text-charcoal"
              }`}
            >
              {p}
            </button>
          );
        })}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex items-center gap-1 rounded-full border border-charcoal/20 px-3.5 py-2 font-mono text-[11px] font-semibold tracking-[0.1em] uppercase transition-colors hover:border-forest hover:text-forest disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
