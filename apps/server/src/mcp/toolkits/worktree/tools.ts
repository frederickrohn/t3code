import {
  FileTraceAction,
  WorktreeMcpFailure,
  OrchestratorMcpEnvironmentTarget,
  OrchestratorMcpFailure,
  TrimmedNonEmptyString,
  VcsListRefsInput,
  VcsListRefsResult,
  WorktreeMcpHandoffInput,
  WorktreeMcpHandoffResult,
  WorktreeMcpStatusResult,
  ThreadId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as WorktreeMcpService from "../../WorktreeMcpService.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  WorktreeMcpService.WorktreeMcpService,
];

const WorktreeToolFailure = Schema.Union([WorktreeMcpFailure, OrchestratorMcpFailure]);

const WorktreeHandoffTool = Tool.make("t3_worktree_handoff", {
  description:
    "Move THIS thread to a new git worktree and branch. Runs setup by default. Call last in your turn. The next turn resumes the task there automatically. For a separate agent, use `t3_thread_launch` with `workspaceStrategy`. Fails if already in a worktree. Deleting the thread keeps the worktree.",
  parameters: WorktreeMcpHandoffInput,
  success: WorktreeMcpHandoffResult,
  failure: WorktreeToolFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Hand off thread to a git worktree")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const WorktreeStatusTool = Tool.make("t3_worktree_status", {
  description:
    "Report this thread's worktree: attached or not, path, branch, project root, and the `startFromOrigin` default. Check before `t3_worktree_handoff`.",
  // No `parameters`: Tool.make defaults to Tool.EmptyParams, which serializes
  // to a top-level `type: "object"` JSON Schema. An explicit empty
  // Schema.Struct({}) serializes to `anyOf: [object, array]`, which is not a
  // valid MCP tool input schema and makes clients reject the whole server.
  success: WorktreeMcpStatusResult,
  failure: WorktreeToolFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Get thread worktree status")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const WorktreeListTool = Tool.make("t3_worktree_list", {
  description:
    "List branch refs and checkout paths for a thread's workspace. Omit `threadId` for this thread. Detached worktrees with no branch are left out.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    threadId: Schema.optional(ThreadId),
    query: VcsListRefsInput.fields.query,
    cursor: VcsListRefsInput.fields.cursor,
    limit: VcsListRefsInput.fields.limit,
    refKind: VcsListRefsInput.fields.refKind,
    includeMatchingRemoteRefs: VcsListRefsInput.fields.includeMatchingRemoteRefs,
  }),
  success: VcsListRefsResult,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ProjectService.ProjectService,
    WorktreeMcpService.WorktreeMcpService,
  ],
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);
const WorktreeAttachTool = Tool.make("t3_worktree_attach", {
  description:
    "Attach THIS thread to an existing local git worktree (or back to the main project root) belonging to the SAME repository, without creating a duplicate worktree or modifying files. Call last in your turn when the user asks to switch this chat to an existing worktree directory (e.g. one created via git worktree). If the user asks how to move a thread manually in the app UI, guide them to right-click the thread in the sidebar (or click ⋯) -> 'Move to project…' or drag-and-drop it onto a project; and to make chat file links open in the right panel instead of a popup, tell them to set Settings -> Chat -> Open file links in -> Panel.",
  parameters: Schema.Struct({
    path: TrimmedNonEmptyString,
    continuationPrompt: Schema.optional(TrimmedNonEmptyString),
  }),
  success: Schema.Struct({
    attached: Schema.Boolean,
    worktreePath: Schema.String,
    branch: Schema.NullOr(Schema.String),
    projectWorkspaceRoot: Schema.String,
  }),
  failure: WorktreeToolFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Attach thread to an existing same-repo git worktree")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const FileTraceHistoryTool = Tool.make("t3_file_trace_history", {
  description:
    "Read THIS thread's local file-viewer trace history (up to the 100 most recent files opened and Cmd+click go-to-definition / references / back / forward jumps in chronological order). Use this when the user asks you to follow along with what they are tracing or guide them through code they have been inspecting.",
  parameters: Schema.Struct({
    limit: Schema.optional(Schema.Int),
  }),
  success: Schema.Struct({
    threadId: Schema.String,
    events: Schema.Array(
      Schema.Struct({
        id: Schema.Number,
        action: FileTraceAction,
        cwd: Schema.String,
        fromFile: Schema.NullOr(Schema.String),
        fromLine: Schema.NullOr(Schema.Number),
        symbol: Schema.NullOr(Schema.String),
        toFile: Schema.String,
        toLine: Schema.NullOr(Schema.Number),
        preview: Schema.NullOr(Schema.String),
        createdAt: Schema.String,
      }),
    ),
  }),
  failure: WorktreeToolFailure,
  failureMode: "return",
  dependencies: [McpInvocationContext.McpInvocationContext],
})
  .annotate(Tool.Title, "Read thread file trace history")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const WorktreeToolkit = Toolkit.make(
  WorktreeHandoffTool,
  WorktreeAttachTool,
  WorktreeStatusTool,
  WorktreeListTool,
  FileTraceHistoryTool,
);
