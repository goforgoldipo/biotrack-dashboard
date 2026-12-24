import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test, vi, afterEach } from "vitest";
import { FeedSyncCard } from "../App.jsx";

const feeds = (last, d) => ({ phone: { last, hours: 0, status: "green" }, feeds: [{ name: "Oura", kind: "daily", last: "2026-12-24", daysSince: d, status: d < 2 ? "green" : "red", provides: ["sleep"] }] });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("Resync from the web", () => {
  test("wakes the phone, waits for a newer sync and confirms", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let n = 0;
    global.fetch = vi.fn(async (url, o) => {
      if (url.endsWith("/feeds/resync")) return { ok: true, json: async () => ({ ok: true, sent: 1 }) };
      n++; return { ok: true, json: async () => n === 1 ? feeds("2026-12-24T10:00:00Z", 3) : feeds("2026-12-24T18:00:00Z", 0) };
    });
    render(<FeedSyncCard base="http://api" H={{ "x-api-secret": "k" }} card={{}} h2={{}} />);
    await screen.findByText("Oura");
    fireEvent.click(screen.getByText("Resync"));
    await vi.advanceTimersByTimeAsync(11000);
    await waitFor(() => expect(screen.getByText(/Synced\. BodyData has Oura data through today/)).toBeTruthy());
    expect(fetch.mock.calls.filter(c => c[0].endsWith("/feeds")).length).toBe(2);
  });
  test("explains when no iPhone can be woken", async () => {
    global.fetch = vi.fn(async (url) => url.endsWith("/resync") ? { ok: true, json: async () => ({ ok: true, sent: 0 }) } : { ok: true, json: async () => feeds("x", 0) });
    render(<FeedSyncCard base="http://api" H={{ "x-api-secret": "k" }} card={{}} h2={{}} />);
    fireEvent.click(await screen.findByText("Resync"));
    await screen.findByText(/No iPhone is set up/);
  });
});
