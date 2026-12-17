import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { safeAuthNext } from "@/lib/safe-auth-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const supportedEmailOtpTypes = new Set<EmailOtpType>([
  "email",
  "email_change",
  "invite",
  "magiclink",
  "recovery",
  "signup"
]);

function emailOtpType(value: string | null): EmailOtpType | null {
  return value && supportedEmailOtpTypes.has(value as EmailOtpType)
    ? value as EmailOtpType
    : null;
}

function invalidEmailLink(origin: string, type: EmailOtpType | null, status: 303 | 307) {
  const page = new URL("/auth/confirmar", origin);
  page.searchParams.set("error", "invalid_link");
  if (type) page.searchParams.set("type", type);
  return NextResponse.redirect(page, status);
}

function failedOAuth(origin: string, next: string) {
  const page = new URL("/login", origin);
  page.searchParams.set("next", next);
  page.searchParams.set("error", "oauth_failed");
  return NextResponse.redirect(page);
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = emailOtpType(requestUrl.searchParams.get("type"));
  const next = safeAuthNext(requestUrl.searchParams.get("next"));

  if (!code && !tokenHash && (requestUrl.searchParams.has("error") || requestUrl.searchParams.has("error_code"))) {
    return failedOAuth(requestUrl.origin, next);
  }

  if (code || (tokenHash && type)) {
    const supabase = await createSupabaseServerClient();
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type! });

    if (error) {
      if (!code && type) return invalidEmailLink(requestUrl.origin, type, 307);
      return failedOAuth(requestUrl.origin, next);
    }
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);
  const formData = await request.formData();
  const tokenHash = formData.get("token_hash");
  const type = emailOtpType(typeof formData.get("type") === "string" ? String(formData.get("type")) : null);
  const next = safeAuthNext(typeof formData.get("next") === "string" ? String(formData.get("next")) : null);
  const destination = new URL(next, requestUrl.origin);

  if (typeof tokenHash !== "string" || !tokenHash || !type) {
    return invalidEmailLink(requestUrl.origin, type, 303);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });

  if (error) return invalidEmailLink(requestUrl.origin, type, 303);
  return NextResponse.redirect(destination, 303);
}
