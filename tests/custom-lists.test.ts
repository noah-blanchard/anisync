import { describe, expect, it } from "vitest";
import {
  cleanListName,
  listNameError,
  parseEntryCustomLists,
  renameFixes,
  sameLists,
  toggleList,
  validateListNames,
} from "@/lib/custom-lists";

describe("parseEntryCustomLists", () => {
  it("reads AniList's object form, keeping enabled lists only", () => {
    expect(parseEntryCustomLists({ Favoris: true, "À revoir": false, Été: true })).toEqual(["Favoris", "Été"]);
  });

  it("reads the asArray form", () => {
    expect(
      parseEntryCustomLists([
        { name: "Favoris", enabled: true },
        { name: "Autre", enabled: false },
      ]),
    ).toEqual(["Favoris"]);
  });

  it("handles null, empty arrays and garbage", () => {
    expect(parseEntryCustomLists(null)).toEqual([]);
    expect(parseEntryCustomLists([])).toEqual([]);
    expect(parseEntryCustomLists("Favoris")).toEqual([]);
    expect(parseEntryCustomLists({ Favoris: 1 })).toEqual([]);
  });

  it("keeps only the user's current lists, in the user's order", () => {
    expect(parseEntryCustomLists({ B: true, Old: true, A: true }, ["A", "B", "C"])).toEqual(["A", "B"]);
  });
});

describe("list names", () => {
  it("cleans whitespace", () => {
    expect(cleanListName("  Mes   favoris ")).toBe("Mes favoris");
  });

  it("refuses empty, too long and duplicate names (case and accents ignored)", () => {
    expect(listNameError("   ", [])).toMatch(/nom/);
    expect(listNameError("x".repeat(51), [])).toMatch(/50/);
    expect(listNameError("ete", ["Été"])).toMatch(/déjà/);
    expect(listNameError("Hiver", ["Été"])).toBeNull();
  });

  it("allows keeping the same name when renaming", () => {
    expect(listNameError("été", ["Été", "Hiver"], "Été")).toBeNull();
    expect(listNameError("hiver", ["Été", "Hiver"], "Été")).toMatch(/déjà/);
  });

  it("validates a full set", () => {
    expect(validateListNames([" A ", "B"])).toEqual({ ok: true, names: ["A", "B"] });
    expect(validateListNames(["A", "a"]).ok).toBe(false);
  });
});

describe("toggleList", () => {
  const order = ["A", "B", "C"];
  it("adds in the user's order and removes", () => {
    expect(toggleList(["C"], "A", true, order)).toEqual(["A", "C"]);
    expect(toggleList(["A", "C"], "A", false, order)).toEqual(["C"]);
    expect(toggleList(["A"], "A", true, order)).toEqual(["A"]);
  });

  it("keeps unknown names at the end", () => {
    expect(toggleList(["B"], "New", true, order)).toEqual(["B", "New"]);
  });

  it("compares sets", () => {
    expect(sameLists(["A", "B"], ["B", "A"])).toBe(true);
    expect(sameLists(["A"], ["A", "B"])).toBe(false);
  });
});

describe("renameFixes", () => {
  const before = [
    { id: 1, lists: ["Old", "B"] },
    { id: 2, lists: ["B"] },
    { id: 3, lists: ["Old"] },
  ];
  const renames = [{ from: "Old", to: "New" }];
  const order = ["New", "B"];

  it("moves entries AniList dropped from a renamed list", () => {
    const after = new Map<number, string[]>([
      [1, ["B"]],
      [2, ["B"]],
      [3, []],
    ]);
    expect(renameFixes(before, after, renames, order)).toEqual([
      { id: 1, lists: ["New", "B"] },
      { id: 3, lists: ["New"] },
    ]);
  });

  it("does nothing when AniList carried them over", () => {
    const after = new Map<number, string[]>([
      [1, ["New", "B"]],
      [2, ["B"]],
      [3, ["New"]],
    ]);
    expect(renameFixes(before, after, renames, order)).toEqual([]);
  });

  it("skips entries gone from the list", () => {
    expect(renameFixes(before, new Map(), renames, order)).toEqual([]);
  });
});
