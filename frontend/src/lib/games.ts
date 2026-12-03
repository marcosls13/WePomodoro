// Multiplayer games, by the id the server knows them by (backend games/index.ts).
export const GAME_TITLES: Record<string, string> = {
  rps: "Rock Paper Scissors",
};

export const gameTitle = (id: string) => GAME_TITLES[id] ?? id;
