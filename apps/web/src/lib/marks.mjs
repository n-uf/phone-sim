// What the documents of the site tell each other: the phone's iframe, the page around it, and the next page.

/** The names of the phone's iframe: the site in it, and the page to play with. A name stays while pages come and go. */
export const FRAME_NAME = "phone-sim-site";
export const PLAY_NAME = "phone-sim-play";

/** Keys of the tab's own storage: the finish picked last, and where in which page one was reading. */
export const KEYS = { colour: "phone-sim-colour", place: "phone-sim-place" };

/** Said in the window just before the stage's phone gets its 3D body: a phone beside the text gives up its own by then. */
export const BODY_COMES = "phone-sim-body-comes";

/** From this size on there is room for the words and the phone beside them. */
export const WIDE = "(min-width: 860px) and (min-height: 640px)";
/** A narrow window, as a real phone's: on the home page the phone stands above the words. In a low one the site stands alone. */
export const POCKET = "(max-width: 859.98px) and (min-height: 480px)";
