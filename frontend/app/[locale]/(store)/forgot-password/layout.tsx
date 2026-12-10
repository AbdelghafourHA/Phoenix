import type { Metadata } from "next";

// Account pages: not for search results
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AccountPageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
