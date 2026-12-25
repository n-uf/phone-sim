// What the screens share: the fonts, and the colors that come from the tea.
import { mix } from "./color";

export const LIGHT = "BricolageGrotesque_300Light";
export const REGULAR = "BricolageGrotesque_400Regular";
export const STRONG = "BricolageGrotesque_600SemiBold";

export const inkOf = (tea: string): string => mix(tea, "#0d0b08", 0.26);
export const paperOf = (tea: string): string => mix(tea, "#ffffff", 0.05);
export const paleOf = (tea: string, share: number): string => mix(tea, "#ffffff", share);
