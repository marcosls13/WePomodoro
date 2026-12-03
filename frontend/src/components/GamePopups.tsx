import type { ReactNode } from "react";
import type { GameLobbyApi } from "../hooks/useGameLobby";
import { gameTitle } from "../lib/games";

function Popup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800"
      >
        <h2 className="font-bold text-gray-900 dark:text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

const secondary =
  "cursor-pointer rounded-full px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-slate-700";
const primary =
  "cursor-pointer rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700";

const declinedText = {
  declined: (name: string) => `${name} declined your invitation.`,
  expired: (name: string) => `${name} did not answer your invitation.`,
  unavailable: (name: string) => `${name} is no longer available.`,
};

// The three popups of the invitation flow, whatever game screen is open.
export default function GamePopups({ lobby }: { lobby: GameLobbyApi }) {
  const { incoming, declined, opponentLeft } = lobby;
  return (
    <>
      {incoming && (
        <Popup title="Game invitation">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {incoming.from} invited you to play {gameTitle(incoming.game)}.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => void lobby.respond(incoming.inviteId, false)}
              className={secondary}
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => void lobby.respond(incoming.inviteId, true)}
              className={primary}
            >
              Accept
            </button>
          </div>
        </Popup>
      )}
      {declined && (
        <Popup title="Invitation not accepted">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {declinedText[declined.reason](declined.name)} You can challenge
            someone else.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                lobby.dismiss("declined");
              }}
              className={primary}
            >
              Close
            </button>
          </div>
        </Popup>
      )}
      {opponentLeft && (
        <Popup title="Match ended">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {opponentLeft} left the match.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                lobby.dismiss("opponentLeft");
              }}
              className={primary}
            >
              Close
            </button>
          </div>
        </Popup>
      )}
    </>
  );
}
