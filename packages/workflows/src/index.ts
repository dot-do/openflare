/**
 * @openflare/workflows - Portable Workflows implementation
 *
 * Provides a Cloudflare Workflows-compatible orchestration system that can run on any platform.
 * Build durable, long-running workflows with automatic retry and timeout handling.
 *
 * @example Basic workflow with steps
 * ```typescript
 * import { createWorkflow } from '@openflare/workflows';
 *
 * // Define a workflow with typed params and output
 * const orderWorkflow = createWorkflow<{ orderId: string }, boolean>();
 *
 * // Set the workflow executor
 * orderWorkflow.setExecutor(async (params, step) => {
 *   // Step 1: Process payment
 *   const payment = await step.do('process-payment', async () => {
 *     return await processPayment(params.orderId);
 *   });
 *
 *   // Step 2: Update inventory
 *   await step.do('update-inventory', async () => {
 *     return await updateInventory(params.orderId);
 *   });
 *
 *   // Step 3: Send confirmation email
 *   await step.do('send-email', async () => {
 *     return await sendEmail(params.orderId);
 *   });
 *
 *   return true;
 * });
 *
 * // Create and run workflow instance
 * const instance = await orderWorkflow.create({
 *   params: { orderId: 'order-123' }
 * });
 *
 * // Check status and get result
 * const status = await instance.status();
 * if (status === 'complete') {
 *   const result = await instance.output();
 *   console.log('Order processed:', result);
 * }
 * ```
 *
 * @example Workflow with retries and timeouts
 * ```typescript
 * import { createWorkflow } from '@openflare/workflows';
 *
 * const dataWorkflow = createWorkflow<{ url: string }, any>();
 *
 * dataWorkflow.setExecutor(async (params, step) => {
 *   // Retry up to 3 times with exponential backoff
 *   const data = await step.do('fetch-data', {
 *     retries: {
 *       limit: 3,
 *       delay: '1s',
 *       backoff: 'exponential'
 *     },
 *     timeout: '30s'
 *   }, async () => {
 *     const response = await fetch(params.url);
 *     return await response.json();
 *   });
 *
 *   // Process with different retry strategy
 *   await step.do('process-data', {
 *     retries: {
 *       limit: 5,
 *       delay: '2s',
 *       backoff: 'linear'
 *     }
 *   }, async () => {
 *     return await processData(data);
 *   });
 *
 *   return data;
 * });
 * ```
 *
 * @example Workflow with delays and scheduling
 * ```typescript
 * import { createWorkflow } from '@openflare/workflows';
 *
 * const reminderWorkflow = createWorkflow<{ userId: string }, void>();
 *
 * reminderWorkflow.setExecutor(async (params, step) => {
 *   // Send immediate notification
 *   await step.do('send-initial', async () => {
 *     return await sendNotification(params.userId, 'Welcome!');
 *   });
 *
 *   // Wait 24 hours
 *   await step.sleep('wait-24h', '24h');
 *
 *   // Send follow-up
 *   await step.do('send-followup', async () => {
 *     return await sendNotification(params.userId, 'How are you doing?');
 *   });
 *
 *   // Schedule next notification at specific time
 *   const tomorrow9AM = new Date();
 *   tomorrow9AM.setDate(tomorrow9AM.getDate() + 1);
 *   tomorrow9AM.setHours(9, 0, 0, 0);
 *
 *   await step.sleepUntil('wait-until-9am', tomorrow9AM);
 *
 *   await step.do('send-morning', async () => {
 *     return await sendNotification(params.userId, 'Good morning!');
 *   });
 * });
 * ```
 *
 * @example Managing workflow instances
 * ```typescript
 * import { createWorkflow } from '@openflare/workflows';
 *
 * const workflow = createWorkflow<{ jobId: string }, any>();
 *
 * workflow.setExecutor(async (params, step) => {
 *   // Long-running job
 *   for (let i = 0; i < 10; i++) {
 *     await step.do(`process-chunk-${i}`, async () => {
 *       return await processChunk(params.jobId, i);
 *     });
 *   }
 *   return 'completed';
 * });
 *
 * // Create instance with specific ID
 * const instance = await workflow.create({
 *   id: 'job-abc-123',
 *   params: { jobId: 'abc-123' }
 * });
 *
 * // Later, retrieve by ID
 * const retrieved = await workflow.get('job-abc-123');
 * const status = await retrieved.status();
 *
 * // Pause workflow
 * if (status === 'running') {
 *   await retrieved.pause();
 * }
 *
 * // Resume workflow
 * await retrieved.resume();
 *
 * // Or terminate if needed
 * await retrieved.terminate();
 *
 * // Restart from beginning
 * await retrieved.restart();
 * ```
 *
 * @example Monitoring workflows
 * ```typescript
 * import { createWorkflow } from '@openflare/workflows';
 *
 * const workflow = createWorkflow();
 *
 * // Get all instances
 * const allInstances = workflow.getAllInstances();
 * console.log(`Total workflows: ${allInstances.length}`);
 *
 * // Get instances by status
 * const runningIds = workflow.getInstancesByStatus('running');
 * const erroredIds = workflow.getInstancesByStatus('errored');
 *
 * console.log(`Running: ${runningIds.length}`);
 * console.log(`Errored: ${erroredIds.length}`);
 *
 * // Get statistics
 * const stats = workflow.getStats();
 * console.log(stats);
 * // {
 * //   total: 150,
 * //   byStatus: {
 * //     queued: 10,
 * //     running: 25,
 * //     paused: 5,
 * //     complete: 100,
 * //     errored: 8,
 * //     terminated: 2,
 * //     unknown: 0
 * //   }
 * // }
 * ```
 *
 * @packageDocumentation
 */

import { randomUUID } from 'crypto'

/**
 * Workflow instance status
 */
export type WorkflowInstanceStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'complete'
  | 'errored'
  | 'terminated'
  | 'unknown'

/**
 * Step configuration for retries and timeouts
 */
export interface StepConfig {
  retries?: {
    limit: number
    delay?: string | number
    backoff?: 'constant' | 'linear' | 'exponential'
  }
  timeout?: string | number
}

/**
 * Workflow step interface
 */
export interface WorkflowStep {
  do<T>(name: string, callback: () => Promise<T>): Promise<T>
  do<T>(name: string, config: StepConfig, callback: () => Promise<T>): Promise<T>
  sleep(name: string, duration: string | number): Promise<void>
  sleepUntil(name: string, timestamp: Date | number): Promise<void>
}

/**
 * Workflow event interface
 */
export interface WorkflowEvent<Params = unknown> {
  payload: Params
  timestamp: Date
  instanceId: string
}

/**
 * Workflow instance create options
 */
export interface WorkflowInstanceCreateOptions<Params = unknown> {
  id?: string
  params?: Params
}

/**
 * Internal instance state
 */
interface InternalInstanceState<Params = unknown, Output = unknown> {
  id: string
  params?: Params
  status: WorkflowInstanceStatus
  createdAt: Date
  output?: Output
  error?: string
  stepResults: Map<string, unknown>
  timeoutHandles: Map<string, ReturnType<typeof setTimeout>>
}

// ============================================================================
// Duration Parser
// ============================================================================

/**
 * Parse a delay/duration string like "10s", "5m", "1h" to milliseconds
 */
function parseDelay(delay: string | number): number {
  if (typeof delay === 'number') {
    return delay
  }

  const match = delay.match(/^(\d+)(ms|s|m|h)$/)
  if (!match) {
    return 0
  }

  const value = parseInt(match[1], 10)
  const unit = match[2]

  switch (unit) {
    case 'ms':
      return value
    case 's':
      return value * 1000
    case 'm':
      return value * 60 * 1000
    case 'h':
      return value * 60 * 60 * 1000
    default:
      return 0
  }
}

// ============================================================================
// Timeout Handler
// ============================================================================

/**
 * TimeoutHandler manages step timeouts
 * Features:
 * - Configurable timeouts per step
 * - Automatic cleanup on completion
 * - Timeout error propagation
 */
class TimeoutHandler {
  private handles: Map<string, ReturnType<typeof setTimeout>> = new Map()

  /**
   * Create a timeout promise that rejects after the specified duration
   */
  createTimeout(stepName: string, timeoutMs: number): Promise<never> {
    return new Promise((_, reject) => {
      const handle = setTimeout(() => {
        this.handles.delete(stepName)
        reject(new Error(`Step "${stepName}" timed out after ${timeoutMs}ms`))
      }, timeoutMs)

      this.handles.set(stepName, handle)
    })
  }

  /**
   * Clear a specific timeout
   */
  clear(stepName: string): void {
    const handle = this.handles.get(stepName)
    if (handle) {
      clearTimeout(handle)
      this.handles.delete(stepName)
    }
  }

  /**
   * Clear all timeouts
   */
  clearAll(): void {
    for (const handle of this.handles.values()) {
      clearTimeout(handle)
    }
    this.handles.clear()
  }

  /**
   * Get count of active timeouts
   */
  activeCount(): number {
    return this.handles.size
  }
}

// ============================================================================
// Retry Handler
// ============================================================================

/**
 * RetryHandler manages step retries with configurable backoff
 * Features:
 * - Configurable retry limits
 * - Multiple backoff strategies (constant, linear, exponential)
 * - Delay between retries
 */
class RetryHandler {
  /**
   * Calculate delay for a retry attempt based on backoff strategy
   */
  static calculateDelay(
    attempt: number,
    baseDelay: number,
    backoff: 'constant' | 'linear' | 'exponential' = 'constant'
  ): number {
    switch (backoff) {
      case 'constant':
        return baseDelay
      case 'linear':
        return baseDelay * attempt
      case 'exponential':
        return baseDelay * Math.pow(2, attempt - 1)
      default:
        return baseDelay
    }
  }

  /**
   * Execute a function with retry logic
   */
  static async executeWithRetry<T>(
    fn: () => Promise<T>,
    config?: StepConfig['retries']
  ): Promise<T> {
    const maxAttempts = (config?.limit ?? 0) + 1 // +1 for initial attempt
    const baseDelay = config?.delay ? parseDelay(config.delay) : 0
    const backoff = config?.backoff ?? 'constant'

    let lastError: Error | undefined
    let attempt = 0

    while (attempt < maxAttempts) {
      attempt++

      try {
        return await fn()
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))

        if (attempt >= maxAttempts) {
          throw lastError
        }

        // Apply delay before retry
        if (baseDelay > 0) {
          const delay = this.calculateDelay(attempt, baseDelay, backoff)
          await new Promise(resolve => setTimeout(resolve, delay))
        }
      }
    }

    // Should never reach here, but TypeScript needs this
    throw lastError || new Error('Retry failed')
  }
}

// ============================================================================
// Step Executor
// ============================================================================

/**
 * StepExecutor handles the execution of workflow steps
 * Features:
 * - Result caching for step durability
 * - Timeout support
 * - Retry support with backoff
 */
class StepExecutor {
  private stepResults: Map<string, unknown>
  private timeoutHandler: TimeoutHandler

  constructor(stepResults: Map<string, unknown>) {
    this.stepResults = stepResults
    this.timeoutHandler = new TimeoutHandler()
  }

  /**
   * Execute a step with full support for retries and timeouts
   */
  async executeStep<T>(
    name: string,
    config: StepConfig | undefined,
    fn: () => Promise<T>
  ): Promise<T> {
    // Check if we have a cached result (for durability)
    if (this.stepResults.has(name)) {
      return this.stepResults.get(name) as T
    }

    // Build the execution promise with retry support
    const executionPromise = RetryHandler.executeWithRetry(fn, config?.retries)

    // If timeout is configured, race against it
    let result: T

    if (config?.timeout) {
      const timeoutMs = parseDelay(config.timeout)
      const timeoutPromise = this.timeoutHandler.createTimeout(name, timeoutMs)

      try {
        result = await Promise.race([executionPromise, timeoutPromise])
      } finally {
        // Always clear the timeout on completion
        this.timeoutHandler.clear(name)
      }
    } else {
      result = await executionPromise
    }

    // Cache the result for durability
    this.stepResults.set(name, result)

    return result
  }

  /**
   * Execute a sleep step
   * In-memory implementation makes this instant for testing
   */
  async executeSleep(name: string, duration: string | number): Promise<void> {
    this.stepResults.set(`sleep:${name}`, duration)
  }

  /**
   * Execute a sleepUntil step
   * In-memory implementation makes this instant for testing
   */
  async executeSleepUntil(name: string, timestamp: Date | number): Promise<void> {
    this.stepResults.set(`sleepUntil:${name}`, timestamp)
  }

  /**
   * Clear all timeouts (for cleanup)
   */
  clearTimeouts(): void {
    this.timeoutHandler.clearAll()
  }

  /**
   * Get timeout handler for monitoring
   */
  getTimeoutHandler(): TimeoutHandler {
    return this.timeoutHandler
  }
}

// ============================================================================
// Workflow Instance
// ============================================================================

/**
 * Workflow instance implementation
 * Features:
 * - Full lifecycle management (pause, resume, terminate, restart)
 * - Step result tracking
 * - Timeout management
 */
export class WorkflowInstance<Output = unknown> {
  readonly id: string
  private state: InternalInstanceState<unknown, Output>
  private workflow: Workflow<unknown, Output>
  private stepExecutor: StepExecutor

  constructor(state: InternalInstanceState<unknown, Output>, workflow: Workflow<unknown, Output>) {
    this.id = state.id
    this.state = state
    this.workflow = workflow
    this.stepExecutor = new StepExecutor(state.stepResults)
  }

  /**
   * Get the current status of the workflow instance
   */
  async status(): Promise<WorkflowInstanceStatus> {
    return this.state.status
  }

  /**
   * Pause a running workflow
   */
  async pause(): Promise<void> {
    if (this.state.status === 'complete' || this.state.status === 'terminated') {
      throw new Error(`Cannot pause workflow in ${this.state.status} state`)
    }
    this.state.status = 'paused'
    // Clear any active timeouts when pausing
    this.stepExecutor.clearTimeouts()
  }

  /**
   * Resume a paused workflow
   */
  async resume(): Promise<void> {
    if (this.state.status !== 'paused') {
      throw new Error(`Cannot resume workflow in ${this.state.status} state`)
    }
    this.state.status = 'running'
  }

  /**
   * Terminate a workflow
   */
  async terminate(): Promise<void> {
    this.state.status = 'terminated'
    // Clear any active timeouts when terminating
    this.stepExecutor.clearTimeouts()
  }

  /**
   * Restart a workflow
   */
  async restart(): Promise<void> {
    this.state.status = 'queued'
    this.state.stepResults.clear()
    this.state.output = undefined
    this.state.error = undefined
    // Clear any active timeouts when restarting
    this.stepExecutor.clearTimeouts()
  }

  /**
   * Get the output of a completed workflow
   */
  async output(): Promise<Output> {
    if (this.state.status !== 'complete') {
      throw new Error(`Cannot get output from workflow in ${this.state.status} state`)
    }
    if (this.state.output === undefined) {
      throw new Error('Workflow completed but output is undefined')
    }
    return this.state.output
  }

  /**
   * Set the output (internal use)
   */
  _setOutput(output: Output): void {
    this.state.output = output
    this.state.status = 'complete'
  }

  /**
   * Set error state (internal use)
   */
  _setError(error: string): void {
    this.state.error = error
    this.state.status = 'errored'
  }

  /**
   * Set status (internal use)
   */
  _setStatus(status: WorkflowInstanceStatus): void {
    this.state.status = status
  }

  /**
   * Get params (internal use)
   */
  _getParams(): unknown {
    return this.state.params
  }

  /**
   * Get step results (internal use)
   */
  _getStepResults(): Map<string, unknown> {
    return this.state.stepResults
  }

  /**
   * Get step executor (internal use)
   */
  _getStepExecutor(): StepExecutor {
    return this.stepExecutor
  }
}

// ============================================================================
// Workflow Step Factory
// ============================================================================

/**
 * Create a WorkflowStep interface from a StepExecutor
 */
function createWorkflowStep<Output>(
  stepExecutor: StepExecutor
): WorkflowStep {
  return {
    do: async <T>(
      name: string,
      configOrCallback: StepConfig | (() => Promise<T>),
      callback?: () => Promise<T>
    ): Promise<T> => {
      const fn = typeof configOrCallback === 'function' ? configOrCallback : callback!
      const config = typeof configOrCallback === 'function' ? undefined : configOrCallback

      return stepExecutor.executeStep(name, config, fn)
    },

    sleep: async (name: string, duration: string | number): Promise<void> => {
      return stepExecutor.executeSleep(name, duration)
    },

    sleepUntil: async (name: string, timestamp: Date | number): Promise<void> => {
      return stepExecutor.executeSleepUntil(name, timestamp)
    }
  }
}

// ============================================================================
// Workflow
// ============================================================================

/**
 * Workflow implementation
 * Features:
 * - Instance management
 * - Executor-based workflow definition
 * - Step execution with durability
 *
 * @example
 * ```typescript
 * const workflow = new Workflow<{ orderId: string }, boolean>();
 *
 * workflow.setExecutor(async (params, step) => {
 *   await step.do('process', async () => processOrder(params.orderId));
 *   return true;
 * });
 *
 * const instance = await workflow.create({ params: { orderId: 'order-123' } });
 * ```
 */
export class Workflow<Params = unknown, Output = unknown> {
  private instances: Map<string, InternalInstanceState<Params, Output>> = new Map()
  private executor?: (params: Params, step: WorkflowStep) => Promise<Output>

  /**
   * Set the workflow executor function
   */
  setExecutor(executor: (params: Params, step: WorkflowStep) => Promise<Output>): void {
    this.executor = executor
  }

  /**
   * Get an existing workflow instance by ID
   */
  async get(id: string): Promise<WorkflowInstance<Output>> {
    if (!id || id.trim() === '') {
      throw new Error('Invalid workflow ID')
    }

    const state = this.instances.get(id)
    if (!state) {
      throw new Error(`Workflow instance ${id} not found`)
    }

    return new WorkflowInstance<Output>(state as InternalInstanceState<unknown, Output>, this as unknown as Workflow<unknown, Output>)
  }

  /**
   * Create a new workflow instance
   */
  async create(options?: WorkflowInstanceCreateOptions<Params>): Promise<WorkflowInstance<Output>> {
    const id = options?.id || randomUUID()

    // Check for duplicate ID
    if (options?.id && this.instances.has(id)) {
      throw new Error(`Workflow instance ${id} already exists`)
    }

    const state: InternalInstanceState<Params, Output> = {
      id,
      params: options?.params,
      status: 'queued',
      createdAt: new Date(),
      stepResults: new Map(),
      timeoutHandles: new Map()
    }

    this.instances.set(id, state)

    const instance = new WorkflowInstance<Output>(state as InternalInstanceState<unknown, Output>, this as unknown as Workflow<unknown, Output>)

    // If we have an executor, run the workflow
    if (this.executor) {
      state.status = 'running'
      try {
        const step = createWorkflowStep<Output>(instance._getStepExecutor())
        const output = await this.executor(options?.params as Params, step)
        instance._setOutput(output)
      } catch (error) {
        instance._setError(error instanceof Error ? error.message : String(error))
      }
    }

    return instance
  }

  /**
   * Get all workflow instances (for monitoring)
   */
  getAllInstances(): { id: string; status: WorkflowInstanceStatus; createdAt: Date }[] {
    return Array.from(this.instances.values()).map(state => ({
      id: state.id,
      status: state.status,
      createdAt: state.createdAt
    }))
  }

  /**
   * Get instances by status
   */
  getInstancesByStatus(status: WorkflowInstanceStatus): string[] {
    return Array.from(this.instances.entries())
      .filter(([_, state]) => state.status === status)
      .map(([id]) => id)
  }

  /**
   * Get workflow statistics
   */
  getStats(): {
    total: number
    byStatus: Record<WorkflowInstanceStatus, number>
  } {
    const stats: Record<WorkflowInstanceStatus, number> = {
      queued: 0,
      running: 0,
      paused: 0,
      complete: 0,
      errored: 0,
      terminated: 0,
      unknown: 0
    }

    for (const state of this.instances.values()) {
      stats[state.status]++
    }

    return {
      total: this.instances.size,
      byStatus: stats
    }
  }
}

/**
 * Create a new Workflow instance
 *
 * By default, workflows don't have an executor, so they stay in 'queued' state.
 * Call workflow.setExecutor() to provide an executor function.
 *
 * @example
 * ```typescript
 * const workflow = createWorkflow<{ name: string }, void>();
 *
 * workflow.setExecutor(async (params, step) => {
 *   await step.do('greet', async () => console.log(`Hello, ${params.name}!`));
 * });
 * ```
 */
export function createWorkflow<Params = unknown, Output = unknown>(): Workflow<Params, Output> {
  return new Workflow<Params, Output>()
}

export default Workflow
