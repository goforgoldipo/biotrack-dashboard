import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { FeedsCard } from "../Brief.jsx";

const status = { phone: { last: "2026-12-24T14:00:00Z", hours: 3, status: "green" }, feeds: [
  { name: "Apple Watch", kind: "daily", last: "2026-12-16", daysSince: 8, status: "red", provides: ["sleep", "HRV"] },
  { name: "Fitbod", kind: "workouts", last: "2026-12-19", daysSince: 5, status: "amber", provides: ["workouts"] },
  { name: "Oura", kind: "daily", last: "2026-12-24", daysSince: 0, status: "green", provides: ["sleep", "steps"] },
] };

describe("Your data feeds", () => {
  test("one row per app with when it last sent data, and a fix-it hint when one is late", () => {
    render(<FeedsCard status={status} />);
    expect(screen.getByText("Your data feeds")).toBeTruthy();
    expect(screen.getByText("2 need a look")).toBeTruthy();
    expect(screen.getByText(/Last data 8 days ago/)).toBeTruthy();
    expect(screen.getByText(/Last workout 5 days ago/)).toBeTruthy();
    expect(screen.getByText(/Last data today/)).toBeTruthy();
    expect(screen.getByText(/stopped sending/)).toBeTruthy();
  });
  test("all green, and nothing when there are no feeds", () => {
    const { container, rerender } = render(<FeedsCard status={{ ...status, feeds: [status.feeds[2]] }} />);
    expect(screen.getByText("All sending")).toBeTruthy();
    rerender(<FeedsCard status={{ phone: status.phone, feeds: [] }} />);
    expect(container.textContent).toBe("");
  });
});
