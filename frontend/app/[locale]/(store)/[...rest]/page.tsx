import { notFound } from "next/navigation";

// Catches every URL that matches no other route and shows the
// (store)/not-found.tsx page, with the Navbar and Footer around it.
export default function CatchAllPage() {
  notFound();
}
