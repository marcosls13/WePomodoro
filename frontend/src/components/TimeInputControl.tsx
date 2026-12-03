export default function TimeInputControl({
  label,
  value,
  onChange,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  max?: number;
}) {
  const handleDecrement = () => {
    if (value > 1) onChange(value - 1);
  };

  const handleIncrement = () => {
    if (max === undefined || value < max) onChange(value + 1);
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-gray-600">{label}</label>
      <div className="flex items-center border border-gray-200 rounded-full bg-gray-50 overflow-hidden shadow-sm">
        <button
          type="button"
          onClick={handleDecrement}
          className="px-4 py-2 text-gray-500 hover:bg-gray-200 transition-colors font-bold cursor-pointer"
        >
          -
        </button>

        <input
          type="number"
          min={1}
          max={max}
          step={1}
          value={value}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next))
              onChange(
                Math.max(
                  1,
                  Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.trunc(next)),
                ),
              );
          }}
          className="min-w-0 flex-1 text-center bg-transparent focus:outline-none text-sm font-medium text-gray-800 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [-moz-appearance:textfield]"
        />

        <button
          type="button"
          onClick={handleIncrement}
          disabled={max !== undefined && value >= max}
          className="px-4 py-2 text-gray-500 hover:bg-gray-200 transition-colors font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>
    </div>
  );
}
