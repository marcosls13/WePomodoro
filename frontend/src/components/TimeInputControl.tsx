import { useId } from "react";
import {
  MAX_MINUTES,
  MIN_MINUTES,
  onlyDigits,
  parseMinutes,
  stepMinutes,
} from "../lib/minutes";

// A minutes field with -/+ buttons. It holds the text exactly as typed (it can
// be empty or out of range while the user is still typing); the parent decides
// when to use it, with parseMinutes. Out-of-range text is marked, not corrected.
export default function TimeInputControl({
  label,
  value,
  onChange,
  max = MAX_MINUTES,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  max?: number;
}) {
  const id = useId();
  const minutes = parseMinutes(value, max);
  const invalid = minutes === null;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-gray-600">
        {label}
      </label>
      <div
        className={`flex items-center border rounded-full bg-gray-50 overflow-hidden shadow-sm ${invalid ? "border-red-500" : "border-gray-200"}`}
      >
        <button
          type="button"
          aria-label={`${label}: one minute less`}
          onClick={() => {
            onChange(stepMinutes(value, -1, max));
          }}
          disabled={minutes !== null && minutes <= MIN_MINUTES}
          className="px-4 py-2 text-gray-500 hover:bg-gray-200 transition-colors font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          -
        </button>

        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={String(max).length}
          aria-invalid={invalid}
          value={value}
          onChange={(e) => {
            onChange(onlyDigits(e.target.value));
          }}
          className="min-w-0 flex-1 text-center bg-transparent focus:outline-none text-sm font-medium text-gray-800"
        />

        <button
          type="button"
          aria-label={`${label}: one minute more`}
          onClick={() => {
            onChange(stepMinutes(value, 1, max));
          }}
          disabled={minutes !== null && minutes >= max}
          className="px-4 py-2 text-gray-500 hover:bg-gray-200 transition-colors font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>
    </div>
  );
}
