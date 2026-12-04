interface SquareProps {
  value: string | null;
  onSquareClick: () => void;
}

function Square({ value, onSquareClick }: SquareProps) {
  return (
    <button
      className="cursor-pointer rounded border border-[#e5e4e7] bg-white text-5xl font-bold dark:border-[#2e303a] dark:bg-[#1f2028]"
      onClick={onSquareClick}
    >
      {value && (
        <span
          className={`inline-block animate-pop ${
            value === "X" ? "text-[#e53935]" : "text-[#1e88e5]"
          }`}
        >
          {value}
        </span>
      )}
    </button>
  );
}

export default Square;
