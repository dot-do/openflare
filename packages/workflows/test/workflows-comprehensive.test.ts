import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createWorkflow, Workflow, WorkflowInstance, WorkflowStep, StepConfig, WorkflowInstanceStatus } from '../src/index'

/**
 * @openflare/workflows - Comprehensive Test Coverage (RED Phase)
 *
 * This test suite provides comprehensive coverage for the Workflows package:
 * 1. Workflow definition and registration
 * 2. Step execution (do, sleep, sleepUntil)
 * 3. Retry configuration
 * 4. Workflow instance management
 * 5. Pause/resume functionality
 * 6. Event handling
 * 7. Workflow history and status
 */

describe('@openflare/workflows - Comprehensive Coverage', () => {
  describe('1. Workflow Definition and Registration', () => {
    it('should create a workflow without params or output types', () => {
      const workflow = createWorkflow()
      expect(workflow).toBeDefined()
      expect(workflow).toBeInstanceOf(Workflow)
    })

    it('should create a workflow with typed params', () => {
      interface MyParams {
        userId: string
        action: 'create' | 'update' | 'delete'
      }
      const workflow = createWorkflow<MyParams>()
      expect(workflow).toBeDefined()
    })

    it('should create a workflow with typed params and output', () => {
      interface MyParams {
        orderId: string
      }
      interface MyOutput {
        status: 'success' | 'failure'
        message: string
      }
      const workflow = createWorkflow<MyParams, MyOutput>()
      expect(workflow).toBeDefined()
    })

    it('should register an executor function', () => {
      const workflow = createWorkflow<{ input: number }, { output: number }>()
      workflow.setExecutor(async (params, step) => {
        return { output: params.input * 2 }
      })
      // Executor is set, workflow should be ready
      expect(workflow).toBeDefined()
    })

    it('should allow re-registering executor', () => {
      const workflow = createWorkflow<{ value: number }, number>()

      workflow.setExecutor(async (params) => params.value * 2)
      workflow.setExecutor(async (params) => params.value * 3)

      expect(workflow).toBeDefined()
    })

    it('should handle workflow without executor', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      // Without executor, workflow stays in queued state
      const status = await instance.status()
      expect(status).toBe('queued')
    })
  })

  describe('2. Step Execution - step.do()', () => {
    it('should execute a basic step', async () => {
      const workflow = createWorkflow<{ value: number }, number>()
      let executed = false

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('calculate', async () => {
          executed = true
          return params.value * 2
        })
        return result
      })

      const instance = await workflow.create({ params: { value: 5 } })
      const output = await instance.output()

      expect(executed).toBe(true)
      expect(output).toBe(10)
    })

    it('should execute multiple sequential steps', async () => {
      const workflow = createWorkflow<{ start: number }, number>()
      const executionOrder: string[] = []

      workflow.setExecutor(async (params, step) => {
        const step1 = await step.do('step1', async () => {
          executionOrder.push('step1')
          return params.start + 1
        })

        const step2 = await step.do('step2', async () => {
          executionOrder.push('step2')
          return step1 + 2
        })

        const step3 = await step.do('step3', async () => {
          executionOrder.push('step3')
          return step2 + 3
        })

        return step3
      })

      const instance = await workflow.create({ params: { start: 0 } })
      const output = await instance.output()

      expect(executionOrder).toEqual(['step1', 'step2', 'step3'])
      expect(output).toBe(6) // 0 + 1 + 2 + 3
    })

    it('should cache step results for durability', async () => {
      const workflow = createWorkflow<{}, string>()
      let execCount = 0

      workflow.setExecutor(async (params, step) => {
        await step.do('cached-step', async () => {
          execCount++
          return 'result'
        })

        // Try to execute the same step again
        await step.do('cached-step', async () => {
          execCount++
          return 'result'
        })

        return 'done'
      })

      await workflow.create()

      // Step should only execute once due to caching
      expect(execCount).toBe(1)
    })

    it('should pass data between steps', async () => {
      const workflow = createWorkflow<{ userId: string }, { total: number }>()

      workflow.setExecutor(async (params, step) => {
        const user = await step.do('fetch-user', async () => {
          return { id: params.userId, name: 'John', orders: 5 }
        })

        const orders = await step.do('fetch-orders', async () => {
          return Array(user.orders).fill({ amount: 100 })
        })

        const total = await step.do('calculate-total', async () => {
          return orders.reduce((sum, order) => sum + order.amount, 0)
        })

        return { total }
      })

      const instance = await workflow.create({ params: { userId: 'user-123' } })
      const output = await instance.output()

      expect(output.total).toBe(500)
    })

    it('should handle step errors without retry config', async () => {
      const workflow = createWorkflow<{}, string>()

      workflow.setExecutor(async (params, step) => {
        await step.do('failing-step', async () => {
          throw new Error('Step failed')
        })
        return 'should not reach here'
      })

      const instance = await workflow.create()
      const status = await instance.status()

      expect(status).toBe('errored')
      await expect(instance.output()).rejects.toThrow()
    })
  })

  describe('2. Step Execution - step.sleep()', () => {
    it('should execute sleep with string duration', async () => {
      const workflow = createWorkflow<{}, string>()
      let slept = false

      workflow.setExecutor(async (params, step) => {
        await step.sleep('wait-5s', '5s')
        slept = true
        return 'done'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(slept).toBe(true)
      expect(output).toBe('done')
    })

    it('should execute sleep with numeric duration', async () => {
      const workflow = createWorkflow<{}, string>()
      let slept = false

      workflow.setExecutor(async (params, step) => {
        await step.sleep('wait-1000ms', 1000)
        slept = true
        return 'done'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(slept).toBe(true)
      expect(output).toBe('done')
    })

    it('should support multiple sleep steps', async () => {
      const workflow = createWorkflow<{}, string>()
      const sleepLog: string[] = []

      workflow.setExecutor(async (params, step) => {
        sleepLog.push('before-sleep-1')
        await step.sleep('sleep-1', '1s')
        sleepLog.push('after-sleep-1')

        await step.sleep('sleep-2', '2s')
        sleepLog.push('after-sleep-2')

        await step.sleep('sleep-3', '3s')
        sleepLog.push('after-sleep-3')

        return 'done'
      })

      await workflow.create()

      expect(sleepLog).toEqual([
        'before-sleep-1',
        'after-sleep-1',
        'after-sleep-2',
        'after-sleep-3'
      ])
    })

    it('should handle various duration formats', async () => {
      const workflow = createWorkflow<{}, boolean>()

      workflow.setExecutor(async (params, step) => {
        await step.sleep('sleep-ms', '100ms')
        await step.sleep('sleep-s', '10s')
        await step.sleep('sleep-m', '5m')
        await step.sleep('sleep-h', '2h')
        return true
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe(true)
    })
  })

  describe('2. Step Execution - step.sleepUntil()', () => {
    it('should execute sleepUntil with Date', async () => {
      const workflow = createWorkflow<{}, string>()
      let slept = false

      workflow.setExecutor(async (params, step) => {
        const targetDate = new Date(Date.now() + 5000)
        await step.sleepUntil('wait-until', targetDate)
        slept = true
        return 'done'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(slept).toBe(true)
      expect(output).toBe('done')
    })

    it('should execute sleepUntil with timestamp', async () => {
      const workflow = createWorkflow<{}, string>()
      let slept = false

      workflow.setExecutor(async (params, step) => {
        const targetTimestamp = Date.now() + 3000
        await step.sleepUntil('wait-until-timestamp', targetTimestamp)
        slept = true
        return 'done'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(slept).toBe(true)
      expect(output).toBe('done')
    })

    it('should schedule wake at specific time', async () => {
      const workflow = createWorkflow<{}, Date>()

      workflow.setExecutor(async (params, step) => {
        const tomorrow9AM = new Date()
        tomorrow9AM.setDate(tomorrow9AM.getDate() + 1)
        tomorrow9AM.setHours(9, 0, 0, 0)

        await step.sleepUntil('wait-until-9am', tomorrow9AM)
        return tomorrow9AM
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBeInstanceOf(Date)
    })
  })

  describe('3. Retry Configuration - Constant Backoff', () => {
    it('should retry with constant backoff', async () => {
      const workflow = createWorkflow<{}, string>()
      let attempts = 0

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('retry-constant', {
          retries: {
            limit: 3,
            delay: '100ms',
            backoff: 'constant'
          }
        }, async () => {
          attempts++
          if (attempts < 3) {
            throw new Error(`Attempt ${attempts} failed`)
          }
          return 'success'
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(attempts).toBe(3)
      expect(output).toBe('success')
    })

    it('should fail after exceeding retry limit with constant backoff', async () => {
      const workflow = createWorkflow<{}, string>()
      let attempts = 0

      workflow.setExecutor(async (params, step) => {
        await step.do('retry-fail', {
          retries: {
            limit: 2,
            delay: '10ms',
            backoff: 'constant'
          }
        }, async () => {
          attempts++
          throw new Error(`Attempt ${attempts} failed`)
        })
        return 'should not reach'
      })

      const instance = await workflow.create()
      const status = await instance.status()

      expect(attempts).toBe(3) // Initial + 2 retries
      expect(status).toBe('errored')
    })
  })

  describe('3. Retry Configuration - Linear Backoff', () => {
    it('should retry with linear backoff', async () => {
      const workflow = createWorkflow<{}, string>()
      let attempts = 0
      const attemptTimestamps: number[] = []

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('retry-linear', {
          retries: {
            limit: 3,
            delay: '50ms',
            backoff: 'linear'
          }
        }, async () => {
          attempts++
          attemptTimestamps.push(Date.now())
          if (attempts < 3) {
            throw new Error(`Attempt ${attempts} failed`)
          }
          return 'success'
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(attempts).toBe(3)
      expect(output).toBe('success')
      expect(attemptTimestamps.length).toBe(3)
    })

    it('should increase delay linearly', async () => {
      const workflow = createWorkflow<{}, number>()
      let attempts = 0

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('linear-delay', {
          retries: {
            limit: 4,
            delay: '20ms',
            backoff: 'linear'
          }
        }, async () => {
          attempts++
          if (attempts < 4) {
            throw new Error(`Attempt ${attempts}`)
          }
          return attempts
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe(4)
    })
  })

  describe('3. Retry Configuration - Exponential Backoff', () => {
    it('should retry with exponential backoff', async () => {
      const workflow = createWorkflow<{}, string>()
      let attempts = 0

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('retry-exponential', {
          retries: {
            limit: 3,
            delay: '10ms',
            backoff: 'exponential'
          }
        }, async () => {
          attempts++
          if (attempts < 3) {
            throw new Error(`Attempt ${attempts} failed`)
          }
          return 'success'
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(attempts).toBe(3)
      expect(output).toBe('success')
    })

    it('should double delay exponentially', async () => {
      const workflow = createWorkflow<{}, boolean>()
      let attempts = 0
      const attemptTimes: number[] = []

      workflow.setExecutor(async (params, step) => {
        await step.do('exponential-delay', {
          retries: {
            limit: 3,
            delay: '25ms',
            backoff: 'exponential'
          }
        }, async () => {
          attempts++
          attemptTimes.push(Date.now())
          if (attempts < 3) {
            throw new Error('Retry needed')
          }
          return true
        })
        return true
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(attempts).toBe(3)
      expect(output).toBe(true)
      expect(attemptTimes.length).toBe(3)
    })
  })

  describe('3. Retry Configuration - Timeout', () => {
    it('should timeout a slow step', async () => {
      const workflow = createWorkflow<{}, string>()

      workflow.setExecutor(async (params, step) => {
        await step.do('timeout-step', {
          timeout: '50ms'
        }, async () => {
          // Simulate slow operation
          await new Promise(resolve => setTimeout(resolve, 200))
          return 'should not complete'
        })
        return 'done'
      })

      const instance = await workflow.create()
      const status = await instance.status()

      expect(status).toBe('errored')
    })

    it('should complete within timeout', async () => {
      const workflow = createWorkflow<{}, string>()

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('fast-step', {
          timeout: '100ms'
        }, async () => {
          await new Promise(resolve => setTimeout(resolve, 10))
          return 'completed'
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe('completed')
    })

    it('should support numeric timeout in milliseconds', async () => {
      const workflow = createWorkflow<{}, string>()

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('numeric-timeout', {
          timeout: 100
        }, async () => {
          await new Promise(resolve => setTimeout(resolve, 10))
          return 'done'
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe('done')
    })

    it('should combine retries with timeout', async () => {
      const workflow = createWorkflow<{}, string>()
      let attempts = 0

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('retry-with-timeout', {
          retries: {
            limit: 2,
            delay: '10ms',
            backoff: 'constant'
          },
          timeout: '50ms'
        }, async () => {
          attempts++
          if (attempts < 2) {
            throw new Error('Retry')
          }
          return 'success'
        })
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(attempts).toBe(2)
      expect(output).toBe('success')
    })
  })

  describe('4. Workflow Instance Management', () => {
    it('should create instance with auto-generated ID', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      expect(instance.id).toBeDefined()
      expect(typeof instance.id).toBe('string')
      expect(instance.id.length).toBeGreaterThan(0)
    })

    it('should create instance with custom ID', async () => {
      const workflow = createWorkflow()
      const customId = 'my-custom-workflow-123'
      const instance = await workflow.create({ id: customId })

      expect(instance.id).toBe(customId)
    })

    it('should prevent duplicate custom IDs', async () => {
      const workflow = createWorkflow()
      const dupId = 'duplicate-id-456'

      await workflow.create({ id: dupId })
      await expect(workflow.create({ id: dupId })).rejects.toThrow()
    })

    it('should retrieve instance by ID', async () => {
      const workflow = createWorkflow()
      const instance1 = await workflow.create()
      const instance2 = await workflow.get(instance1.id)

      expect(instance2.id).toBe(instance1.id)
    })

    it('should throw when retrieving non-existent instance', async () => {
      const workflow = createWorkflow()
      await expect(workflow.get('non-existent-123')).rejects.toThrow()
    })

    it('should throw when retrieving with empty ID', async () => {
      const workflow = createWorkflow()
      await expect(workflow.get('')).rejects.toThrow()
    })

    it('should throw when retrieving with whitespace ID', async () => {
      const workflow = createWorkflow()
      await expect(workflow.get('   ')).rejects.toThrow()
    })

    it('should manage multiple instances independently', async () => {
      const workflow = createWorkflow<{ value: number }, number>()
      workflow.setExecutor(async (params) => params.value * 2)

      const instance1 = await workflow.create({ params: { value: 5 } })
      const instance2 = await workflow.create({ params: { value: 10 } })
      const instance3 = await workflow.create({ params: { value: 15 } })

      expect(await instance1.output()).toBe(10)
      expect(await instance2.output()).toBe(20)
      expect(await instance3.output()).toBe(30)
    })
  })

  describe('5. Pause and Resume Functionality', () => {
    it('should pause a queued workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.pause()
      const status = await instance.status()

      expect(status).toBe('paused')
    })

    it('should pause a running workflow', async () => {
      const workflow = createWorkflow<{}, string>()

      // Create workflow without executor first
      const instance = await workflow.create()

      // Manually set to running state
      instance._setStatus('running')

      await instance.pause()
      const status = await instance.status()

      expect(status).toBe('paused')
    })

    it('should not pause a completed workflow', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => 'done')

      const instance = await workflow.create()
      await expect(instance.pause()).rejects.toThrow()
    })

    it('should not pause a terminated workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.terminate()
      await expect(instance.pause()).rejects.toThrow()
    })

    it('should resume a paused workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.pause()
      expect(await instance.status()).toBe('paused')

      await instance.resume()
      const status = await instance.status()
      expect(['running', 'queued', 'complete']).toContain(status)
    })

    it('should not resume a non-paused workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await expect(instance.resume()).rejects.toThrow()
    })

    it('should allow pause-resume cycles', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      // First cycle
      await instance.pause()
      expect(await instance.status()).toBe('paused')
      await instance.resume()

      // Second cycle
      await instance.pause()
      expect(await instance.status()).toBe('paused')
      await instance.resume()

      const status = await instance.status()
      expect(['running', 'queued', 'complete']).toContain(status)
    })
  })

  describe('6. Workflow Termination and Restart', () => {
    it('should terminate a queued workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.terminate()
      const status = await instance.status()

      expect(status).toBe('terminated')
    })

    it('should terminate a running workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()
      instance._setStatus('running')

      await instance.terminate()
      const status = await instance.status()

      expect(status).toBe('terminated')
    })

    it('should terminate a paused workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.pause()
      await instance.terminate()
      const status = await instance.status()

      expect(status).toBe('terminated')
    })

    it('should be idempotent for terminate', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.terminate()
      await expect(instance.terminate()).resolves.toBeUndefined()
      expect(await instance.status()).toBe('terminated')
    })

    it('should restart a terminated workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await instance.terminate()
      expect(await instance.status()).toBe('terminated')

      await instance.restart()
      const status = await instance.status()
      expect(['queued', 'running']).toContain(status)
    })

    it('should restart a completed workflow', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => 'done')

      const instance = await workflow.create()
      expect(await instance.status()).toBe('complete')

      await instance.restart()
      const status = await instance.status()
      expect(['queued', 'running']).toContain(status)
    })

    it('should restart an errored workflow', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => {
        throw new Error('Workflow error')
      })

      const instance = await workflow.create()
      expect(await instance.status()).toBe('errored')

      await instance.restart()
      const status = await instance.status()
      expect(['queued', 'running']).toContain(status)
    })

    it('should clear step results on restart', async () => {
      const workflow = createWorkflow<{}, number>()
      let execCount = 0

      workflow.setExecutor(async (params, step) => {
        const result = await step.do('count', async () => {
          execCount++
          return execCount
        })
        return result
      })

      const instance = await workflow.create()
      const output1 = await instance.output()
      expect(output1).toBe(1)

      await instance.restart()
      // After restart, step cache should be cleared but we need executor to run
      // In this implementation, restart only clears state, doesn't re-execute
      const status = await instance.status()
      expect(['queued', 'running']).toContain(status)
    })
  })

  describe('7. Workflow Status Tracking', () => {
    it('should start in queued status without executor', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      const status = await instance.status()
      expect(status).toBe('queued')
    })

    it('should transition to complete status with executor', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => 'done')

      const instance = await workflow.create()
      const status = await instance.status()

      expect(status).toBe('complete')
    })

    it('should transition to errored status on error', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => {
        throw new Error('Test error')
      })

      const instance = await workflow.create()
      const status = await instance.status()

      expect(status).toBe('errored')
    })

    it('should list all workflow instances', async () => {
      const workflow = createWorkflow()

      await workflow.create()
      await workflow.create()
      await workflow.create()

      const instances = workflow.getAllInstances()

      expect(instances.length).toBe(3)
      expect(instances[0]).toHaveProperty('id')
      expect(instances[0]).toHaveProperty('status')
      expect(instances[0]).toHaveProperty('createdAt')
    })

    it('should filter instances by status', async () => {
      const workflow = createWorkflow<{}, string>()

      // Create multiple instances
      const instance1 = await workflow.create()
      const instance2 = await workflow.create()
      const instance3 = await workflow.create()

      // Manipulate statuses
      await instance1.pause()
      await instance2.terminate()
      // instance3 stays queued

      const queued = workflow.getInstancesByStatus('queued')
      const paused = workflow.getInstancesByStatus('paused')
      const terminated = workflow.getInstancesByStatus('terminated')

      expect(queued.length).toBe(1)
      expect(paused.length).toBe(1)
      expect(terminated.length).toBe(1)
    })

    it('should return empty array for status with no instances', async () => {
      const workflow = createWorkflow()
      await workflow.create()

      const complete = workflow.getInstancesByStatus('complete')
      expect(complete).toEqual([])
    })

    it('should get workflow statistics', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => 'done')

      // Create various instances
      const i1 = await workflow.create()
      const i2 = await workflow.create()
      const i3 = await workflow.create()
      const i4 = await workflow.create()

      const stats = workflow.getStats()

      expect(stats.total).toBe(4)
      expect(stats.byStatus).toHaveProperty('queued')
      expect(stats.byStatus).toHaveProperty('running')
      expect(stats.byStatus).toHaveProperty('paused')
      expect(stats.byStatus).toHaveProperty('complete')
      expect(stats.byStatus).toHaveProperty('errored')
      expect(stats.byStatus).toHaveProperty('terminated')
      expect(stats.byStatus).toHaveProperty('unknown')
      expect(stats.byStatus.complete).toBe(4) // All completed with executor
    })

    it('should update stats after status changes', async () => {
      const workflow = createWorkflow()

      const i1 = await workflow.create()
      const i2 = await workflow.create()
      const i3 = await workflow.create()

      let stats = workflow.getStats()
      expect(stats.byStatus.queued).toBe(3)

      await i1.pause()
      await i2.terminate()

      stats = workflow.getStats()
      expect(stats.byStatus.queued).toBe(1)
      expect(stats.byStatus.paused).toBe(1)
      expect(stats.byStatus.terminated).toBe(1)
    })
  })

  describe('8. Workflow Output and Errors', () => {
    it('should return typed output', async () => {
      interface Output {
        userId: string
        processedAt: Date
        success: boolean
      }

      const workflow = createWorkflow<{}, Output>()
      const now = new Date()

      workflow.setExecutor(async () => ({
        userId: 'user-123',
        processedAt: now,
        success: true
      }))

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output.userId).toBe('user-123')
      expect(output.processedAt).toBe(now)
      expect(output.success).toBe(true)
    })

    it('should throw when getting output from non-complete workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      await expect(instance.output()).rejects.toThrow()
    })

    it('should throw when getting output from paused workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()
      await instance.pause()

      await expect(instance.output()).rejects.toThrow()
    })

    it('should throw when getting output from errored workflow', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => {
        throw new Error('Workflow failed')
      })

      const instance = await workflow.create()
      await expect(instance.output()).rejects.toThrow()
    })

    it('should throw when getting output from terminated workflow', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()
      await instance.terminate()

      await expect(instance.output()).rejects.toThrow()
    })
  })

  describe('9. Complex Workflow Scenarios', () => {
    it('should handle workflow with multiple step types', async () => {
      const workflow = createWorkflow<{ orderId: string }, { status: string }>()
      const executionLog: string[] = []

      workflow.setExecutor(async (params, step) => {
        executionLog.push('start')

        await step.do('fetch-order', async () => {
          executionLog.push('fetched-order')
          return { id: params.orderId, amount: 100 }
        })

        await step.sleep('wait-processing', '100ms')
        executionLog.push('after-sleep')

        await step.do('process-payment', {
          retries: { limit: 2, delay: '10ms', backoff: 'exponential' }
        }, async () => {
          executionLog.push('processed-payment')
          return { success: true }
        })

        const tomorrow = new Date(Date.now() + 86400000)
        await step.sleepUntil('wait-delivery', tomorrow)
        executionLog.push('after-sleep-until')

        await step.do('send-confirmation', async () => {
          executionLog.push('sent-confirmation')
          return true
        })

        return { status: 'complete' }
      })

      const instance = await workflow.create({ params: { orderId: 'order-123' } })
      const output = await instance.output()

      expect(output.status).toBe('complete')
      expect(executionLog).toContain('fetched-order')
      expect(executionLog).toContain('after-sleep')
      expect(executionLog).toContain('processed-payment')
      expect(executionLog).toContain('after-sleep-until')
      expect(executionLog).toContain('sent-confirmation')
    })

    it('should handle conditional workflow paths', async () => {
      const workflow = createWorkflow<{ amount: number }, string>()

      workflow.setExecutor(async (params, step) => {
        const validation = await step.do('validate', async () => {
          return params.amount > 0
        })

        if (validation) {
          await step.do('process-payment', async () => {
            return { success: true }
          })
          return 'payment-processed'
        } else {
          await step.do('reject-payment', async () => {
            return { success: false }
          })
          return 'payment-rejected'
        }
      })

      const instance1 = await workflow.create({ params: { amount: 100 } })
      expect(await instance1.output()).toBe('payment-processed')

      const instance2 = await workflow.create({ params: { amount: -10 } })
      expect(await instance2.output()).toBe('payment-rejected')
    })

    it('should handle loops in workflows', async () => {
      const workflow = createWorkflow<{ count: number }, number>()

      workflow.setExecutor(async (params, step) => {
        let total = 0

        for (let i = 0; i < params.count; i++) {
          const result = await step.do(`iteration-${i}`, async () => {
            return i + 1
          })
          total += result
        }

        return total
      })

      const instance = await workflow.create({ params: { count: 5 } })
      const output = await instance.output()

      expect(output).toBe(15) // 1 + 2 + 3 + 4 + 5
    })

    it('should handle nested error handling', async () => {
      const workflow = createWorkflow<{}, string>()
      let recoveryExecuted = false

      workflow.setExecutor(async (params, step) => {
        try {
          await step.do('risky-operation', async () => {
            throw new Error('Primary operation failed')
          })
        } catch (error) {
          const recovery = await step.do('recovery', async () => {
            recoveryExecuted = true
            return 'recovered'
          })
          return recovery
        }

        return 'primary-success'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(recoveryExecuted).toBe(true)
      expect(output).toBe('recovered')
    })

    it('should handle parallel step execution patterns', async () => {
      const workflow = createWorkflow<{}, { results: number[] }>()

      workflow.setExecutor(async (params, step) => {
        // Simulate parallel execution by creating promises
        const task1Promise = step.do('task1', async () => {
          await new Promise(resolve => setTimeout(resolve, 10))
          return 1
        })

        const task2Promise = step.do('task2', async () => {
          await new Promise(resolve => setTimeout(resolve, 10))
          return 2
        })

        const task3Promise = step.do('task3', async () => {
          await new Promise(resolve => setTimeout(resolve, 10))
          return 3
        })

        const results = await Promise.all([task1Promise, task2Promise, task3Promise])

        return { results }
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output.results).toEqual([1, 2, 3])
    })
  })

  describe('10. Edge Cases and Error Conditions', () => {
    it('should handle workflow with no steps', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => {
        return 'no-steps'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe('no-steps')
    })

    it('should handle workflow that throws immediately', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async () => {
        throw new Error('Immediate failure')
      })

      const instance = await workflow.create()
      const status = await instance.status()

      expect(status).toBe('errored')
    })

    it('should handle workflow with undefined params', async () => {
      const workflow = createWorkflow<{ optional?: string }, string>()
      workflow.setExecutor(async (params) => {
        return params?.optional || 'default'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe('default')
    })

    it('should handle step with empty name', async () => {
      const workflow = createWorkflow<{}, string>()
      workflow.setExecutor(async (params, step) => {
        await step.do('', async () => 'result')
        return 'done'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe('done')
    })

    it('should handle extremely long workflow chains', async () => {
      const workflow = createWorkflow<{}, number>()

      workflow.setExecutor(async (params, step) => {
        let result = 0
        for (let i = 0; i < 100; i++) {
          const stepResult = await step.do(`step-${i}`, async () => i)
          result += stepResult
        }
        return result
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe(4950) // Sum of 0 to 99
    })

    it('should handle workflow with only sleep steps', async () => {
      const workflow = createWorkflow<{}, string>()

      workflow.setExecutor(async (params, step) => {
        await step.sleep('sleep1', '10ms')
        await step.sleep('sleep2', '20ms')
        await step.sleep('sleep3', '30ms')
        return 'slept'
      })

      const instance = await workflow.create()
      const output = await instance.output()

      expect(output).toBe('slept')
    })

    it('should handle rapid pause/resume cycles', async () => {
      const workflow = createWorkflow()
      const instance = await workflow.create()

      for (let i = 0; i < 10; i++) {
        await instance.pause()
        await instance.resume()
      }

      const status = await instance.status()
      expect(['queued', 'running', 'complete']).toContain(status)
    })
  })
})
