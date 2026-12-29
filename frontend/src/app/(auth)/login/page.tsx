"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import {
  Alert,
  Button,
  Card,
  Input,
  LoadingRegion,
  Skeleton,
  useToast,
} from "@/components/ui";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { homeFor } from "@/components/layout/nav";
import { safeNext } from "@/lib/password";
import { useSession } from "@/lib/session-mock";
import { DEMO_PASSWORD, DEMO_USERS } from "@/mocks/auth";
import { authService, currentMockState, isApiError } from "@/services";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/cookies", label: "Cookies" },
  { href: "/contact", label: "Contact" },
  { href: "/support", label: "Support" },
];

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginSkeleton />}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { ready, user, signInAs } = useSession();
  const { toast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<{
    title: string;
    detail: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const mockState = currentMockState();
  const signedOut = searchParams.get("signedOut") === "1";
  const nextParam = searchParams.get("next");

  useEffect(() => {
    if (!ready || !user) return;
    router.replace(safeNext(nextParam, homeFor(user.role)));
  }, [ready, user, nextParam, router]);

  useEffect(() => {
    if (mockState === "error") {
      setFormError({
        title: "Unable to reach sign-in service",
        detail:
          "The server could not be reached (simulated by ?mockState=error).",
      });
    } else {
      setFormError(null);
    }
  }, [mockState]);

  if (!ready || mockState === "loading" || user) {
    return <LoginSkeleton />;
  }

  function validate(): boolean {
    const errs: { email?: string; password?: string } = {};
    if (!EMAIL_RE.test(email.trim()))
      errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Enter your password.";
    setFieldErrors(errs);
    // Move keyboard and screen-reader focus to the first field that needs fixing.
    if (errs.email) emailRef.current?.focus();
    else if (errs.password) passwordRef.current?.focus();
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const res = await authService.login({
        email: email.trim(),
        password,
        remember,
      });
      await signInAs(res.data.user._id, remember);
      toast({ tone: "success", title: `Welcome back, ${res.data.user.name}` });
      router.replace(safeNext(nextParam, homeFor(res.data.user.role)));
    } catch (err) {
      if (isApiError(err)) {
        if (err.errorSources.length > 0) {
          const nextErrs: { email?: string; password?: string } = {};
          for (const src of err.errorSources) {
            if (src.path === "email") nextErrs.email = src.message;
            if (src.path === "password") nextErrs.password = src.message;
          }
          setFieldErrors(nextErrs);
        } else if (err.statusCode === 423) {
          setFormError({
            title: "Account temporarily locked",
            detail: err.message,
          });
        } else if (err.statusCode === 403) {
          setFormError({
            title: "Organisation access suspended",
            detail: err.message,
          });
        } else if (err.statusCode >= 500) {
          setFormError({
            title: "Unable to sign in right now",
            detail: err.message,
          });
        } else {
          setFormError({ title: "Sign-in failed", detail: err.message });
        }
      } else {
        setFormError({
          title: "Sign-in failed",
          detail:
            "We could not complete sign-in. Check your connection and try again.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail: string) {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setFieldErrors({});
    setFormError(null);
  }

  return (
    <div className="space-y-5">
      <Card
        padding="md"
        className="rounded-2xl border-line/70 p-7 shadow-[0_24px_60px_-24px_rgba(15,34,61,0.35)] sm:p-9"
      >
        <div className="mb-5">
          <Logo tone="dark" size="sm" />
        </div>
        <div className="mb-6">
          <h1 className="text-[1.75rem] font-bold leading-9 text-[#00083d]">
            Sign in to Actovara
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Enter your work email and password to access your portfolio.
          </p>
          <p className="mt-2 text-meta text-ink-muted">
            Fields marked{" "}
            <span className="text-danger-600" aria-hidden="true">
              *
            </span>{" "}
            are required.
          </p>
        </div>

        {signedOut && !formError && (
          <Alert tone="info" title="You have been signed out" className="mb-5">
            Sign in again when you are ready to continue.
          </Alert>
        )}

        {mockState === "empty" && !formError && (
          <Alert tone="info" title="Empty demo state" className="mb-5">
            Enter your credentials or select a demo account below to begin.
          </Alert>
        )}

        {formError && (
          <Alert
            tone="error"
            title={formError.title}
            className="mb-5"
            onDismiss={() => setFormError(null)}
          >
            {formError.detail}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            ref={emailRef}
            label="Work email"
            type="email"
            autoComplete="email"
            placeholder="name@company.co.uk"
            leftIcon={<Mail aria-hidden />}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email)
                setFieldErrors((p) => ({ ...p, email: undefined }));
            }}
            error={fieldErrors.email}
            required
          />

          <PasswordInput
            ref={passwordRef}
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            showLockIcon
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password)
                setFieldErrors((p) => ({ ...p, password: undefined }));
            }}
            error={fieldErrors.password}
            required
          />

          <div className="pt-0.5">
            <div className="flex items-center justify-between gap-4">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  aria-describedby="remember-desc"
                  className="focus-ring h-[18px] w-[18px] cursor-pointer rounded border-line accent-brand-600"
                />
                Remember me
              </label>
              <Link
                href={
                  nextParam
                    ? `/forgot-password?next=${encodeURIComponent(nextParam)}`
                    : "/forgot-password"
                }
                className="focus-ring inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md text-sm font-semibold text-brand-600 underline underline-offset-2 hover:text-brand-700"
              >
                Forgot password?
              </Link>
            </div>
            <p
              id="remember-desc"
              className="pl-[30px] text-meta text-ink-muted"
            >
              Keeps you signed in on this device. Leave unticked on a shared
              computer.
            </p>
          </div>

          <Button
            type="submit"
            size="lg"
            className="mt-2 h-14 w-full border-0 bg-gradient-to-r from-[#fe5c00] to-[#fec414] text-base text-white shadow-[0_10px_24px_-10px_rgba(254,92,0,0.6)] hover:brightness-105"
            isLoading={submitting}
          >
            Sign in
            <ArrowRight className="ml-2 h-5 w-5" aria-hidden />
          </Button>
        </form>

        <nav
          aria-label="Legal and support"
          className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-meta"
        >
          {LEGAL_LINKS.map((item, i) => (
            <span key={item.href} className="flex items-center gap-3">
              {i > 0 && (
                <span aria-hidden="true" className="h-3 w-px bg-line" />
              )}
              <Link
                href={item.href}
                className="focus-ring rounded-md text-ink-muted underline underline-offset-2 hover:text-ink"
              >
                {item.label}
              </Link>
            </span>
          ))}
        </nav>
      </Card>

      {process.env.NEXT_PUBLIC_USE_MOCKS !== "false" && (
        <Card padding="md" className="bg-surface/80">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <Lock className="h-3.5 w-3.5 text-brand-600" aria-hidden />
            Demo quick-fill (Password: {DEMO_PASSWORD})
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {DEMO_USERS.map((u) => (
              <button
                key={u.email}
                type="button"
                onClick={() => fillDemo(u.email)}
                className="focus-ring flex flex-col items-start rounded-lg border border-line bg-surface px-3 py-2 text-left transition-colors hover:border-brand-600/40 hover:bg-brand-50/50"
              >
                <span className="text-xs font-semibold text-ink">{u.name}</span>
                <span className="text-[11px] text-ink-muted">{u.label}</span>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

/** Sized to match the real sign-in card so the form does not jump when it loads (QA-018). */
function LoginSkeleton() {
  return (
    <LoadingRegion label="Loading sign-in form">
      <div className="space-y-5">
        <Card padding="md" className="sm:p-7 shadow-card min-h-[400px]">
          <div className="mb-6 space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-80 max-w-full" />
            <Skeleton className="h-3 w-56" />
          </div>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-11 w-full" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-11 w-full" />
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-28" />
            </div>
            <Skeleton className="mt-2 h-12 w-full" />
          </div>
        </Card>
      </div>
    </LoadingRegion>
  );
}
