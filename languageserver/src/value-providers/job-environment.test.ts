import {Octokit} from "@octokit/rest";
import fetchMock from "fetch-mock";

import {TTLCache} from "../utils/cache.js";
import {getEnvironments} from "./job-environment.js";

const environmentsUrl = "https://api.github.com/repos/my-org/my-repo/environments";

// Mimics the API: 30 environments per page by default, with a Link header while more pages remain
function mockEnvironments(names: string[]) {
  return fetchMock.sandbox().get(`begin:${environmentsUrl}`, (url: string) => {
    const params = new URL(url).searchParams;
    const perPage = Number(params.get("per_page") ?? 30);
    const page = Number(params.get("page") ?? 1);
    const hasNextPage = page * perPage < names.length;

    return {
      headers: hasNextPage
        ? {Link: `<${environmentsUrl}?per_page=${perPage}&page=${page + 1}>; rel="next"`}
        : undefined,
      body: {
        total_count: names.length,
        environments: names.slice((page - 1) * perPage, page * perPage).map(name => ({name}))
      }
    };
  });
}

function environmentNames(count: number): string[] {
  return Array.from({length: count}, (_, i) => `env-${i + 1}`);
}

// 35 exceeds the API's default page size, 101 exceeds its maximum page size
it.each([0, 35, 101])("returns every environment when the repository has %i", async count => {
  const names = environmentNames(count);
  const client = new Octokit({request: {fetch: mockEnvironments(names)}});

  const environments = await getEnvironments(client, new TTLCache(), "my-org", "my-repo");

  expect(environments).toEqual(names.map(label => ({label})));
});
