import { z } from "zod";

/**
 * A deployment row carries the commit messages that shipped with the release
 * (Admin Console PRD §5.8), stored as JSON text in D1. The Worker parses it with
 * this schema so a malformed or older row degrades to an empty list instead of
 * breaking the changelog page.
 */
export const deploymentCommitSchema = z.object({
  sha: z.string().min(1),
  shortSha: z.string().min(1),
  subject: z.string(),
  /** Conventional-commit type (`feat`, `fix`, …), null when the subject has none. */
  type: z.string().nullable(),
  author: z.string(),
  committedAt: z.string(),
});

export const deploymentCommitsSchema = z.array(deploymentCommitSchema);

export type DeploymentCommit = z.infer<typeof deploymentCommitSchema>;
