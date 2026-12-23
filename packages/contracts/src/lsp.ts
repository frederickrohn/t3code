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

export const FileTraceAction = Schema.Literals([
  "open-file",
  "go-to-definition",
  "go-to-references",
  "back",
  "forward",
]);
export type FileTraceAction = typeof FileTraceAction.Type;

export const FileTraceRecordInput = Schema.Struct({
  threadId: TrimmedNonEmptyString,
  cwd: TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH)),
  action: FileTraceAction,
  fromFile: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH))),
  fromLine: Schema.optional(NonNegativeInt),
  symbol: Schema.optional(Schema.String.check(Schema.isMaxLength(200))),
  toFile: TrimmedNonEmptyString.check(Schema.isMaxLength(LSP_PATH_MAX_LENGTH)),
  toLine: Schema.optional(NonNegativeInt),
  preview: Schema.optional(Schema.String.check(Schema.isMaxLength(240))),
});
export type FileTraceRecordInput = typeof FileTraceRecordInput.Type;

export const FileTraceRecordResult = Schema.Struct({
  recorded: Schema.Boolean,
});
export type FileTraceRecordResult = typeof FileTraceRecordResult.Type;
