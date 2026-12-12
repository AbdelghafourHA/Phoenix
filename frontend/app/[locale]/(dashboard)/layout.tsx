import type { Metadata } from "next";
import DashboardDirection from "@/components/dashboard/DashboardDirection";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardDirection>{children}</DashboardDirection>;
}
