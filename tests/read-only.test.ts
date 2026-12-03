import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// This app only reads graph documents: from the collector, or in development
// from a local directory. Nothing uploads to it, and it keeps no store.
const repository = path.resolve(import.meta.dir, "..");
const read = (name: string) =>
  readFileSync(path.join(repository, name), "utf8");

/** Every TypeScript source file under those of these directories that exist. */
function sourceFiles(...directories: string[]): string[] {
  const present = directories.filter((directory) =>
    existsSync(path.join(repository, directory)),
  );
  return present.flatMap((directory) =>
    readdirSync(path.join(repository, directory), {
      recursive: true,
      encoding: "utf8",
    })
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => path.join(directory, name)),
  );
}

test("the app has no upload or publication routes", () => {
  for (const route of ["app/api/uploads", "app/api/publications"])
    expect(existsSync(path.join(repository, route))).toBe(false);
});

test("no code or package script uses Vercel Blob storage", () => {
  const manifest = JSON.parse(read("package.json"));
  expect(Object.keys(manifest.dependencies)).not.toContain("@vercel/blob");
  expect(Object.keys(manifest.scripts)).not.toContain("provision");
  expect(Object.keys(manifest.scripts)).not.toContain("qualify");
  const importers = sourceFiles("app", "components", "lib", "scripts").filter(
    (name) => read(name).includes("@vercel/blob"),
  );
  expect(importers).toEqual([]);
});

test("the example settings name no Blob store and no upload authorization address", () => {
  const example = read(".env.example");
  expect(example).not.toContain("BLOB_STORE_ID");
  expect(example).not.toContain("ORRERY_COLLECTOR_ORIGIN");
});
