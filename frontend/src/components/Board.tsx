import Square from "./Square.tsx";

interface BoardProps {
  squares: (string | null)[];
  onPlay: (index: number) => void;
  winningLine: number[] | null;
}

// Centro de cada celda en un viewBox de 100x100 (rejilla 3x3)
function getCenter(index: number) {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return { x: (col + 0.5) * (100 / 3), y: (row + 0.5) * (100 / 3) };
}

function Board({ squares, onPlay, winningLine }: BoardProps) {
  let lineProps = null;

  if (winningLine) {
    const start = getCenter(winningLine[0]);
    const end = getCenter(winningLine[2]);
    lineProps = { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
  }

  return (
    <div className="relative my-4 grid grid-cols-[repeat(3,80px)] grid-rows-[repeat(3,80px)] justify-center gap-[4px]">
      {squares.map((square, index) => (
        <Square
          key={index}
          value={square}
          onSquareClick={() => {
            onPlay(index);
          }}
        />
      ))}

      {lineProps && (
        <svg
          className="pointer-events-none absolute left-1/2 top-0 h-[248px] w-[248px] -translate-x-1/2"
          viewBox="0 0 100 100"
        >
          <line
            {...lineProps}
            pathLength={1}
            className="animate-draw-line stroke-[#43a047] stroke-3 [stroke-dasharray:1] [stroke-dashoffset:1] [stroke-linecap:round]"
          />
        </svg>
      )}
    </div>
  );
}

export default Board;
