/** Where the browser extension is listed. */
export const CHROME_STORE = "https://chromewebstore.google.com/detail/gchoicfjhdjggmpjmgjopdklbkfcmhli";
export const EDGE_STORE = "https://microsoftedge.microsoft.com/addons/detail/igmikmgahdniamhadbhkpkhjcmdkhkpc";

export type StoreBrowser = "chrome" | "edge";

/** Edge says so in its user agent ("Edg/"); everything else gets Chrome's store first. */
export function visitorBrowser(): StoreBrowser {
  if (typeof navigator === "undefined") return "chrome";
  return /\bEdg\//.test(navigator.userAgent) ? "edge" : "chrome";
}
