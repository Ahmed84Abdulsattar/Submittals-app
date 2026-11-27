/**
 * Who is a member of which project. Owned by identity (it is an access assignment) and exported through the module's
 * index.ts for the `projects` module. Abstract class = DI token; the Prisma adapter lives in infrastructure/.
 * Ids that are not well-formed count as unknown, never as a database error.
 */
export abstract class ProjectMemberships {
  /** The ids that are not an existing user. */
  abstract unknownUserIds(userIds: readonly string[]): Promise<string[]>;
  /** The ids that are not an existing project. */
  abstract unknownProjectIds(projectIds: readonly string[]): Promise<string[]>;
  abstract allProjectIds(): Promise<string[]>;
  /** Projects of any status the user is a member of. */
  abstract projectIdsOfMember(userId: string): Promise<string[]>;
  /** ACTIVE projects the user is a member of. */
  abstract activeProjectIdsOfMember(userId: string): Promise<string[]>;
  abstract memberIdsOfProject(projectId: string): Promise<string[]>;
  abstract isMember(userId: string, projectId: string): Promise<boolean>;
  /** Makes `projectIds` exactly the projects of the user (removals take effect too). */
  abstract replaceUserProjects(
    userId: string,
    projectIds: readonly string[],
    actorId: string | null,
  ): Promise<void>;
  /** Makes `userIds` exactly the members of the project. */
  abstract replaceProjectMembers(
    projectId: string,
    userIds: readonly string[],
    actorId: string | null,
  ): Promise<void>;
}
