"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShoppingBag,
  Store,
  User,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import type { ApiError, AuthUser, PublicRegisterRole } from "@/lib/api/types";

const ROLE_OPTIONS: {
  value: PublicRegisterRole;
  title: string;
  subtitle: string;
  icon: typeof ShoppingBag;
}[] = [
  {
    value: "Customer",
    title: "Customer",
    subtitle: "Browse store catalogues and explore virtual shops",
    icon: ShoppingBag,
  },
  {
    value: "Owner",
    title: "Store Owner",
    subtitle: "Onboard your shop, upload photos, and manage products",
    icon: Store,
  },
];

export default function RegisterPage() {
  const router = useRouter();
  const [role, setRole] = useState<PublicRegisterRole>("Customer");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [createdUser, setCreatedUser] = useState<AuthUser | null>(null);

  const passwordLongEnough = password.length >= 8;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phoneNumber.trim();

    if (!trimmedName || !trimmedEmail || !trimmedPhone || !password) {
      setError("All fields are required to create an account.");
      return;
    }

    if (!passwordLongEnough) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: trimmedName,
          email: trimmedEmail,
          phoneNumber: trimmedPhone,
          password,
          role,
        }),
      });

      const payload = (await response.json()) as AuthUser & {
        authenticated?: boolean;
        error?: ApiError;
      };

      if (!response.ok) {
        setError(
          payload?.error?.message ??
            "Unable to complete registration. Please review your details."
        );
        if (payload?.error?.fieldErrors) {
          setFieldErrors(payload.error.fieldErrors);
        }
        return;
      }

      if (payload.authenticated) {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      setCreatedUser({
        id: payload.id,
        fullName: payload.fullName,
        role: payload.role,
      });
    } catch {
      setError(
        "Unable to reach the registration service. Please verify the backend is running."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Navbar variant="solid" />
      <main className="min-h-screen bg-cream pt-28 pb-24 text-charcoal lg:pt-36">
        <div className="px-6 lg:px-10">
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
                  src="/images/kirana-spices.jpg"
                  alt="Warm editorial shelves of Indian spices, grains, and jars"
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
                  Join Immersive India
                </p>
                <h2 className="mt-4 text-3xl leading-tight font-semibold tracking-tight text-cream">
                  Discover local stores or bring your storefront online.
                </h2>
              </div>

              <div className="relative z-10 space-y-3 border-t border-cream/15 p-10 text-sm text-beige/85">
                <p>
                  <strong className="font-semibold text-cream">Customers</strong>{" "}
                  gain authenticated access to store product catalogues.
                </p>
                <p>
                  <strong className="font-semibold text-cream">Store Owners</strong>{" "}
                  can upload storefront photos, submit shop requests, and manage
                  products.
                </p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.7,
                delay: 0.08,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="border border-charcoal/12 bg-beige/45 p-8 sm:p-12 lg:col-span-7"
            >
              {createdUser ? (
                <div className="py-6">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-forest text-cream">
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <p className="mt-6 font-mono text-xs tracking-[0.2em] text-olive uppercase">
                    Registration Complete
                  </p>
                  <h1 className="mt-2 text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">
                    Welcome, {createdUser.fullName}.
                  </h1>
                  <p className="mt-3 max-w-md text-sm leading-relaxed text-stone">
                    Your{" "}
                    <span className="font-semibold text-charcoal">
                      {createdUser.role}
                    </span>{" "}
                    account has been created. Sign in next to start your
                    authenticated session.
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <Link
                      href={`/login?registered=1&email=${encodeURIComponent(email.trim())}`}
                      className="inline-flex items-center gap-2.5 rounded-full bg-forest px-8 py-4 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark"
                    >
                      <span>Proceed to Sign In</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link
                      href="/"
                      className="inline-flex items-center rounded-full border border-charcoal/20 px-6 py-4 text-xs font-semibold tracking-[0.14em] text-charcoal uppercase transition-colors hover:border-forest hover:text-forest"
                    >
                      Back to Home
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  <p className="font-mono text-xs tracking-[0.2em] text-olive uppercase">
                    Create Account
                  </p>
                  <h1 className="mt-3 text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">
                    Get started.
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-stone">
                    Choose your account role and complete your details below.
                  </p>

                  <AnimatePresence>
                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        role="alert"
                        className="mt-6 border border-red-800/25 bg-red-950/5 px-4 py-3.5 text-sm text-red-900"
                      >
                        <div className="flex items-start gap-3">
                          <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{error}</span>
                        </div>
                        {Object.keys(fieldErrors).length > 0 && (
                          <ul className="mt-2 list-disc space-y-1 pl-7 text-xs">
                            {Object.entries(fieldErrors).flatMap(
                              ([field, messages]) =>
                                messages.map((msg, idx) => (
                                  <li key={`${field}-${idx}`}>
                                    <span className="font-mono uppercase">
                                      {field}:
                                    </span>{" "}
                                    {msg}
                                  </li>
                                ))
                            )}
                          </ul>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="mt-8 space-y-6"
                  >
                    <div>
                      <span className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase">
                        Account Role
                      </span>
                      <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {ROLE_OPTIONS.map((option) => {
                          const Icon = option.icon;
                          const selected = role === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => setRole(option.value)}
                              aria-pressed={selected}
                              className={`relative flex items-start gap-3.5 overflow-hidden border p-4 text-left transition-colors ${
                                selected
                                  ? "border-forest text-cream"
                                  : "border-charcoal/15 bg-cream text-charcoal hover:border-charcoal/35"
                              }`}
                            >
                              {selected && (
                                <motion.span
                                  layoutId="register-role-highlight"
                                  transition={{
                                    type: "spring",
                                    stiffness: 340,
                                    damping: 30,
                                  }}
                                  className="absolute inset-0 bg-forest"
                                />
                              )}
                              <Icon
                                className={`relative z-10 mt-0.5 h-5 w-5 shrink-0 ${
                                  selected ? "text-cream" : "text-forest"
                                }`}
                                aria-hidden="true"
                              />
                              <div className="relative z-10">
                                <p className="text-sm font-semibold">
                                  {option.title}
                                </p>
                                <p
                                  className={`mt-1 text-xs leading-relaxed ${
                                    selected ? "text-beige/85" : "text-stone"
                                  }`}
                                >
                                  {option.subtitle}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="register-fullname"
                          className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase"
                        >
                          Full Name
                        </label>
                        <div className="relative mt-2">
                          <User
                            className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-stone"
                            aria-hidden="true"
                          />
                          <input
                            id="register-fullname"
                            name="fullName"
                            type="text"
                            autoComplete="name"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Aarav Sharma"
                            className="w-full border border-charcoal/15 bg-cream py-3.5 pr-4 pl-11 text-sm text-charcoal placeholder:text-stone/60 focus:border-forest focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="register-phone"
                          className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase"
                        >
                          Phone Number
                        </label>
                        <div className="relative mt-2">
                          <Phone
                            className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-stone"
                            aria-hidden="true"
                          />
                          <input
                            id="register-phone"
                            name="phoneNumber"
                            type="tel"
                            autoComplete="tel"
                            required
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="9876543210"
                            className="w-full border border-charcoal/15 bg-cream py-3.5 pr-4 pl-11 text-sm text-charcoal placeholder:text-stone/60 focus:border-forest focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="register-email"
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
                          id="register-email"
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
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="register-password"
                          className="block font-mono text-xs tracking-[0.14em] text-charcoal uppercase"
                        >
                          Password
                        </label>
                        <span
                          className={`font-mono text-[11px] ${
                            password.length === 0
                              ? "text-stone"
                              : passwordLongEnough
                                ? "text-forest"
                                : "text-amber-700"
                          }`}
                        >
                          {passwordLongEnough
                            ? "8+ characters met"
                            : "Min. 8 characters"}
                        </span>
                      </div>
                      <div className="relative mt-2">
                        <Lock
                          className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-stone"
                          aria-hidden="true"
                        />
                        <input
                          id="register-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="At least 8 characters"
                          className="w-full border border-charcoal/15 bg-cream py-3.5 pr-12 pl-11 text-sm text-charcoal placeholder:text-stone/60 focus:border-forest focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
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
                      <span>
                        {submitting
                          ? "Creating Account..."
                          : `Create ${role} Account`}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>

                  <div className="mt-8 border-t border-charcoal/10 pt-6 text-sm text-stone">
                    <span>Already have an account? </span>
                    <Link
                      href="/login"
                      className="font-semibold text-forest underline-offset-4 hover:underline"
                    >
                      Sign in
                    </Link>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
