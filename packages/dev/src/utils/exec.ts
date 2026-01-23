/**
 * Utility functions for executing shell commands.
 *
 * @module utils/exec
 */

import { exec } from 'child_process';

/**
 * Result of a shell command execution.
 */
export interface ExecResult {
  /** Standard output from the command */
  stdout: string;
  /** Standard error from the command */
  stderr: string;
}

/**
 * Options for command execution.
 */
export interface ExecOptions {
  /** Working directory for the command */
  cwd?: string;
  /** Environment variables */
  env?: NodeJS.ProcessEnv;
  /** Timeout in milliseconds */
  timeout?: number;
}

/**
 * Execute a shell command and return a promise with the result.
 *
 * @param command - The command to execute
 * @param options - Execution options
 * @returns Promise resolving to stdout and stderr
 * @throws Error if the command fails
 *
 * @example
 * ```ts
 * const { stdout } = await execPromise('ls -la');
 * console.log(stdout);
 * ```
 */
export function execPromise(command: string, options: ExecOptions = {}): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    exec(command, options, (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else {
        resolve({
          stdout: stdout.toString(),
          stderr: stderr.toString(),
        });
      }
    });
  });
}

/**
 * Execute a command and ignore errors (useful for optional operations).
 *
 * @param command - The command to execute
 * @param options - Execution options
 * @returns Promise resolving to result or null if failed
 */
export async function execSafe(command: string, options: ExecOptions = {}): Promise<ExecResult | null> {
  try {
    return await execPromise(command, options);
  } catch {
    return null;
  }
}
