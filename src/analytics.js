// Product analytics (PostHog). Events describe what people do — never health values.
// Set VITE_POSTHOG_KEY in Vercel to switch it on; without it every call is a no-op.
import posthog from "posthog-js";

const KEY = import.meta.env.VITE_POSTHOG_KEY;
const HOST = import.meta.env.VITE_POSTHOG_HOST || "https://us.i.posthog.com";
let on = false;

export function initAnalytics() {
  if (!KEY || on || typeof window === "undefined") return;
  posthog.init(KEY, {
    api_host: HOST,
    autocapture: false,              // clicks can carry on-screen numbers: we send explicit events only
    capture_pageview: true,
    capture_pageleave: true,
    disable_session_recording: true, // the dashboard shows health data: never record it
    mask_all_text: true,
    mask_all_element_attributes: true,
    persistence: "localStorage+cookie",
    person_profiles: "identified_only",
  });
  posthog.identify("owner");         // becomes the account id once sign-in ships
  on = true;
}
// Our own usage log (always on): names only, batched to POST /events.
let base = "", secret = "", queue = [];
export function setEventsAuth(apiURL, apiSecret) { base = (apiURL || "").replace(/\/sync\/?$/, "").replace(/\/$/, ""); secret = apiSecret || ""; }
function flushEvents(keepalive = false) {
  if (!queue.length || !base || !secret) return;
  const events = queue.splice(0, 100);
  fetch(`${base}/events`, { method: "POST", keepalive, headers: { "Content-Type": "application/json", "x-api-secret": secret, "x-platform": "web" },
    body: JSON.stringify({ platform: "web", events }) }).catch(() => {});
}
if (typeof window !== "undefined") {
  setInterval(() => flushEvents(), 5000);
  window.addEventListener("pagehide", () => flushEvents(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushEvents(true); });
}

export const track = (event, props = {}) => { queue.push({ name: event }); if (on) posthog.capture(event, { ...props, platform: "web" }); };
export const screen = (name) => { if (name) queue.push({ screen: String(name) }); if (on) posthog.capture("$screen", { $screen_name: name, platform: "web" }); };
