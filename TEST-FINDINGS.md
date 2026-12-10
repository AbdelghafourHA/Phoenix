# Phoenix Mall: findings from the live-site test (10 Dec 2026)

Project: `ecommerce-mall/{backend,frontend}`. Live site: https://phoenix-eosin-six.vercel.app (API: https://phoenix-tulu.onrender.com).
Dashboards (admin/seller) are Arabic-only by design. The store is ar/fr/en.
Rules: clean, professional code, no bugs. Keep CRLF line endings. Explain each change briefly.

## Tested and PASSING (do not touch)

Home page and animations, products list and detail, cart, checkout validation, customer profile and orders,
notifications, seller dashboard, admin dashboard, SEO (canonical, hreflang, sitemap, robots), security headers,
API role protection (401/403), order flow (stock 70 -> 69 on order, back to 70 on cancel).
Empty `alt=""` on product images is INTENTIONAL (decorative link, title carries the name). Leave it.

## Problems to fix

1. **Performance: product list API.** `GET /api/products` has no caching. 20 concurrent requests were served
   one after another (210 ms up to 3390 ms). The backend runs on the Render free plan.
   - Add `backend/middlewares/publicCache.ts`: in-memory cache, 20 s TTL, max 300 entries, only for GET requests
     from guests (no session cookie, use `hasSessionCookie` from `utils/session.ts`), only when `status` is empty,
     "active" or "visible", only for 200 answers.
   - Use it in `backend/routes/productRoutes.ts`: `router.get("/", publicCache(20), optionalAuth, getAllProducts);`
   - Also check the Mongo indexes used by `getAllProducts` (status, sellerId, category, createdAt, text search).
2. **Admin dates scrambled.** `frontend/app/[locale]/(dashboard)/admin/sellers/page.tsx` and `.../customers/page.tsx`
   use `toLocaleDateString("ar-DZ")` inside an LTR cell. It inserts invisible RTL marks and shows "52025/12/".
   - Add `formatDate()` to `frontend/lib/format.ts` (builds DD/MM/YYYY by hand with Latin digits) and use it in both pages.
3. **Dashboards show English text.** `/en/admin/settings` mixes English headings into the Arabic dashboard.
   - In `frontend/proxy.ts` redirect `/en|fr/(admin|seller)...` to `/ar/...` before calling the next-intl middleware.
4. **Seller settings has no "log out from all devices".** Customer and admin have it (`components/shared/AccountForms.tsx`,
   POST `/auth/logout-all`, then `signOut(queryClient)` and `router.push("/login")`).
   - Add the same section, in Arabic, to `frontend/app/[locale]/(dashboard)/seller/settings/page.tsx`.
5. **Checkout shows "DZD 0" for delivery** when a wilaya has no price. Show a translated "Free" label for 0
   (`app/[locale]/(store)/checkout/page.tsx`, lines near `formatPrice(selectedWilaya.officePrice...)`).
   Needs new keys in messages ar/fr/en. (Low priority: the prices are unset client data.)
6. **Cancelled orders show "Total paid on delivery DZD 0"** in `/profile/orders`. Better: show the original total
   (struck through) or the text "Cancelled". Check what the API returns for the total of a cancelled order.
7. **Minor:**
   - Phone field is only validated on submit (checkout). Validate on blur.
   - Seller orders date filters show `mm/dd/yyyy` in the Arabic UI.
   - Customer orders date uses `toLocaleDateString(locale)`: check it renders correctly in `ar`.
8. **Not tested yet:** mobile layout. Use Playwright (iPhone and Android sizes) or Chrome DevTools device mode.
   Also not tested: admin actions (delivery price, products, categories), seller confirm/ship flow.

## Other open items (not bugs)

- Run `npm audit fix` (without `--force`) in both projects.
- Custom domain later: remove `COOKIE_SAMESITE=none`, update `CLIENT_URL`.
- Render free plan sleeps when idle: use a paid instance or a keep-alive ping on a health endpoint.
- Change all test account passwords before real launch.
- Content placeholders (company name, RC/NIF, footer info, store names, stock photos) belong to the client. Ignore.
