import { formatTime } from "../lib/timer";
export default function Timer({ remaining }: { remaining: number }) {
  return (
    <p className="dark:text-white dark:bg-slate-900">{formatTime(remaining)}</p>
  );
}
