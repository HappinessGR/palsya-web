/** Shared by the /contact form (client) and its server action. */
export const MESSAGE_MAX = 5000;
export const NAME_MAX = 120;
export const PHONE_MAX = 32;
/** Digits, spaces and + ( ) - . only, with at least 6 digits. Optional field. */
export const PHONE_PATTERN = "[+0-9 ().\-]{6,32}";
export const isValidPhone = (s: string) => new RegExp(`^${PHONE_PATTERN}$`).test(s) && (s.match(/\d/g)?.length ?? 0) >= 6;
