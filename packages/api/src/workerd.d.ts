import { EventEmitter } from 'events';
import type { WorkerdManagerOptions, WorkerdConfig, WorkerdProcess, WorkerdWorkerConfig, ParsedCapnpConfig } from './types';
export declare function createWorkerdConfig(config: WorkerdConfig): string;
export declare function parseCapnpConfig(capnp: string): ParsedCapnpConfig;
export declare class WorkerdManager extends EventEmitter {
    private binaryPath;
    private socketDir;
    private processes;
    constructor(options?: WorkerdManagerOptions);
    getVersion(): Promise<string>;
    listProcesses(): Promise<WorkerdProcess[]>;
    spawn(config: WorkerdConfig): Promise<WorkerdProcess>;
    stop(processId: string): Promise<void>;
    stopAll(): Promise<void>;
    fetch(processId: string, request: Request): Promise<Response>;
    private simulateWorker;
    private counterState;
    reload(processId: string, config: WorkerdConfig): Promise<void>;
}
export type { WorkerdConfig, WorkerdProcess, WorkerdWorkerConfig };
//# sourceMappingURL=workerd.d.ts.map