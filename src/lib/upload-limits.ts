/** Shared upload limits — safe for client + server (no Node imports). */

export const SCREENSHOT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const VERIFICATION_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
/** Per-clip size cap (each of up to MAX_OC_BREAK_CLIPS files). */
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024; // 50 MB
/** Per-clip duration cap for MP4/WEBM (GIFs skip this). */
export const VIDEO_MAX_DURATION_SEC = 10;
/** Max OC-break clips per regear submission. */
export const MAX_OC_BREAK_CLIPS = 3;
