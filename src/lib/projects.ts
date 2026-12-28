import { prisma } from "./db";

/**
 * Decide whether a project may be deleted.
 *
 * A project with linked placements or orders must NOT be deleted: the FK on
 * Placement.projectId / Order.projectId is optional, so a raw delete would
 * silently null those references and lose the assignment. Callers should force
 * explicit reassignment first.
 *
 * @returns `null` when the project can be deleted, or a human-readable reason
 *   string when it is blocked. Returns a reason for a missing project too so
 *   callers can treat "not found" distinctly if they wish (see `exists`).
 */
export async function projectDeletionBlockReason(
  projectId: string
): Promise<{ exists: boolean; reason: string | null }> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { _count: { select: { placements: true, orders: true } } },
  });

  if (!project) {
    return { exists: false, reason: "Not found" };
  }

  const { placements, orders } = project._count;
  if (placements > 0 || orders > 0) {
    return {
      exists: true,
      reason:
        "Cannot delete a project with linked placements or orders. " +
        `It has ${placements} placement(s) and ${orders} order(s).`,
    };
  }

  return { exists: true, reason: null };
}
