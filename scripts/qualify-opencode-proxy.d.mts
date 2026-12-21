export interface ControlledConnection {
  url: string;
  hold(sessionID: string): { arrived: Promise<void>; complete(proceed: boolean): void };
  stop(): Promise<void>;
}
export function controlledConnection(url: string): Promise<ControlledConnection>;
