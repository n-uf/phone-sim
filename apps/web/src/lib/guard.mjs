// A site that somebody has put into the phone may lead back to this one, and then stands in that frame as one of ours: with the
// frame's sandbox, which gives it scripts and its own origin, our page could reach the page around it. So the first line of each
// page stops it there, before anything else runs. Our own frames have no sandbox.

/**
 * The script, first in the `<head>` of every page of ours; ../../scripts/template.mjs writes it into the template's too. The mark on the
 * frame tells the page around it (../components/demos/phone/theirs.ts).
 */
export const GUARD = 'try{const f=frameElement;if(f?.hasAttribute("sandbox")){f.dataset.stopped="";stop();location.replace("about:blank")}}catch{}';
