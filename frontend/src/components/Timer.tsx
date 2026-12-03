import { formatTime } from "../lib/timer";

// Each digit sits in a cell as wide as a "0", so the text never shifts when a
// narrower digit (like 1) replaces a wider one. formatTime is always "MM:SS".
function Digit({ children }: { children: string | undefined }) {
  return (
    <span aria-hidden="true" className="inline-block w-[1ch] text-center">
      {children}
    </span>
  );
}

export default function Timer({ remaining }: { remaining: number }) {
  const text = formatTime(remaining);
  return (
    <p
      aria-label={text}
      className="tabular-nums dark:text-white dark:bg-slate-900"
    >
      <Digit>{text[0]}</Digit>
      <Digit>{text[1]}</Digit>
      <span aria-hidden="true">:</span>
      <Digit>{text[3]}</Digit>
      <Digit>{text[4]}</Digit>
    </p>
  );
}
