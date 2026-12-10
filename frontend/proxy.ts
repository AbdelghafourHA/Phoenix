import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

// The admin and seller dashboards are Arabic-only: /en/admin/... and
// /fr/seller/... are sent to the same page under /ar (query string kept)
const NON_ARABIC_DASHBOARD = /^\/(en|fr)(\/(?:admin|seller)(?:\/.*)?)$/;

export default function proxy(request: NextRequest) {
  const match = request.nextUrl.pathname.match(NON_ARABIC_DASHBOARD);
  if (match) {
    const url = request.nextUrl.clone();
    url.pathname = `/ar${match[2]}`;
    return NextResponse.redirect(url);
  }

  return intlMiddleware(request);
}

export const config = {
  // Match all pathnames except for
  // - … if they start with `/api`, `/_next` or `/_vercel`
  // - … the ones containing a dot (e.g. `favicon.ico`)
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
