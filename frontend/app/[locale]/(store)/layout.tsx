import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import VerifyEmailBanner from "@/components/auth/VerifyEmailBanner";
import { getCategories } from "@/lib/server-api";

export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Shared by every visitor (cached, tag "categories": it is refreshed the
  // moment the admin changes a category, see lib/server-api.ts)
  const categories = await getCategories();

  return (
    <>
      <Navbar categories={categories} />
      <VerifyEmailBanner />
      <main className="flex-1">{children}</main>
      <Footer />
    </>
  );
}
