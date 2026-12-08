import {TemplateSchema} from "./index.js";
import {Definition} from "./definition.js";
import {DefinitionType} from "./definition-type.js";
import {ScalarDefinition} from "./scalar-definition.js";

const NO_CONTEXT: string[] = [];

/**
 * Merged allowed context, keyed by definition and then by the parent's allowed-context array.
 *
 * A DefinitionInfo is created for every node the template reader visits, and merging used to
 * copy the parent's list (upper-casing every entry) each time. The result depends only on the
 * parent's list and the definition, and is never mutated, so equal inputs can share one array.
 */
const mergedContexts = new WeakMap<Definition, WeakMap<string[], string[]>>();

function mergeAllowedContext(parentContext: string[], definition: Definition): string[] {
  if (definition.readerContext.length === 0) {
    return parentContext;
  }

  let byParent = mergedContexts.get(definition);
  if (byParent === undefined) {
    byParent = new WeakMap();
    mergedContexts.set(definition, byParent);
  }

  let merged = byParent.get(parentContext);
  if (merged === undefined) {
    merged = [];

    // Copy parent allowed context
    const upperSeen: {[upper: string]: boolean} = {};
    for (const context of parentContext) {
      merged.push(context);
      upperSeen[context.toUpperCase()] = true;
    }

    // Append context if unseen
    for (const context of definition.readerContext) {
      const upper = context.toUpperCase();
      if (!upperSeen[upper]) {
        merged.push(context);
        upperSeen[upper] = true;
      }
    }

    byParent.set(parentContext, merged);
  }
  return merged;
}

export class DefinitionInfo {
  private readonly _schema: TemplateSchema;
  public readonly isDefinitionInfo = true;
  public readonly definition: Definition;
  public readonly allowedContext: string[];

  public constructor(schema: TemplateSchema, name: string);
  public constructor(parent: DefinitionInfo, name: string);
  public constructor(parent: DefinitionInfo, definition: Definition);
  public constructor(schemaOrParent: TemplateSchema | DefinitionInfo, nameOrDefinition: string | Definition) {
    const parent: DefinitionInfo | undefined =
      (schemaOrParent as DefinitionInfo | undefined)?.isDefinitionInfo === true
        ? (schemaOrParent as DefinitionInfo)
        : undefined;
    this._schema = parent === undefined ? (schemaOrParent as TemplateSchema) : parent._schema;

    // Lookup the definition if a key was passed in
    this.definition =
      typeof nameOrDefinition === "string" ? this._schema.getDefinition(nameOrDefinition) : nameOrDefinition;

    // Record allowed context
    this.allowedContext = mergeAllowedContext(parent?.allowedContext ?? NO_CONTEXT, this.definition);
  }

  public getScalarDefinitions(): ScalarDefinition[] {
    return this._schema.getScalarDefinitions(this.definition);
  }

  public getDefinitionsOfType(type: DefinitionType): Definition[] {
    return this._schema.getDefinitionsOfType(this.definition, type);
  }
}
