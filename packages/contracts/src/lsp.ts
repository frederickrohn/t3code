import * as Schema from "effect/Schema";
import { NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

const LSP_PATH_MAX_LENGTH = 4096;

export const LspDefinitionInput = Schema.Struct({
  cwd: TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH)),
  relativePath: TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH)),
  line: NonNegativeInt,
  column: NonNegativeInt,
});
export type LspDefinitionInput = typeof LspDefinitionInput.Type;

export const LspDefinitionLocation = Schema.Struct({
  filePath: TrimmedNonEmptyString,
  line: NonNegativeInt,
  column: NonNegativeInt,
  preview: Schema.optional(Schema.String),
});
export type LspDefinitionLocation = typeof LspDefinitionLocation.Type;

export const LspDefinitionResult = Schema.Struct({
  kind: Schema.optional(Schema.Literals(["definition", "references"])),
  locations: Schema.Array(LspDefinitionLocation),
});
export type LspDefinitionResult = typeof LspDefinitionResult.Type;

export const GitFileGutterDiffInput = Schema.Struct({
  cwd: TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH)),
  relativePath: TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH)),
});
export type GitFileGutterDiffInput = typeof GitFileGutterDiffInput.Type;

export const GitGutterLineMark = Schema.Struct({
  line: NonNegativeInt,
  kind: Schema.Literals(["added", "modified", "deleted", "deleted-above"]),
  scope: Schema.optional(Schema.Literals(["uncommitted", "branch"])),
});
export type GitGutterLineMark = typeof GitGutterLineMark.Type;

export const GitFileGutterDiffResult = Schema.Struct({
  baseRef: Schema.optional(Schema.String),
  marks: Schema.Array(GitGutterLineMark),
});
export type GitFileGutterDiffResult = typeof GitFileGutterDiffResult.Type;
