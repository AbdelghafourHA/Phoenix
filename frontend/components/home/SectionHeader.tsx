import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";

// Title + short text on one side, a "View all" link on the other.
// The link stays visible on phones too (small text link, no big button).
export default function SectionHeader({
  title,
  subtitle,
  href,
  viewAll,
  icon,
}: {
  title: string;
  subtitle?: string;
  href: string;
  viewAll: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4 md:mb-6">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-xl font-bold leading-tight text-foreground sm:text-2xl md:text-3xl">
          {icon}
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground md:text-base">
            {subtitle}
          </p>
        )}
      </div>

      <Link
        href={href}
        className="inline-flex shrink-0 items-center gap-0.5 rounded-md py-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {viewAll}
        <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </Link>
    </div>
  );
}
