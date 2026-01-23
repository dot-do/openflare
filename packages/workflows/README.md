# @openflare/workflows

Portable Workflows - run Cloudflare Workflows anywhere. This package provides a Workflow-compatible implementation for durable, multi-step workflows with retries and timeouts.

## Installation

```bash
npm install @openflare/workflows
```

## Basic Usage

```typescript
import { createWorkflow } from '@openflare/workflows';

// Create a workflow
const workflow = createWorkflow<{ userId: string }, { success: boolean }>();

// Define the workflow executor
workflow.setExecutor(async (params, step) => {
  // Step 1: Fetch user data
  const user = await step.do('fetch-user', async () => {
    return await fetchUser(params.userId);
  });

  // Step 2: Send welcome email
  await step.do('send-email', {
    retries: { limit: 3, delay: '1s', backoff: 'exponential' }
  }, async () => {
    await sendEmail(user.email, 'Welcome!');
  });

  // Step 3: Wait for verification
  await step.sleep('wait-for-verification', '24h');

  return { success: true };
});

// Create an instance
const instance = await workflow.create({
  id: 'welcome-user-123',
  params: { userId: '123' },
});

// Check status
const status = await instance.status();
console.log(status); // 'running' | 'complete' | 'errored'

// Get output when complete
const output = await instance.output();
```

## API Overview

### Workflow Class

- `setExecutor(fn)` - Set the workflow execution function
- `create(options?)` - Create a new workflow instance
- `get(id)` - Get an existing instance
- `getAllInstances()` - List all instances
- `getInstancesByStatus(status)` - Filter by status
- `getStats()` - Get workflow statistics

### WorkflowInstance Class

- `status()` - Get current status
- `pause()` - Pause execution
- `resume()` - Resume execution
- `terminate()` - Terminate the workflow
- `restart()` - Restart from beginning
- `output()` - Get the output (when complete)

### WorkflowStep Interface

- `do(name, callback)` - Execute a step
- `do(name, config, callback)` - Execute with retry/timeout config
- `sleep(name, duration)` - Sleep for a duration
- `sleepUntil(name, timestamp)` - Sleep until a timestamp

## Step Configuration

```typescript
interface StepConfig {
  retries?: {
    limit: number;           // Max retry attempts
    delay?: string | number; // Delay between retries
    backoff?: 'constant' | 'linear' | 'exponential';
  };
  timeout?: string | number; // Step timeout
}

// With retries
await step.do('api-call', {
  retries: {
    limit: 3,
    delay: '5s',
    backoff: 'exponential', // 5s, 10s, 20s
  }
}, async () => {
  return await callExternalApi();
});

// With timeout
await step.do('slow-operation', {
  timeout: '30s',
}, async () => {
  return await slowOperation();
});
```

## Duration Formats

Durations can be specified as numbers (milliseconds) or strings:

- `'100ms'` - 100 milliseconds
- `'5s'` - 5 seconds
- `'10m'` - 10 minutes
- `'2h'` - 2 hours

## Instance Lifecycle

```typescript
const instance = await workflow.create({ params: { orderId: '123' } });

// Check status
let status = await instance.status();
// 'queued' -> 'running' -> 'complete' | 'errored'

// Pause a running workflow
await instance.pause();
status = await instance.status(); // 'paused'

// Resume a paused workflow
await instance.resume();
status = await instance.status(); // 'running'

// Terminate a workflow
await instance.terminate();
status = await instance.status(); // 'terminated'

// Restart from the beginning
await instance.restart();
status = await instance.status(); // 'queued'
```

## Step Durability

Steps are cached - if a workflow is interrupted and resumed, completed steps are not re-executed:

```typescript
workflow.setExecutor(async (params, step) => {
  // If workflow crashes after this step completes,
  // it won't be re-executed on resume
  const data = await step.do('fetch-data', async () => {
    return await fetchExpensiveData();
  });

  // Execution continues from here
  await step.do('process-data', async () => {
    return await process(data);
  });
});
```

## Sleep Operations

```typescript
workflow.setExecutor(async (params, step) => {
  // Sleep for a duration
  await step.sleep('wait-before-retry', '5m');

  // Sleep until a specific time
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  await step.sleepUntil('wait-until-tomorrow', tomorrow);
});
```

## Workflow Statistics

```typescript
const stats = workflow.getStats();
console.log(stats);
// {
//   total: 100,
//   byStatus: {
//     queued: 5,
//     running: 10,
//     paused: 2,
//     complete: 80,
//     errored: 3,
//     terminated: 0,
//     unknown: 0,
//   }
// }

// Get instances by status
const running = workflow.getInstancesByStatus('running');
const errored = workflow.getInstancesByStatus('errored');
```

## Error Handling

```typescript
workflow.setExecutor(async (params, step) => {
  try {
    await step.do('risky-operation', async () => {
      throw new Error('Something went wrong');
    });
  } catch (error) {
    // Handle error, workflow continues
    await step.do('fallback', async () => {
      return await fallbackOperation();
    });
  }
});
```

## Documentation

For full documentation, visit [openflare.dev/docs/workflows](https://openflare.dev/docs/workflows).

## License

MIT
