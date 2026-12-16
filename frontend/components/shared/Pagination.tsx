"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

// Builds a compact page list like: 1 … 4 5 [6] 7 8 … 20
function getPageList(current: number, total: number): (number | "dots")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "dots")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("dots");
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push("dots");
  pages.push(total);
  return pages;
}

interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  labels: { nav: string; previous: string; next: string };
}

export default function Pagination({
  page,
  totalPages,
  onPageChange,
  labels,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={labels.nav}
      className="flex items-center justify-center gap-2 mt-10 md:mt-12"
    >
      <Button
        variant="outline"
        size="icon"
        aria-label={labels.previous}
        onClick={() => onPageChange(page - 1)}
        disabled={page === 1}
        className="h-10 w-10 rounded-full bg-white shadow-card"
      >
        <ChevronRight className="h-5 w-5 ltr:rotate-180" />
      </Button>

      {/* Mobile: compact "2 / 8" */}
      <span className="sm:hidden min-w-[72px] text-center text-sm font-semibold text-foreground">
        {page} / {totalPages}
      </span>

      {/* Tablet and up: numbered pages */}
      <div className="hidden sm:flex items-center gap-1">
        {getPageList(page, totalPages).map((item, idx) =>
          item === "dots" ? (
            <span key={`dots-${idx}`} className="px-2 text-muted-foreground">
              …
            </span>
          ) : (
            <Button
              key={item}
              variant={page === item ? "default" : "ghost"}
              aria-current={page === item ? "page" : undefined}
              onClick={() => onPageChange(item)}
              className={`h-10 w-10 rounded-full font-semibold ${
                page === item
                  ? "bg-primary text-white shadow-flame hover:bg-primary/90"
                  : "hover:bg-peach hover:text-primary"
              }`}
            >
              {item}
            </Button>
          )
        )}
      </div>

      <Button
        variant="outline"
        size="icon"
        aria-label={labels.next}
        onClick={() => onPageChange(page + 1)}
        disabled={page === totalPages}
        className="h-10 w-10 rounded-full bg-white shadow-card"
      >
        <ChevronLeft className="h-5 w-5 ltr:rotate-180" />
      </Button>
    </nav>
  );
}
