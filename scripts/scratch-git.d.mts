export function scratchGitEnv(root: string, environment?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export function scratchGit(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }>;
export function initScratchRepository(root: string): Promise<void>;
export function commitScratchRepository(root: string, message?: string): Promise<void>;
