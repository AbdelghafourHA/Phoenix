import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import VerifyEmailBanner from "@/components/auth/VerifyEmailBanner";
import { getCategories } from "@/lib/server-api";

export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Cached for 5 minutes on the server; an empty list if the backend is down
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
