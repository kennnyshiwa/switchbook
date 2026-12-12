import { auth } from "@/lib/auth"
import { NextResponse } from "next/server"

// Zod 3 validates every element of an oversized array before .max() rejects it,
// so cap JSON request bodies up front. Multipart uploads are bounded by nginx
// and their own route checks.
const MAX_JSON_BODY_BYTES = 10 * 1024 * 1024

export default auth((req) => {
  const pathname = req.nextUrl.pathname

  if (pathname.startsWith("/api") && (req.headers.get("content-type") ?? "").toLowerCase().includes("json")) {
    const declaredLength = Number(req.headers.get("content-length") ?? 0)
    if (declaredLength > MAX_JSON_BODY_BYTES) {
      return NextResponse.json({ error: "Request body too large" }, { status: 413 })
    }
  }
  const isLoggedIn = !!req.auth
  const userRole = req.auth?.user?.role
  const isAuthPage = pathname.startsWith("/auth")
  const isPublicSharePage = pathname.startsWith("/share")
  const isApiRoute = pathname.startsWith("/api")
  const isAuthApiRoute = pathname.startsWith("/api/auth")
  const isPublicShareApi = pathname.startsWith("/api/share")
  const isPublicForceCurveRead = ["GET", "HEAD", "OPTIONS"].includes(req.method) && /^\/api\/force-curves\/[^/]+$/.test(pathname)
  const isDashboard = pathname.startsWith("/dashboard")
  const isAdminRoute = pathname.startsWith("/admin")
  const isSettingsPage = pathname.startsWith("/settings")
  const isPublicMasterSwitchApi =
    ["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    (pathname === "/api/master-switches" ||
      /^\/api\/master-switches\/[^/]+$/.test(pathname))
  const isPartnerApi = pathname.startsWith('/api/v1/')
  const isPartnerOAuth = pathname.startsWith('/api/oauth/')

  // Allow public pages/APIs used for logged-out discovery.
  if (isPublicSharePage || isPublicShareApi || isPublicForceCurveRead || isPublicMasterSwitchApi || isPartnerApi || isPartnerOAuth) {
    return NextResponse.next()
  }

  // Allow auth API routes (NextAuth endpoints)
  if (isAuthApiRoute) {
    return NextResponse.next()
  }

  // Allow API routes (but require auth for non-public APIs)
  if (isApiRoute && !isPublicShareApi && !isPublicForceCurveRead && !isAuthApiRoute && !isPublicMasterSwitchApi && !isLoggedIn) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store, private', Pragma: 'no-cache' } })
  }

  // Redirect logged-in users away from auth pages
  if (isLoggedIn && isAuthPage) {
    return NextResponse.redirect(new URL("/dashboard", req.url))
  }

  // Redirect non-logged-in users to login
  if (!isLoggedIn && (isDashboard || isAdminRoute || isSettingsPage)) {
    return NextResponse.redirect(new URL("/auth/login", req.url))
  }

  // Check admin access
  if (isAdminRoute && userRole !== 'ADMIN') {
    return NextResponse.redirect(new URL("/dashboard", req.url))
  }

  return NextResponse.next()
})

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
