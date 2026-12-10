import { getTranslations } from "next-intl/server";

// One spinner for every loading.tsx in the app, so they all look the same.
// A loading.tsx is shown while the next page is being prepared. It sits INSIDE
// the layout of its folder, so the header, footer or dashboard sidebar stay
// on screen and only the content area shows the spinner.
export default async function PageLoader() {
  const t = await getTranslations("Loading");

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-4"
    >
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-secondary border-t-primary motion-reduce:animate-none" />
      <p className="animate-pulse font-medium text-muted-foreground motion-reduce:animate-none">
        {t("text")}
      </p>
    </div>
  );
}
