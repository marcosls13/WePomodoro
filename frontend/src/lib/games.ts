// The minigames, by the id used in the menu. rps and tictactoe are played
// against another player through the lobby (backend games/index.ts knows them by
// the same id); cookie is single-player and never touches the server.
export const GAME_TITLES: Record<string, string> = {
  rps: "Rock Paper Scissors",
  tictactoe: "Tic Tac Toe",
  cookie: "Cookie Clicker",
};

export const gameTitle = (id: string) => GAME_TITLES[id] ?? id;
