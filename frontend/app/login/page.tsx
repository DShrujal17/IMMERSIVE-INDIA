"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import type { ApiError } from "@/lib/api/types";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const justRegistered = searchParams.get("registered") === "1";
  const initialEmail = searchParams.get("email") ?? "";

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      const payload = (await response.json()) as { error?: ApiError };

      if (!response.ok) {
        setError(
          payload?.error?.message ??
            "Unable to sign in. Please check your credentials."
        );
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(
        "Unable to reach the authentication service. Please verify the backend is running."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 lg:grid-cols-12 lg:items-stretch">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="relative hidden overflow-hidden bg-charcoal text-cream lg:col-span-5 lg:flex lg:flex-col lg:justify-between"
      >
        <motion.div
          animate={{ scale: [1, 1.05, 1] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-0"
        >
          <Image
            src="/images/local-storefront.jpg"
            alt="Golden-hour modern Indian retail store interior and counter"
            fill
            priority
            sizes="40vw"
            className="object-cover opacity-55"
          />
        </motion.div>
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-charcoal via-charcoal/55 to-charcoal/40"
        />

        <div className="relative z-10 p-10">
          <p className="font-mono text-xs tracking-[0.2em] text-beige/80 uppercase">
            Immersive India Access
          </p>
          <h2 className="mt-4 text-3xl leading-tight font-semibold tracking-tight text-cream">
            Step back inside your neighbourhood stores.
          </h2>
        </div>

        <div className="relative z-10 border-t border-cream/15 p-10">
          <p className="text-sm leading-relaxed text-beige/85">
            Sign in with your Customer, Store Owner, or Admin account to access
            authenticated catalogues and store tools.
          </p>
          <p className="mt-4 font-mono text-[11px] tracking-[0.14em] text-beige/70 uppercase">
            JWT Bearer Protected Session
          </p>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        className="border border-charcoal/12 bg-beige/45 p-8 sm:p-12 lg:col-span-7"
      >
        <p className="font-mono text-xs tracking-[0.2em] text-olive uppercase">
          Account Sign In
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">
          Welcome back.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone">
          Enter your registered email and password to continue.
        </p>

        <AnimatePresence>
          {justRegistered && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              role="status"
              className="mt-6 flex items-start gap-3 border border-forest/25 bg-forest/10 px-4 py-3.5 text-sm text-forest"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>
                Account created successfully. Sign in below to receive your
                session token.
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              role="alert"
              className="mt-6 flex items-start gap-3 border border-red-800/25 bg-red-950/5 px-4 py-3.5 text-sm text-red-900"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
          <div>
            <label
              htmlFor="login-email"
              className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase"
            >
              Email Address
            </label>
            <div className="relative mt-2">
              <Mail
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-stone"
                aria-hidden="true"
              />
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full border border-charcoal/15 bg-cream py-3.5 pr-4 pl-11 text-sm text-charcoal placeholder:text-stone/60 focus:border-forest focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase"
            >
              Password
            </label>
            <div className="relative mt-2">
              <Lock
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-stone"
                aria-hidden="true"
              />
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full border border-charcoal/15 bg-cream py-3.5 pr-12 pl-11 text-sm text-charcoal placeholder:text-stone/60 focus:border-forest focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-3.5 -translate-y-1/2 p-1 text-stone hover:text-charcoal"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2.5 rounded-full bg-forest px-8 py-4 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors duration-300 hover:bg-forest-dark disabled:opacity-60"
          >
            <span>{submitting ? "Signing In..." : "Sign In"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        <div className="mt-8 border-t border-charcoal/10 pt-6 text-sm text-stone">
          <span>New to Immersive India? </span>
          <Link
            href="/register"
            className="font-semibold text-forest underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <>
      <Navbar variant="solid" />
      <main className="min-h-screen bg-cream pt-28 pb-24 text-charcoal lg:pt-36">
        <div className="px-6 lg:px-10">
          <Suspense
            fallback={
              <div className="mx-auto max-w-6xl border border-charcoal/12 bg-beige/45 p-12 text-center text-sm text-stone">
                Loading sign-in form...
              </div>
            }
          >
            <LoginFormContent />
          </Suspense>
        </div>
      </main>
      <Footer />
    </>
  );
}
