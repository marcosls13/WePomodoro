import type { ReactNode } from "react";
import { Link } from "react-router";

// Shared frame of the Privacy Policy and Terms of Service pages. They are public
// routes inside PublicLayout, which fixes the height on large screens, so the
// text scrolls inside this frame.
export default function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-12">
      <article className="mx-auto max-w-3xl rounded-3xl border border-gray-100 bg-white/90 p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
        {/* "/" sends signed-in visitors on to /create. */}
        <Link
          to="/"
          className="text-sm font-semibold text-gray-500 hover:text-red-600 dark:text-gray-400"
        >
          ← Back to WePomodoro
        </Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
          {title}
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Last updated: {updated}
        </p>
        <div className="mt-8 space-y-8 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
          {children}
        </div>
      </article>
    </div>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-gray-900 dark:text-white">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}
