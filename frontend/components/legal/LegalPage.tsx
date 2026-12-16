import { getTranslations } from "next-intl/server";
import { getLegalDoc, type LegalSlug } from "@/lib/legal";
import { warnIfPlaceholders } from "@/lib/legal/company";

// Shared layout of the four legal pages (terms, privacy, returns, delivery).
// The texts live in lib/legal/{ar,fr,en}.ts, the company details in lib/legal/company.ts.
export async function getLegalMeta(locale: string, slug: LegalSlug) {
  const { doc } = await loadDoc(locale, slug);
  return { title: doc.title, description: doc.intro };
}

async function loadDoc(locale: string, slug: LegalSlug) {
  // Contact details come from the Footer texts: ONE place for the whole site
  const t = await getTranslations({ locale, namespace: "Footer" });
  return getLegalDoc(locale, slug, {
    email: t("email"),
    phone: t("phone"),
    address: t("address"),
  });
}

export default async function LegalPage({
  locale,
  slug,
}: {
  locale: string;
  slug: LegalSlug;
}) {
  warnIfPlaceholders();
  const { doc, updatedLabel, updatedDate, tocLabel } = await loadDoc(
    locale,
    slug
  );

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10 md:px-6 md:py-16">
      <h1 className="text-3xl font-bold text-foreground md:text-5xl">
        {doc.title}
      </h1>
      <p className="mt-2 text-xs text-muted-foreground">
        {updatedLabel}: {updatedDate}
      </p>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground md:text-base">
        {doc.intro}
      </p>

      <nav
        aria-label={tocLabel}
        className="mt-8 rounded-3xl bg-white p-5 shadow-card ring-1 ring-black/[0.04] md:p-6"
      >
        <p className="mb-3 text-sm font-semibold text-foreground">{tocLabel}</p>
        <ol className="list-decimal space-y-1.5 ps-5 text-sm">
          {doc.sections.map((section, i) => (
            <li key={i}>
              <a
                href={`#section-${i + 1}`}
                className="text-muted-foreground transition-colors hover:text-primary"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-10 flex flex-col gap-10">
        {doc.sections.map((section, i) => (
          <section key={i} id={`section-${i + 1}`} className="scroll-mt-24">
            <h2 className="text-lg font-bold text-foreground md:text-2xl">
              {i + 1}. {section.title}
            </h2>
            <div className="mt-3 flex flex-col gap-3 text-sm leading-relaxed text-foreground/80 md:text-base">
              {section.body.map((block, j) =>
                Array.isArray(block) ? (
                  <ul key={j} className="list-disc space-y-1.5 ps-6">
                    {block.map((item, k) => (
                      <li key={k}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p key={j}>{block}</p>
                )
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
