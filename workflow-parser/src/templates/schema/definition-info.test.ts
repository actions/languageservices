import {getWorkflowSchema} from "../../workflows/workflow-schema.js";
import {splitAllowedContext} from "../allowed-context.js";
import {DefinitionInfo} from "./definition-info.js";

describe("DefinitionInfo allowed context", () => {
  const schema = getWorkflowSchema();
  const root = new DefinitionInfo(schema, "workflow-root");

  it("merges parent context first, then unseen context of the definition, case-insensitively", () => {
    const stepIf = new DefinitionInfo(root, "step-if");
    const expected: string[] = [];
    const seen = new Set<string>();
    for (const context of [...root.allowedContext, ...stepIf.definition.readerContext]) {
      if (!seen.has(context.toUpperCase())) {
        seen.add(context.toUpperCase());
        expected.push(context);
      }
    }
    expect(stepIf.allowedContext).toEqual(expected);
    expect(stepIf.allowedContext.length).toBeGreaterThan(0);
  });

  it("shares one array between nodes with the same parent context and definition", () => {
    const a = new DefinitionInfo(root, "step-if");
    const b = new DefinitionInfo(root, "step-if");
    expect(a.allowedContext).toBe(b.allowedContext);
  });

  it("keeps the parent's array when the definition adds no context", () => {
    const parent = new DefinitionInfo(root, "step-if");
    const child = new DefinitionInfo(parent, "string");
    expect(child.definition.readerContext).toHaveLength(0);
    expect(child.allowedContext).toBe(parent.allowedContext);
  });

  it("splits each allowed-context array once", () => {
    const context = ["github", "hashFiles(1,255)", "env"];
    const first = splitAllowedContext(context);
    expect(splitAllowedContext(context)).toBe(first);
    expect(first).toEqual({
      namedContexts: ["github", "env"],
      functions: [{name: "hashFiles", minArgs: 1, maxArgs: 255}]
    });
  });
});
