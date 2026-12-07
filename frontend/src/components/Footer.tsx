import { Link } from "react-router";

// Links to the legal pages. Shown on the public pages and on the screens of a
// signed-in user that have room for it (Create, Profile); not inside a study
// room, where the timer and the break view use the whole screen.
export default function Footer() {
  const link = "hover:text-red-600 dark:hover:text-red-400 transition-colors";
  return (
    <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-6 py-4 text-xs text-gray-500 dark:text-gray-400">
      <span>WePomodoro · 42 Madrid</span>
      <Link to="/privacy" className={link}>
        Privacy Policy
      </Link>
      <Link to="/terms" className={link}>
        Terms of Service
      </Link>
    </footer>
  );
}
