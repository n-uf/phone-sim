// What every renderer draws inside its frame, so the five screens compare like for like.

export const SCREEN = Object.freeze({
  title: "Mini app",
  countLabel: "Taps",
  action: "Add one",
  rows: Object.freeze(["Inbox", "Calendar", "Settings"]),
  keptNote: "The count lives inside the frame. Turn the frame off and on: it stays.",
});
