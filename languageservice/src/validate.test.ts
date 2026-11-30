import {FeatureFlags} from "@actions/expressions";
import {Diagnostic, DiagnosticSeverity} from "vscode-languageserver-types";
import {createDocument} from "./test-utils/document.js";
import {validate} from "./validate.js";
import {defaultValueProviders} from "./value-providers/default.js";
import {clearCache} from "./utils/workflow-cache.js";
import {ValueProviderConfig, ValueProviderKind} from "./value-providers/config.js";

beforeEach(() => {
  clearCache();
});

describe("validation", () => {
  it("valid workflow", async () => {
    const result = await validate(
      createDocument("wf.yaml", "on: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n    - run: echo")
    );

    expect(result.length).toBe(0);
  });

  it("background step keywords are accepted when enabled", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - id: server
        run: npm start
        background: true
      - wait: server
        continue-on-error: true
      - wait-all:
        continue-on-error: false
      - cancel: server`
      ),
      {featureFlags: new FeatureFlags({allowBackgroundSteps: true})}
    );

    expect(result.length).toBe(0);
  });

  it("background step keywords are rejected when disabled", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - id: server
        run: npm start
        background: true
      - wait: server
      - wait-all:
      - cancel: server`
      )
    );

    expect(result.map(x => x.message)).toEqual([
      "Unexpected value 'background'",
      "Unexpected value 'wait'",
      "Unexpected value 'wait-all'",
      "Unexpected value 'cancel'",
      "Expected one of uses or run to be defined",
      "Expected one of uses or run to be defined",
      "Expected one of uses or run to be defined"
    ]);
  });

  it("background step keywords are included in ambiguity errors when enabled", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - runn: echo hi`
      ),
      {featureFlags: new FeatureFlags({allowBackgroundSteps: true})}
    );

    expect(result.map(x => x.message)).toContain(
      "There's not enough info to determine what you meant. Add one of these properties: cancel, parallel, run, shell, uses, wait, wait-all, with, working-directory"
    );
  });

  it("wait-all false is rejected", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - wait-all: false`
      ),
      {featureFlags: new FeatureFlags({allowBackgroundSteps: true})}
    );

    expect(result).toContainEqual(
      expect.objectContaining({
        message: "The value of 'wait-all' must be true or omitted"
      })
    );
  });

  it("missing jobs key", async () => {
    const result = await validate(createDocument("wf.yaml", "on: push"));

    expect(result.length).toBe(1);
    expect(result[0]).toEqual({
      message: "Required property is missing: jobs",
      range: {
        start: {
          line: 0,
          character: 0
        },
        end: {
          line: 0,
          character: 8
        }
      }
    } as Diagnostic);
  });

  it("extraneous key", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
unknown-key: foo
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo`
      )
    );

    expect(result.length).toBe(1);
    expect(result[0]).toEqual({
      message: "Unexpected value 'unknown-key'",
      range: {
        end: {
          character: 11,
          line: 1
        },
        start: {
          character: 0,
          line: 1
        }
      }
    } as Diagnostic);
  });

  it("single value not returned by suggested value provider", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  build:
    runs-on: does-not-exist
    steps:
    - run: echo`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(0);
  });

  it("value in sequence not returned by value provider", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  build:
    runs-on:
    - ubuntu-latest
    - does-not-exist
    steps:
    - run: echo`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(0);
  });

  it("single value not returned by allowed value provider", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
    - run: echo
  build:
    runs-on: ubuntu-latest
    needs: test2
    steps:
    - run: echo`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result[0]).toEqual({
      message: "Value 'test2' is not valid",
      severity: DiagnosticSeverity.Error,
      range: {
        end: {
          character: 16,
          line: 8
        },
        start: {
          character: 11,
          line: 8
        }
      }
    } as Diagnostic);
  });

  it("unknown event type", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on: [push, check_run, pr]
jobs:
  build:
    runs-on:
    - ubuntu-latest
    steps:
    - run: echo hello`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(1);
    expect(result[0]).toEqual({
      message: "Unexpected value 'pr'",
      range: {
        end: {
          character: 24,
          line: 0
        },
        start: {
          character: 22,
          line: 0
        }
      }
    } as Diagnostic);
  });

  it("issues event with field_added activity type", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  issues:
    types: [field_added, field_removed]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo`
      )
    );

    expect(result.length).toBe(0);
  });

  it("issues event with status_changed activity type", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  issues:
    types: [status_changed]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo`
      )
    );

    expect(result.length).toBe(0);
  });

  it("issues event with invalid activity type", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  issues:
    types: [opened, not_a_real_type]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo`
      )
    );

    expect(result.length).toBe(1);
    expect(result[0]?.message).toBe("Unexpected value 'not_a_real_type'");
  });

  it("invalid cron string", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  schedule:
    - cron: '0 0 * *'
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo hello`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(1);
    expect(result[0]).toEqual({
      message: "Invalid cron expression. Expected format: '* * * * *' (minute hour day month weekday)",
      range: {
        end: {
          character: 21,
          line: 2
        },
        start: {
          character: 12,
          line: 2
        }
      }
    } as Diagnostic);
  });

  it("cron with interval less than 5 minutes shows warning", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  schedule:
    - cron: '*/1 * * * *'
jobs:
  build:
    runs-on: ubuntu-latest`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(1);
    expect(result[0]).toEqual({
      message:
        'Actions schedules run at most every 5 minutes. "*/1 * * * *" (runs every minute) will not run as frequently as specified.',
      severity: DiagnosticSeverity.Warning,
      code: "on-schedule",
      codeDescription: {
        href: "https://docs.github.com/actions/using-workflows/workflow-syntax-for-github-actions#onschedule"
      },
      range: {
        end: {
          character: 25,
          line: 2
        },
        start: {
          character: 12,
          line: 2
        }
      }
    } as Diagnostic);
  });

  it("cron with interval of 5 minutes or more shows no diagnostic", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  schedule:
    - cron: '*/5 * * * *'
jobs:
  build:
    runs-on: ubuntu-latest`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(0);
  });

  it("cron with comma-separated minutes less than 5 apart shows warning", async () => {
    const result = await validate(
      createDocument(
        "wf.yaml",
        `on:
  schedule:
    - cron: '0,2 * * * *'
jobs:
  build:
    runs-on: ubuntu-latest`
      ),
      {valueProviderConfig: defaultValueProviders}
    );

    expect(result.length).toBe(1);
    expect(result[0]?.severity).toBe(DiagnosticSeverity.Warning);
    expect(result[0]?.message).toContain("Actions schedules run at most every 5 minutes.");
  });

  it("invalid YAML", async () => {
    // This YAML has some mismatched single-quotes, which causes the string to be terminated early
    // within the fromJSON() expression.
    // Using double-quotes would make it valid:
    // "Run a \${{ inputs.test }} one-line script \${{ fromJSON('test') == inputs.name }}"
    const workflow = `
    on: push
    jobs:
      build:
        runs-on: ubuntu-latest
        environment: TEST
        steps:
        - name: 'Run a \${{ inputs.test }} one-line script \${{ fromJSON('test') == inputs.name }}'
          run: echo
    `;
    const result = await validate(createDocument("wf.yaml", workflow), {valueProviderConfig: defaultValueProviders});

    expect(result).toEqual([
      {
        message:
          "Unexpected scalar at node end at line 8, column 73:\n\n…un a ${{ inputs.test }} one-line script ${{ fromJSON('test') == inputs.name }}'\n                                                       ^^^^^^^^^^^^^^^^^^^^^^^^^\n",
        range: {
          start: {
            line: 7,
            character: 72
          },
          end: {
            line: 7,
            character: 97
          }
        }
      }
    ]);

    const cachedResult = await validate(createDocument("wf.yaml", workflow), {
      valueProviderConfig: defaultValueProviders
    });
    expect(cachedResult).toEqual(result);
  });

  describe("value provider case sensitivity", () => {
    it("value with a different case and case sensitive provider", async () => {
      const workflow = `
  on: push
  jobs:
    build:
      runs-on: ubuntu-latest
      environment: TEST
      steps:
      - run: echo
  `;
      const valueProviderConfig: ValueProviderConfig = {
        "job-environment": {
          kind: ValueProviderKind.AllowedValues,
          get: () => Promise.resolve([{label: "test"}]),
          caseInsensitive: false
        }
      };

      const result = await validate(createDocument("wf.yaml", workflow), {valueProviderConfig});
      expect(result).toEqual([
        {
          message: "Value 'TEST' is not valid",
          severity: DiagnosticSeverity.Error,
          range: {
            start: {
              line: 5,
              character: 19
            },
            end: {
              line: 5,
              character: 23
            }
          }
        }
      ]);
    });

    it("value with a different case and case insensitive provider", async () => {
      const workflow = `
  on: push
  jobs:
    build:
      runs-on: ubuntu-latest
      environment: TEST
      steps:
      - run: echo
  `;
      const valueProviderConfig: ValueProviderConfig = {
        "job-environment": {
          kind: ValueProviderKind.AllowedValues,
          get: () => Promise.resolve([{label: "test"}]),
          caseInsensitive: true
        }
      };

      const result = await validate(createDocument("wf.yaml", workflow), {valueProviderConfig});
      expect(result).toEqual([]);
    });
  });

  describe("environment deployment", () => {
    it("allows deployment boolean under environment mapping", async () => {
      const workflow = `
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    environment:
      name: prod
      deployment: false
    steps:
    - run: echo
`;
      const result = await validate(createDocument("wf.yaml", workflow));
      expect(result).toEqual([]);
    });
  });

  describe("workflow_dispatch", () => {
    it("allows empty string in choice options", async () => {
      const result = await validate(
        createDocument(
          "wf.yaml",
          `on:
  workflow_dispatch:
    inputs:
      plugin-name:
        description: Specific plugin to build
        type: choice
        options:
          - ''
          - foo
          - bar
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo`
        )
      );

      expect(result).toEqual([]);
    });
  });
});
