import type {
  GameEnd,
  GamePlayer,
  GameStarted,
  GameState,
  IncomingInvite,
  InviteEnd,
} from "../roomTypes";
import type { Score } from "./rps";

export interface ActiveMatch {
  game: string;
  opponent: string;
  view: unknown; // each game defines and reads its own view
  score: Score; // wins/losses/draws over the match, kept by the server
}

export interface LobbyState {
  players: GamePlayer[];
  incoming: IncomingInvite | null; // popup: someone invited you
  declined: InviteEnd | null; // popup: your invitation was not accepted
  match: ActiveMatch | null;
  opponentLeft: string | null; // popup: name of the player who left
}

export const INITIAL_LOBBY: LobbyState = {
  players: [],
  incoming: null,
  declined: null,
  match: null,
  opponentLeft: null,
};

export type LobbyAction =
  | { type: "players"; players: GamePlayer[] }
  | { type: "invited"; invite: IncomingInvite }
  | { type: "invite-cancelled"; inviteId: string }
  | { type: "invite-ended"; end: InviteEnd }
  | { type: "started"; started: GameStarted }
  | { type: "state"; state: GameState }
  | { type: "ended"; end: GameEnd }
  | { type: "dismiss"; popup: "declined" | "opponentLeft" }
  | { type: "reset" };

export function lobbyReducer(
  state: LobbyState,
  action: LobbyAction,
): LobbyState {
  switch (action.type) {
    case "players":
      return { ...state, players: action.players };
    case "invited":
      return { ...state, incoming: action.invite };
    case "invite-cancelled":
      return state.incoming?.inviteId === action.inviteId
        ? { ...state, incoming: null }
        : state;
    case "invite-ended":
      return { ...state, declined: action.end };
    case "started":
      return {
        ...state,
        incoming: null,
        declined: null,
        opponentLeft: null,
        match: {
          game: action.started.game,
          opponent: action.started.opponent,
          view: action.started.view,
          score: action.started.score,
        },
      };
    case "state":
      if (state.match?.game !== action.state.game) return state;
      return {
        ...state,
        match: {
          ...state.match,
          view: action.state.view,
          score: action.state.score,
        },
      };
    case "ended":
      return {
        ...state,
        match: null,
        opponentLeft:
          action.end.reason === "opponent-left" ? action.end.name : null,
      };
    case "dismiss":
      return { ...state, [action.popup]: null };
    case "reset":
      return INITIAL_LOBBY;
  }
}
