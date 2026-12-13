import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "./states";

describe("ErrorState", () => {
  it("offers only Try again inside a page", () => {
    render(<ErrorState error={new Error("x")} onRetry={() => {}} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Home" })).toBeNull();
  });

  it("offers Try again and Home for a whole screen that did not load", () => {
    const retry = vi.fn();
    render(<ErrorState error={new Error("x")} onRetry={retry} home />);
    screen.getByRole("button", { name: "Try again" }).click();
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
  });
});
