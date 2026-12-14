// ============================================================================
// LIVE RESIDENTS DATA CONFIG — Change this ONE URL to your GitHub raw file!
// Example: 'https://raw.githubusercontent.com/<username>/<repo>/main/residents.json'
// The public site always tries this remote raw URL first (with ?t=... cache-busting)
// so new houses appear without redeploying code, and automatically falls back
// to local ./residents.json if the remote fetch fails or times out.
// ============================================================================
export const REMOTE_RESIDENTS_URL = 'https://raw.githubusercontent.com/mdshoheb2786/bazi-nagar/main/residents.json';
export const LOCAL_RESIDENTS_URL = './residents.json';
export const RESIDENTS_FETCH_TIMEOUT_MS = 4500;
