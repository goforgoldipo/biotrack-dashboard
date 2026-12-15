import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { NotesPanel, useNotes } from "../Notes.jsx";

const effects = [{ key: "weight", label: "Weight", unit: "lb", diff: 2.1, tone: "neutral", when: "next day", n: 4, hits: 4, strength: "early" }];
const note = { id: "1", day: "2026-01-05", text: "Ate out at Chili's", via: "text", tags: [{ key: "ate_out", label: "Ate out", kind: "food" }], effects };
const body = { notes: [note], patterns: [{ key: "ate_out", label: "Ate out", days: 4, effects }], learning: [{ key: "sweets", label: "Sweets", days: 1, need: 2 }], minDays: 3 };
let calls, failSave;
const Page = () => <NotesPanel store={useNotes("http://api.test", "k")} apiSecret="k" />;

beforeEach(() => {
  localStorage.clear(); calls = []; failSave = false;
  vi.stubGlobal("fetch", vi.fn(async (url, o) => {
    const path = url.replace("http://api.test", ""); calls.push([path, o.body && JSON.parse(o.body)]);
    if (path === "/notes" && failSave) return { ok: false, status: 500, json: async () => ({ error: "Server down." }) };
    return { ok: true, status: 200, json: async () => path.startsWith("/notes?") ? body : { ok: true, note } };
  }));
});
afterEach(() => { vi.unstubAllGlobals(); delete window.SpeechRecognition; });

describe("Notes", () => {
  test("shows notes, their effects and learned patterns", async () => {
    render(<Page />);
    expect(await screen.findByText("Ate out at Chili's")).toBeTruthy();
    expect(screen.getAllByText("+2.1 lb").length).toBe(2);
    expect(screen.getByText(/Sweets \(2 more days\)/)).toBeTruthy();
  });
  test("saves typed text and clears the box", async () => {
    render(<Page />); const box = screen.getByLabelText("What happened today?");
    fireEvent.change(box, { target: { value: "4 cookies" } }); fireEvent.click(screen.getByText("Save note"));
    await waitFor(() => expect(box.value).toBe(""));
    expect(calls.find(c => c[0] === "/notes")[1]).toMatchObject({ text: "4 cookies", via: "text", dayPicked: false });
  });
  test("a failed save keeps the text and retries with the same id", async () => {
    failSave = true; render(<Page />); const box = screen.getByLabelText("What happened today?");
    fireEvent.change(box, { target: { value: "4 cookies" } }); fireEvent.click(screen.getByText("Save note"));
    await screen.findByText(/Server down/); expect(box.value).toBe("4 cookies");
    failSave = false; fireEvent.click(screen.getByText("Save note")); await waitFor(() => expect(box.value).toBe(""));
    const ids = calls.filter(c => c[0] === "/notes").map(c => c[1].clientId); expect(ids[0]).toBe(ids[1]);
  });
  test("dictation adds to typed text and survives a pause", async () => {
    let r; window.SpeechRecognition = class { constructor() { r = this; } start() {} stop() { this.onend?.(); } abort() {} };
    render(<Page />); const box = screen.getByLabelText("What happened today?");
    fireEvent.change(box, { target: { value: "Busy day." } }); fireEvent.click(screen.getByText("Speak"));
    act(() => r.onresult({ results: [[{ transcript: "ate out" }]] }));
    act(() => r.onend());                                                   // browser ends the session on a pause
    act(() => r.onresult({ results: [[{ transcript: "at Chilis" }]] }));
    expect(box.value).toBe("Busy day. ate out at Chilis");
    fireEvent.click(screen.getByText("Save note")); await waitFor(() => expect(box.value).toBe(""));
    expect(calls.find(c => c[0] === "/notes")[1].via).toBe("voice");
  });
  test("moves old browser-only notes to the account once", async () => {
    localStorage.setItem("bt_notes", JSON.stringify([{ id: 7, text: "old", date: "2026-01-01", tags: ["food"] }]));
    const a = render(<Page />); await screen.findByText("Ate out at Chili's"); a.unmount();
    render(<Page />); await screen.findByText("Ate out at Chili's");
    const imp = calls.filter(c => c[0] === "/notes/import"); expect(imp.length).toBe(1);
    expect(imp[0][1].notes).toEqual([{ clientId: "web-7", text: "old", day: "2026-01-01" }]);
  });
});
