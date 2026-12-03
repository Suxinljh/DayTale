import { useState, type FormEvent, type ReactNode } from "react";
import { Navigate, Link, useLocation, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

interface AuthPageProps {
  mode: "login" | "register";
}

export function AuthPage({ mode }: AuthPageProps) {
  const { data: session } = authClient.useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? "/";

  if (session) {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "");

    const result =
      mode === "register"
        ? await authClient.signUp.email({ email, password, name })
        : await authClient.signIn.email({ email, password });

    setSubmitting(false);

    if (result.error) {
      setError(result.error.message ?? "Unable to continue. Please try again.");
      return;
    }

    navigate(from, { replace: true });
  };

  return (
    <div className="grid min-h-dvh md:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#cbb9a4] via-[#a98f76] to-[#5d4a3a] p-12 text-paper md:flex">
        <p className="font-display text-2xl">DayTale</p>

        <div className="max-w-md space-y-6">
          <h1 className="text-5xl leading-[1.05]">
            Every day
            <br />
            has a story.
          </h1>
          <p className="text-sm leading-relaxed text-paper/80">
            A quiet place for the photos you already took. Group them into moments,
            follow the timeline, and read your year back like a book.
          </p>
        </div>

        <p className="text-xs tracking-[0.2em] text-paper/60 uppercase">
          Album → Moment → Photo
        </p>
      </section>

      <section className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <p className="font-display text-2xl md:hidden">DayTale</p>

          <h2 className="mt-8 text-3xl md:mt-0">
            {mode === "login" ? "Welcome back." : "Start your first album."}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {mode === "login"
              ? "Sign in to revisit your moments."
              : "Create an account to keep your memories in one timeline."}
          </p>

          <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
            {mode === "register" ? (
              <Field label="Name">
                <input
                  name="name"
                  required
                  autoComplete="name"
                  className="h-11 w-full border-b border-line bg-transparent text-sm outline-none focus:border-ink"
                />
              </Field>
            ) : null}

            <Field label="Email">
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                className="h-11 w-full border-b border-line bg-transparent text-sm outline-none focus:border-ink"
              />
            </Field>

            <Field label="Password">
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                className="h-11 w-full border-b border-line bg-transparent text-sm outline-none focus:border-ink"
              />
            </Field>

            {error ? (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </Button>
          </form>

          <p className="mt-8 text-sm text-muted">
            {mode === "login" ? (
              <>
                New here?{" "}
                <Link to="/register" className="text-ink underline underline-offset-4">
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link to="/login" className="text-ink underline underline-offset-4">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </div>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs tracking-[0.14em] text-muted uppercase">{label}</span>
      {children}
    </label>
  );
}
