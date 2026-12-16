import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TreeStateProvider, useTreeState } from "./treeState";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

let api: ReturnType<typeof useTreeState>;
function Probe() {
  api = useTreeState();
  return null;
}
const mount = () =>
  render(
    <TreeStateProvider userId="u1">
      <Probe />
    </TreeStateProvider>,
  );

describe("the term to open", () => {
  it("opens only the chosen term, and leaves what is open inside a term alone", () => {
    mount();
    act(() => api.expandMany(["fall", "spring", "summer", "course-in-spring"]));
    act(() => api.openOnly("spring", ["fall", "spring", "summer"]));
    expect([...api.expanded].sort()).toEqual(["course-in-spring", "spring"]);
  });

  it("no choice until one is made; the choice is remembered on this device and can be cleared", () => {
    mount();
    expect(api.defaultTerm).toBeNull();
    act(() => api.setDefaultTerm("fall"));
    expect(api.defaultTerm).toBe("fall");
    cleanup();
    mount();
    expect(api.defaultTerm).toBe("fall");
    act(() => api.setDefaultTerm(null));
    cleanup();
    mount();
    expect(api.defaultTerm).toBeNull();
  });
});
