import type {
  EnvironmentArtifactRef,
  EnvironmentManifest,
  GuestRam,
  WorkspaceTask,
} from "../schema";

export interface EnvironmentArtifact {
  reference: EnvironmentArtifactRef;
  manifest: EnvironmentManifest;
  starter: Record<string, string>;
  settings?: {
    guestRam?: GuestRam;
  };
}
export interface ExecOptions {
  /** A zero timeout keeps spawned services alive until stop/disposal; exec remains bounded. */
  timeoutMs?: number;
  signal?: AbortSignal;
}
export interface ExecResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}
export interface ProcessHandle {
  id: string;
  completion: Promise<ExecResult>;
  stop(): Promise<void>;
  subscribe(listener: (output: string) => void): () => void;
}
export interface WorkspaceFileSystem {
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
  list(): Promise<string[]>;
  remove(path: string): Promise<void>;
}
export interface TerminalSession {
  write(input: string): void;
  subscribe(listener: (output: string) => void): () => void;
  connect(port: MessagePort): void;
}
export interface PreviewHandle {
  url: string;
  close(): Promise<void>;
}
export interface WorkspaceSession {
  fs: WorkspaceFileSystem;
  exec(command: string, options?: ExecOptions): Promise<ExecResult>;
  spawn(command: string, options?: ExecOptions): Promise<ProcessHandle>;
  terminal(): TerminalSession;
  expose(port: number): Promise<PreviewHandle>;
  reset(): Promise<void>;
  dispose(): Promise<void>;
}
export interface BrowserEnvironment {
  start(environment: EnvironmentArtifact): Promise<WorkspaceSession>;
}
export class TaskRunner {
  private readonly session: WorkspaceSession;
  constructor(session: WorkspaceSession) {
    this.session = session;
  }
  run(task: WorkspaceTask, signal?: AbortSignal) {
    return this.session.exec(task.command, {
      timeoutMs: Math.max(task.timeoutMs || 0, 60000),
      signal,
    });
  }
  start(task: WorkspaceTask, signal?: AbortSignal) {
    return this.session.spawn(task.command, {
      timeoutMs: task.role === "start" ? 0 : task.timeoutMs,
      signal,
    });
  }
}
