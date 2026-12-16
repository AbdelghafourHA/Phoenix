import { getTranslations } from "next-intl/server";
import { PackageX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("NotFound");

  return (
    <div className="container mx-auto px-4 py-16 sm:py-24 flex flex-col items-center justify-center text-center">
      <span className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-peach text-primary sm:h-28 sm:w-28">
        <PackageX className="h-11 w-11 sm:h-12 sm:w-12" strokeWidth={1.6} />
      </span>
      <h1 className="text-3xl sm:text-4xl font-bold mb-2">{t("title")}</h1>
      <p className="text-sm sm:text-base text-muted-foreground mb-8 max-w-md">
        {t("description")}
      </p>
      <Link
        href="/"
        className={buttonVariants({
          className:
            "h-11 px-6 rounded-full bg-primary text-white shadow-flame hover:bg-primary/90 active:scale-95",
        })}
      >
        {t("backHome")}
      </Link>
    </div>
  );
}
