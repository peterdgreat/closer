import { expect, it } from "vitest";
import { chooseMembership } from "./family-choice";

const memberships = [{ family_id: "a", role: "parent" }, { family_id: "b", role: "family" }];
it("opens the joined family even when the user parents elsewhere", () => {
  expect(chooseMembership(memberships, "b")).toEqual(memberships[1]);
});
it("disregards stale membership preferences", () => {
  expect(chooseMembership(memberships, "removed")).toEqual(memberships[0]);
  expect(chooseMembership([], "removed")).toBeUndefined();
});
