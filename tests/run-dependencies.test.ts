import { expect, test } from "bun:test";
// Load jose as an ES module first: `@vercel/oidc`, which the collector reader's
// identity module imports, loads it with require(), and Bun refuses to
// require() jose before it has been imported.
import "jose";
import {
  GRAPH_SOURCE_ENV,
  PROVIDER_ENV,
  READER_ACCOUNT_ENV,
  READ_URL_ENV,
} from "../lib/collector";
import { LOCAL_PUBLICATIONS_ENV } from "../lib/local";
import { runDependencies } from "../lib/run-dependencies";

const collectorSettings = {
  [GRAPH_SOURCE_ENV]: "collector",
  [READ_URL_ENV]: "https://orrery-read.example.run.app",
  [READER_ACCOUNT_ENV]: "runs-reader@collector-project.iam.gserviceaccount.com",
  [PROVIDER_ENV]:
    "projects/123456/locations/global/workloadIdentityPools/runs-pool/providers/vercel",
};

test("with no settings, the run routes have no source to read from", () => {
  expect(runDependencies({})).toEqual({ local: null, collector: null });
});

test("collector settings give the run routes the collector alone", () => {
  const dependencies = runDependencies(collectorSettings);
  expect(dependencies.local).toBeNull();
  expect(dependencies.collector).not.toBeNull();
  expect(Object.keys(dependencies).sort()).toEqual(["collector", "local"]);
});

test("a local directory on a development server is read instead of the collector", () => {
  const dependencies = runDependencies({
    ...collectorSettings,
    [LOCAL_PUBLICATIONS_ENV]: "/bundles",
    NODE_ENV: "development",
  });
  expect(dependencies.local).not.toBeNull();
  expect(dependencies.collector).toBeNull();
});

test("the old publications source is refused, so every read answers 503", () => {
  let refusal: unknown;
  try {
    runDependencies({
      ...collectorSettings,
      [GRAPH_SOURCE_ENV]: "publications",
    });
  } catch (error) {
    refusal = error;
  }
  expect(refusal).toMatchObject({
    status: 503,
    code: "invalid_collector_configuration",
  });
});
