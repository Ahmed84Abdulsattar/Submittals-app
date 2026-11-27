export interface DirectoryUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

/** Read-only lookups of users for other modules (names on audit lines, recipients of notifications). Active users only for recipients. */
export abstract class UserDirectory {
  abstract getUsers(ids: readonly string[]): Promise<DirectoryUser[]>;
  abstract getUserNames(ids: readonly string[]): Promise<Map<string, string>>;
  abstract listUsersByRole(role: 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER'): Promise<DirectoryUser[]>;
  abstract listProjectMembers(projectId: string): Promise<DirectoryUser[]>;
}
