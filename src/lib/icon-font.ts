/**
 * Every Material Symbol the site shows. The whole font is 1.4 MB, so only these are requested.
 * To use a new icon, add its name here.
 */
export const ICON_NAMES = [
  "account_balance_wallet",
  "add_circle",
  "arrow_back",
  "arrow_forward",
  "bolt",
  "dashboard",
  "description",
  "home",
  "lock",
  "logout",
  "record_voice_over",
  "settings",
  "shopping_bag",
  "support_agent",
  "tune",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

// Google Fonts only accepts the names in alphabetical order.
export const ICON_FONT_URL = `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400,0..1,0&icon_names=${[...ICON_NAMES].sort().join(",")}&display=block`;
