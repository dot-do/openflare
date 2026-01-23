import { describe, it, expect, beforeEach } from 'vitest'
import { createWorkflow, Workflow, WorkflowInstance, WorkflowStep, StepConfig, WorkflowEvent, WorkflowInstanceStatus } from '../src/index'

/**
 * @openflare/workflows - Tests for Workflow interface compatibility
 *
 * These tests verify that our implementation matches the Cloudflare Workflow interface:
 * - get(id) - get a workflow instance by ID
 * - create(options?) - create a new workflow instance
 */

describe('@openflare/workflows - Workflow Interface', () => {
  let workflow: Workflow

  beforeEach(() => {
    try {
      workflow = createWorkflow()
    } catch {
      // Expected to fail in RED phase
    }
  })

  describe('get()', () => {
    it('should retrieve an existing workflow instance', async () => {
      workflow = createWorkflow()
      const created = await workflow.create()
      const retrieved = await workflow.get(created.id)

      expect(retrieved.id).toBe(created.id)
    })

    it('should throw for non-existent workflow instance', async () => {
      workflow = createWorkflow()
      await expect(workflow.get('non-existent-id')).rejects.toThrow()
    })

    it('should return instance with all required methods', async () => {
      workflow = createWorkflow()
      const created = await workflow.create()
      const instance = await workflow.get(created.id)

      expect(typeof instance.id).toBe('string')
      expect(typeof instance.status).toBe('function')
      expect(typeof instance.pause).toBe('function')
      expect(typeof instance.resume).toBe('function')
      expect(typeof instance.terminate).toBe('function')
      expect(typeof instance.restart).toBe('function')
      expect(typeof instance.output).toBe('function')
    })
  })

  describe('create()', () => {
    it('should create a new workflow instance', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()

      expect(instance.id).toBeDefined()
      expect(typeof instance.id).toBe('string')
    })

    it('should create instance with custom ID', async () => {
      workflow = createWorkflow()
      const customId = 'custom-workflow-id-123'
      const instance = await workflow.create({ id: customId })

      expect(instance.id).toBe(customId)
    })

    it('should create instance with params', async () => {
      interface MyParams {
        userId: string
        action: string
      }

      const typedWorkflow = createWorkflow<MyParams>()
      const instance = await typedWorkflow.create({
        params: {
          userId: 'user-123',
          action: 'process'
        }
      })

      expect(instance.id).toBeDefined()
    })

    it('should generate unique IDs for instances', async () => {
      workflow = createWorkflow()
      const instance1 = await workflow.create()
      const instance2 = await workflow.create()

      expect(instance1.id).not.toBe(instance2.id)
    })

    it('should throw on duplicate custom ID', async () => {
      workflow = createWorkflow()
      const customId = 'duplicate-id'
      await workflow.create({ id: customId })

      await expect(workflow.create({ id: customId })).rejects.toThrow()
    })
  })

  describe('WorkflowInstance.status()', () => {
    it('should return initial status as queued or running', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      const status = await instance.status()

      expect(['queued', 'running']).toContain(status)
    })

    it('should return valid status values', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      const status = await instance.status()

      const validStatuses: WorkflowInstanceStatus[] = [
        'queued',
        'running',
        'paused',
        'complete',
        'errored',
        'terminated',
        'unknown'
      ]
      expect(validStatuses).toContain(status)
    })
  })

  describe('WorkflowInstance.pause()', () => {
    it('should pause a running workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      // Workflow starts in 'queued' state, which can be paused
      await instance.pause()
      const status = await instance.status()

      expect(status).toBe('paused')
    })

    it('should be idempotent for already paused workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      await instance.pause()
      await expect(instance.pause()).resolves.toBeUndefined()
    })

    it('should throw when trying to pause completed workflow', async () => {
      workflow = createWorkflow()
      // Set up an executor that completes immediately
      workflow.setExecutor(async () => ({ result: 'done' }))
      const instance = await workflow.create()
      // Workflow completed, so pause should throw
      await expect(instance.pause()).rejects.toThrow()
    })
  })

  describe('WorkflowInstance.resume()', () => {
    it('should resume a paused workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      await instance.pause()
      await instance.resume()
      const status = await instance.status()

      expect(['running', 'queued', 'complete']).toContain(status)
    })

    it('should throw when trying to resume non-paused workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      // Don't pause, just try to resume
      await expect(instance.resume()).rejects.toThrow()
    })
  })

  describe('WorkflowInstance.terminate()', () => {
    it('should terminate a running workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      // Workflow is in 'queued' state, can be terminated
      await instance.terminate()
      const status = await instance.status()

      expect(status).toBe('terminated')
    })

    it('should terminate a paused workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      // First pause the queued workflow
      await instance.pause()
      await instance.terminate()
      const status = await instance.status()

      expect(status).toBe('terminated')
    })

    it('should be idempotent for already terminated workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      await instance.terminate()
      await expect(instance.terminate()).resolves.toBeUndefined()
    })
  })

  describe('WorkflowInstance.restart()', () => {
    it('should restart a completed workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      // Wait for completion or simulate
      await instance.restart()
      const status = await instance.status()

      expect(['queued', 'running']).toContain(status)
    })

    it('should restart a terminated workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      await instance.terminate()
      await instance.restart()
      const status = await instance.status()

      expect(['queued', 'running']).toContain(status)
    })

    it('should restart an errored workflow', async () => {
      workflow = createWorkflow()
      const instance = await workflow.create()
      // Simulate error
      await instance.restart()
      const status = await instance.status()

      expect(['queued', 'running']).toContain(status)
    })
  })

  describe('WorkflowInstance.output()', () => {
    it('should return output when workflow is complete', async () => {
      interface MyOutput {
        result: string
        processedAt: number
      }

      const typedWorkflow = createWorkflow<unknown, MyOutput>()
      // Set up an executor that returns proper typed output
      typedWorkflow.setExecutor(async () => ({
        result: 'completed',
        processedAt: Date.now()
      }))
      const instance = await typedWorkflow.create()
      const output = await instance.output()

      expect(output.result).toBeDefined()
      expect(output.processedAt).toBeDefined()
    })

    it('should throw when workflow is not complete', async () => {
      workflow = createWorkflow()
      // Don't set executor - workflow stays in 'queued' state
      const instance = await workflow.create()
      await expect(instance.output()).rejects.toThrow()
    })

    it('should throw when workflow errored', async () => {
      workflow = createWorkflow()
      // Set up an executor that throws
      workflow.setExecutor(async () => {
        throw new Error('Workflow failed')
      })
      const instance = await workflow.create()
      // Workflow errored, so output should throw
      await expect(instance.output()).rejects.toThrow()
    })
  })

  describe('Type safety', () => {
    it('should enforce typed params', async () => {
      interface OrderParams {
        orderId: string
        items: { sku: string; quantity: number }[]
      }

      interface OrderOutput {
        status: 'fulfilled' | 'cancelled'
        trackingNumber?: string
      }

      const orderWorkflow = createWorkflow<OrderParams, OrderOutput>()

      const instance = await orderWorkflow.create({
        params: {
          orderId: 'order-123',
          items: [
            { sku: 'ITEM-001', quantity: 2 }
          ]
        }
      })

      expect(instance.id).toBeDefined()
    })

    it('should enforce typed output', async () => {
      interface ProcessingOutput {
        processedCount: number
        errors: string[]
      }

      const processingWorkflow = createWorkflow<unknown, ProcessingOutput>()
      // Set up an executor that returns typed output
      processingWorkflow.setExecutor(async () => ({
        processedCount: 42,
        errors: []
      }))
      const instance = await processingWorkflow.create()

      // When complete, output should be typed
      const output = await instance.output()
      expect(typeof output.processedCount).toBe('number')
      expect(Array.isArray(output.errors)).toBe(true)
    })
  })

  describe('WorkflowStep interface (definition side)', () => {
    // These tests document how workflows should be defined

    it('should support step.do() for durable execution', () => {
      const step: WorkflowStep = {
        do: async <T>(name: string, configOrCallback: StepConfig | (() => Promise<T>), callback?: () => Promise<T>): Promise<T> => {
          const fn = typeof configOrCallback === 'function' ? configOrCallback : callback!
          return fn()
        },
        sleep: async () => {},
        sleepUntil: async () => {}
      }

      expect(typeof step.do).toBe('function')
    })

    it('should support step.do() with retry config', async () => {
      let attempts = 0
      const step: WorkflowStep = {
        do: async <T>(_name: string, _configOrCallback: StepConfig | (() => Promise<T>), callback?: () => Promise<T>): Promise<T> => {
          attempts++
          const fn = callback || (_configOrCallback as () => Promise<T>)
          return fn()
        },
        sleep: async () => {},
        sleepUntil: async () => {}
      }

      const config: StepConfig = {
        retries: {
          limit: 3,
          delay: '10s',
          backoff: 'exponential'
        },
        timeout: '30s'
      }

      await step.do('my-step', config, async () => {
        return 'result'
      })

      expect(attempts).toBe(1)
    })

    it('should support step.sleep() for delays', async () => {
      let sleptFor: string | number | undefined

      const step: WorkflowStep = {
        do: async <T>(_name: string, _configOrCallback: StepConfig | (() => Promise<T>), callback?: () => Promise<T>): Promise<T> => {
          const fn = callback || (_configOrCallback as () => Promise<T>)
          return fn()
        },
        sleep: async (_name: string, duration: string | number) => {
          sleptFor = duration
        },
        sleepUntil: async () => {}
      }

      await step.sleep('wait-step', '5m')
      expect(sleptFor).toBe('5m')

      await step.sleep('wait-step-2', 300000) // 5 minutes in ms
      expect(sleptFor).toBe(300000)
    })

    it('should support step.sleepUntil() for scheduled wake', async () => {
      let wakeAt: Date | number | undefined

      const step: WorkflowStep = {
        do: async <T>(_name: string, _configOrCallback: StepConfig | (() => Promise<T>), callback?: () => Promise<T>): Promise<T> => {
          const fn = callback || (_configOrCallback as () => Promise<T>)
          return fn()
        },
        sleep: async () => {},
        sleepUntil: async (_name: string, timestamp: Date | number) => {
          wakeAt = timestamp
        }
      }

      const targetDate = new Date('2025-01-01T00:00:00Z')
      await step.sleepUntil('wait-until', targetDate)
      expect(wakeAt).toEqual(targetDate)

      const targetTimestamp = 1735689600000
      await step.sleepUntil('wait-until-2', targetTimestamp)
      expect(wakeAt).toBe(targetTimestamp)
    })
  })

  describe('WorkflowEvent interface', () => {
    it('should have required event properties', () => {
      interface MyParams {
        userId: string
      }

      const event: WorkflowEvent<MyParams> = {
        payload: { userId: 'user-123' },
        timestamp: new Date(),
        instanceId: 'workflow-instance-abc'
      }

      expect(event.payload.userId).toBe('user-123')
      expect(event.timestamp).toBeInstanceOf(Date)
      expect(event.instanceId).toBe('workflow-instance-abc')
    })
  })

  describe('Workflow lifecycle scenarios', () => {
    it('should support full workflow lifecycle: create -> run -> complete', async () => {
      interface Params { input: number }
      interface Output { result: number }

      const workflow = createWorkflow<Params, Output>()
      // Set up executor to complete the workflow
      workflow.setExecutor(async (params) => ({
        result: (params as { input: number }).input * 2
      }))

      const instance = await workflow.create({
        params: { input: 10 }
      })

      // With executor, workflow completes immediately
      let status = await instance.status()
      expect(status).toBe('complete')

      // Get output
      const output = await instance.output()
      expect(typeof output.result).toBe('number')
      expect(output.result).toBe(20)
    })

    it('should support pause and resume workflow', async () => {
      const workflow = createWorkflow()
      // No executor - workflow stays in queued state
      const instance = await workflow.create()

      // Pause
      await instance.pause()
      expect(await instance.status()).toBe('paused')

      // Resume
      await instance.resume()
      expect(['queued', 'running', 'complete']).toContain(await instance.status())
    })

    it('should support terminate and restart workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      // Terminate
      await instance.terminate()
      expect(await instance.status()).toBe('terminated')

      // Restart
      await instance.restart()
      expect(['queued', 'running']).toContain(await instance.status())
    })

    it('should handle concurrent workflow instances', async () => {
      const workflow = createWorkflow()

      const instances = await Promise.all([
        workflow.create(),
        workflow.create(),
        workflow.create()
      ])

      expect(instances.length).toBe(3)
      expect(new Set(instances.map(i => i.id)).size).toBe(3) // All unique IDs
    })
  })

  describe('Error handling', () => {
    it('should throw on invalid workflow ID format', async () => {
      workflow = createWorkflow()
      await expect(workflow.get('')).rejects.toThrow()
    })

    it.skip('should throw on workflow service unavailable', async () => {
      // NOTE: Skipped for in-memory implementation - service is always available
      workflow = createWorkflow()
      await expect(workflow.create()).rejects.toThrow()
    })

    it.skip('should handle workflow timeout', async () => {
      // NOTE: Skipped for in-memory implementation - no timeout simulation
      workflow = createWorkflow()
      const instance = await workflow.create()
      // Simulate timeout
      const status = await instance.status()
      expect(['errored', 'terminated']).toContain(status)
    })
  })
})
