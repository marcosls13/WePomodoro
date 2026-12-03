import { ApiError } from "../api/common.js";
import { getOutcome, isChoice, type Choice, type Outcome } from "../rps/rps.js";
import { defineGame, type Seat } from "./rules.js";

interface State {
  picks: [Choice | null, Choice | null];
  round: number;
  last: { picks: [Choice, Choice]; winner: Seat | null } | null;
}

export interface RpsView {
  round: number;
  picked: boolean;
  opponentPicked: boolean;
  last: { yours: Choice; theirs: Choice; outcome: Outcome } | null;
}

// Both players pick at the same time; a finished round starts the next one.
export const rpsRules = defineGame<State>({
  start: () => ({ picks: [null, null], round: 1, last: null }),
  move(state, seat, move) {
    if (!isChoice(move)) throw new ApiError(400, "Invalid choice");
    if (state.picks[seat] !== null)
      throw new ApiError(409, "You already picked this round");
    const picks: State["picks"] = [...state.picks];
    picks[seat] = move;
    const [first, second] = picks;
    if (first === null || second === null)
      return { state: { ...state, picks } };
    const outcome = getOutcome(first, second);
    const winner = outcome === "draw" ? null : outcome === "win" ? 0 : 1;
    return {
      state: {
        picks: [null, null],
        round: state.round + 1,
        last: { picks: [first, second], winner },
      },
      result: { winner },
    };
  },
  view(state, seat): RpsView {
    const other = seat === 0 ? 1 : 0;
    const { last } = state;
    return {
      round: state.round,
      picked: state.picks[seat] !== null,
      opponentPicked: state.picks[other] !== null,
      last: last && {
        yours: last.picks[seat],
        theirs: last.picks[other],
        outcome:
          last.winner === null ? "draw" : last.winner === seat ? "win" : "lose",
      },
    };
  },
});
