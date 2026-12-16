"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { useLinkStatus } from "next/link";
import { Link, useRouter } from "@/i18n/navigation";
import {
  Search,
  ShoppingCart,
  User,
  Menu,
  ChevronLeft,
  Loader2,
  LogOut,
} from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import LanguageSwitcher from "./LanguageSwitcher";
import CategorySlider from "@/components/shared/CategorySlider";
import NotificationBell from "@/components/shared/NotificationBell";
import { useAuthStore } from "@/store/authStore";
import { signOut } from "@/lib/auth";
import { useCartStore } from "@/store/cartStore";
import { useQueryClient } from "@tanstack/react-query";
import { categoryName, type CategoryNode } from "@/lib/categories";

// Shows the spinner only while THIS link is really navigating.
// It resets by itself (even when the link points to the page you are on).
function LinkSpinner({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2 className="h-5 w-5 md:h-[22px] md:w-[22px] animate-spin text-primary" />
  ) : (
    <>{children}</>
  );
}

function LoadingLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={className}>
      <LinkSpinner>{children}</LinkSpinner>
    </Link>
  );
}

// Arrow that points "forward" in both directions (right in LTR, left in RTL)
function ForwardChevron({ className = "" }: { className?: string }) {
  return (
    <ChevronLeft
      className={`h-5 w-5 transition-colors ltr:rotate-180 ${className}`}
    />
  );
}

const mobileLinkClass =
  "flex items-center justify-between px-3.5 py-3.5 text-base font-medium text-foreground hover:bg-peach hover:text-primary rounded-2xl transition-colors group";

const barLinkClass =
  "shrink-0 whitespace-nowrap hover:text-foreground transition-colors h-11 flex items-center border-b-2 border-transparent hover:border-primary";

// Round icon buttons of the top bar
const iconButtonClass =
  "relative flex h-10 w-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary hover:text-primary active:scale-95 md:h-11 md:w-11";

export default function Navbar({
  categories = [],
}: {
  categories?: CategoryNode[];
}) {
  const t = useTranslations("Navbar");
  const tProducts = useTranslations("Products");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const storedUser = useAuthStore((state) => state.user);

  // Until the component has mounted in the browser, behave like the server did
  // (logged out), so the first client render matches the server HTML.
  const user = mounted ? storedUser : null;

  // Units in the cart. Same rule: nothing until the browser has mounted.
  const storedCartCount = useCartStore((state) =>
    state.items.reduce((total, item) => total + item.quantity, 0)
  );
  const cartCount = mounted ? storedCartCount : 0;

  const handleLogout = async () => {
    setIsOpen(false);
    // Ends the session on the server too, and clears this screen at once
    await signOut(queryClient);
    router.push("/login");
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    setIsOpen(false);
    router.push(q ? `/products?search=${encodeURIComponent(q)}` : "/products");
  };

  // Determine where the account button should go
  const accountHref =
    user
      ? user.role === "super-admin"
        ? "/admin"
        : user.role === "seller"
        ? "/seller"
        : "/profile"
      : "/login";

  const accountLabel = user
    ? user.role === "super-admin"
      ? t("adminDashboard")
      : user?.role === "seller"
      ? t("sellerDashboard")
      : t("myAccount")
    : t("login");

  return (
    <header className="sticky top-0 z-50 w-full border-b border-black/5 bg-white/90 backdrop-blur-xl">
      <div className="container mx-auto px-4 md:px-6 h-16 md:h-[76px] flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 shrink-0 z-10">
          <Image
            src="/phoenix_no_text.png"
            alt="Phoenix Mall"
            width={180}
            height={60}
            className="h-9 md:h-11 w-auto object-contain"
            priority
          />
          <span
            aria-hidden="true"
            className="hidden text-lg font-bold tracking-tight text-night lg:block"
          >
            Phoenix Mall
          </span>
        </Link>

        {/* Desktop search */}
        <form
          role="search"
          onSubmit={handleSearch}
          className="hidden md:flex flex-1 max-w-xl relative"
        >
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="w-full ps-12 pe-4 h-11 bg-secondary/70 border-transparent text-base rounded-full transition-colors hover:bg-secondary focus-visible:bg-white focus-visible:border-primary/40 focus-visible:ring-primary/25"
          />
        </form>

        <div className="flex items-center gap-1 md:gap-1.5 z-10">
          <LanguageSwitcher />
          <LoadingLink
            href={accountHref}
            className={iconButtonClass}
          >
            <User className="h-5 w-5 md:h-[22px] md:w-[22px]" strokeWidth={1.75} />
            <span className="sr-only">{t("account")}</span>
          </LoadingLink>
          <LoadingLink
            href="/cart"
            className={iconButtonClass}
          >
            <ShoppingCart className="h-5 w-5 md:h-[22px] md:w-[22px]" strokeWidth={1.75} />
            <span className="sr-only">
              {t("cart")}
              {cartCount > 0 && ` (${cartCount})`}
            </span>
            {cartCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-0.5 end-0 h-4 min-w-4 px-1 md:h-[18px] md:min-w-[18px] rounded-full bg-primary text-[10px] font-bold tabular-nums text-white flex items-center justify-center ring-2 ring-white"
              >
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </LoadingLink>

          {user && <NotificationBell lang={locale} />}

          {user && (
            <button
              onClick={handleLogout}
              className={`${iconButtonClass} hidden cursor-pointer md:flex hover:text-destructive`}
              aria-label={t("logout")}
            >
              <LogOut className="h-5 w-5 md:h-[22px] md:w-[22px]" strokeWidth={1.75} />
            </button>
          )}

          <div className="md:hidden">
            <button
              onClick={() => setIsOpen(true)}
              aria-label={t("menu")}
              className={iconButtonClass}
            >
              <Menu className="h-6 w-6" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent
          side="right"
          className="w-[90vw] sm:w-[380px] p-0 flex flex-col bg-white rounded-l-3xl"
        >
          <div className="p-5 border-b border-border bg-white flex items-center justify-center gap-2.5">
            <Image
              src="/phoenix_no_text.png"
              alt="Phoenix Mall"
              width={140}
              height={40}
              className="h-10 w-auto object-contain"
            />
            <span className="text-lg font-bold tracking-tight text-night">
              Phoenix Mall
            </span>
          </div>
          <SheetTitle className="sr-only">{t("menu")}</SheetTitle>

          <div className="flex-1 overflow-y-auto py-4 px-5">
            <form
              role="search"
              onSubmit={handleSearch}
              className="relative mb-6"
            >
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
                className="w-full ps-10 pe-4 h-12 bg-secondary/70 border-transparent focus-visible:ring-primary/25 text-base rounded-full"
              />
            </form>

            <nav className="flex flex-col gap-1">
              <span className="px-2 py-2 text-sm font-semibold text-muted-foreground">
                {t("categories.shopping")}
              </span>

              <Link
                href="/"
                onClick={() => setIsOpen(false)}
                className={mobileLinkClass}
              >
                <span>{t("categories.home")}</span>
                <ForwardChevron className="text-muted-foreground group-hover:text-primary" />
              </Link>

              <Link
                href="/products"
                onClick={() => setIsOpen(false)}
                className={mobileLinkClass}
              >
                <span>{t("categories.allProducts")}</span>
                <ForwardChevron className="text-muted-foreground group-hover:text-primary" />
              </Link>

              {/* Categories from the server, each with its sub-categories */}
              {categories.map((category) => (
                <div key={category._id}>
                  <Link
                    href={`/products?category=${category.slug}`}
                    onClick={() => setIsOpen(false)}
                    className={mobileLinkClass}
                  >
                    <span>{categoryName(category, locale)}</span>
                    <ForwardChevron className="text-muted-foreground group-hover:text-primary" />
                  </Link>

                  {(category.children?.length ?? 0) > 0 && (
                    <div className="ms-4 mb-1 flex flex-col border-s border-border ps-3">
                      {category.children!.map((child) => (
                        <Link
                          key={child._id}
                          href={`/products?category=${child.slug}`}
                          onClick={() => setIsOpen(false)}
                          className="px-3 py-2.5 text-sm text-muted-foreground hover:text-primary hover:bg-peach rounded-xl transition-colors"
                        >
                          {categoryName(child, locale)}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              <div className="my-4 border-t border-border" />

              <span className="px-2 py-2 text-sm font-semibold text-muted-foreground">
                {t("sellers.title")}
              </span>
              <Link
                href="/sellers"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between px-3.5 py-3.5 text-base font-bold text-primary bg-peach hover:bg-peach/70 rounded-2xl transition-colors"
              >
                <span>{t("sellers.our")}</span>
                <ForwardChevron className="text-primary" />
              </Link>
            </nav>
          </div>

          <div className="p-5 border-t border-border bg-white mt-auto flex flex-col gap-3">
            <Link
              href={accountHref}
              onClick={() => setIsOpen(false)}
              className={buttonVariants({
                className:
                  "w-full h-12 text-base font-bold bg-primary hover:bg-primary/90 text-white rounded-full shadow-flame",
              })}
            >
              {accountLabel}
            </Link>
            {user && (
              <Button
                variant="outline"
                onClick={handleLogout}
                className="w-full cursor-pointer h-12 text-base font-bold rounded-full"
              >
                <LogOut className="h-5 w-5" />
                {t("logout")}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop category bar: scrolls (with arrows and fades) when it is too long */}
      <div className="hidden md:block border-t border-black/5">
        <div className="container mx-auto px-6">
          <CategorySlider
            label={t("categories.shopping")}
            prevLabel={tProducts("sliderPrev")}
            nextLabel={tProducts("sliderNext")}
            innerClassName="justify-center gap-7 text-[13px] font-medium text-muted-foreground"
          >
            <Link href="/products" className={barLinkClass}>
              {t("categories.allProducts")}
            </Link>
            {categories.map((category) => (
              <Link
                key={category._id}
                href={`/products?category=${category.slug}`}
                className={barLinkClass}
              >
                {categoryName(category, locale)}
              </Link>
            ))}
            <Link
              href="/sellers"
              className="shrink-0 whitespace-nowrap rounded-full bg-peach px-4 h-8 flex items-center font-bold text-primary transition-colors hover:bg-primary hover:text-white"
            >
              {t("sellers.our")}
            </Link>
          </CategorySlider>
        </div>
      </div>
    </header>
  );
}
