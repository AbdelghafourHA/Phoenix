import type { Metadata } from "next";
import ForceRtl from "@/components/dashboard/ForceRtl";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ForceRtl>{children}</ForceRtl>;
}
