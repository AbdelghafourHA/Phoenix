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
    <div className="mb-5 flex items-end justify-between gap-4 md:mb-8">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2.5 text-2xl font-bold leading-tight text-foreground md:text-4xl">
          {icon}
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground md:text-base">
            {subtitle}
          </p>
        )}
      </div>

      <Link
        href={href}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-semibold text-foreground ring-1 ring-black/10 transition-colors hover:bg-night hover:text-white hover:ring-night focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {viewAll}
        <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </Link>
    </div>
  );
}
