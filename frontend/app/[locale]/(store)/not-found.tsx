import { getTranslations } from "next-intl/server";
import { PackageX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("NotFound");

  return (
    <div className="container mx-auto px-4 py-16 sm:py-24 flex flex-col items-center justify-center text-center">
      <PackageX className="h-16 w-16 sm:h-20 sm:w-20 text-muted-foreground mb-6" />
      <h1 className="text-2xl sm:text-3xl font-bold mb-2">{t("title")}</h1>
      <p className="text-sm sm:text-base text-muted-foreground mb-8 max-w-md">
        {t("description")}
      </p>
      <Link
        href="/"
        className={buttonVariants({
          className:
            "h-11 px-6 rounded-full bg-primary text-white hover:bg-primary/90",
        })}
      >
        {t("backHome")}
      </Link>
    </div>
  );
}
