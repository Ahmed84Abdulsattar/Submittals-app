/** A configuration problem: the variable to fix and why. Never contains a secret value. */
export interface ConfigIssue {
  readonly variable: string;
  readonly message: string;
}
