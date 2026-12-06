export interface TimerSettings {
  focusSeconds: number;
  breakSeconds: number;
}
export function timerAt(
  startedAt: number | null,
  settings: TimerSettings,
  serverNow: number,
) {
  if (startedAt === null)
    return { phase: "waiting" as const, remaining: settings.focusSeconds };
  const elapsed = Math.max(0, (serverNow - startedAt) / 1000);
  const position = elapsed % (settings.focusSeconds + settings.breakSeconds);
  const focus = position < settings.focusSeconds;
  return {
    phase: focus ? ("focus" as const) : ("break" as const),
    remaining: Math.ceil(
      focus
        ? settings.focusSeconds - position
        : settings.focusSeconds + settings.breakSeconds - position,
    ),
  };
}
export function formatTime(seconds: number): string {
  const value = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

// How long until the displayed second changes (timerAt flips on whole seconds
// since the start), so every tab can redraw at the same instant.
export function msUntilNextSecond(startedAt: number, serverNow: number) {
  if (serverNow < startedAt) return startedAt - serverNow;
  return 1000 - ((serverNow - startedAt) % 1000);
}
