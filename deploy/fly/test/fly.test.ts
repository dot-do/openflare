import { describe, it, expect, beforeAll } from 'vitest'
import { readFile, access } from 'fs/promises'
import { constants } from 'fs'
import { execSync } from 'child_process'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { parse as parseToml } from '@iarna/toml'

const __dirname = dirname(fileURLToPath(import.meta.url))
const flyDir = join(__dirname, '..')
const flyTomlPath = join(flyDir, 'fly.toml')
const dockerfilePath = join(flyDir, 'Dockerfile')

interface FlyConfig {
  app: string
  primary_region: string
  build?: Record<string, unknown>
  env?: Record<string, string>
  http_service?: {
    internal_port: number
    force_https: boolean
    auto_stop_machines?: string
    auto_start_machines?: boolean
    min_machines_running?: number
    processes?: string[]
    concurrency?: {
      type: string
      hard_limit: number
      soft_limit: number
    }
    http_options?: Record<string, unknown>
  }
  vm?: Array<{
    size: string
    memory: string
    cpu_kind?: string
    cpus?: number
  }>
  checks?: Record<string, {
    grace_period?: string
    interval?: string
    method?: string
    path?: string
    timeout?: string
    type?: string
  }>
  metrics?: {
    port: number
    path: string
  }
  experimental?: Record<string, unknown>
  deploy?: {
    release_command?: string
    strategy?: string
  }
}

describe('fly.io Deployment Configuration', () => {
  let flyConfig: FlyConfig

  beforeAll(async () => {
    await access(flyTomlPath, constants.R_OK)
    const content = await readFile(flyTomlPath, 'utf-8')
    flyConfig = parseToml(content) as unknown as FlyConfig
  })

  describe('fly.toml Structure', () => {
    it('should have valid fly.toml file', async () => {
      await access(flyTomlPath, constants.R_OK)
    })

    it('should have app name defined', () => {
      expect(flyConfig.app).toBeDefined()
      expect(typeof flyConfig.app).toBe('string')
      expect(flyConfig.app.length).toBeGreaterThan(0)
    })

    it('should have primary region defined', () => {
      expect(flyConfig.primary_region).toBeDefined()
      // Valid fly.io region codes are 3 letters
      expect(flyConfig.primary_region).toMatch(/^[a-z]{3}$/)
    })

    it('should have build configuration', () => {
      expect(flyConfig.build).toBeDefined()
    })
  })

  describe('HTTP Service Configuration', () => {
    it('should have http_service defined', () => {
      expect(flyConfig.http_service).toBeDefined()
    })

    it('should have internal port configured', () => {
      expect(flyConfig.http_service?.internal_port).toBeDefined()
      expect(typeof flyConfig.http_service?.internal_port).toBe('number')
    })

    it('should force HTTPS', () => {
      expect(flyConfig.http_service?.force_https).toBe(true)
    })

    it('should have auto-scaling configuration', () => {
      const httpService = flyConfig.http_service
      expect(httpService?.auto_start_machines).toBeDefined()
      expect(httpService?.min_machines_running).toBeDefined()
    })

    it('should have concurrency limits configured', () => {
      const concurrency = flyConfig.http_service?.concurrency
      expect(concurrency).toBeDefined()
      expect(concurrency?.hard_limit).toBeDefined()
      expect(concurrency?.soft_limit).toBeDefined()
      expect(concurrency?.hard_limit).toBeGreaterThan(concurrency?.soft_limit || 0)
    })
  })

  describe('Environment Variable Handling', () => {
    it('should have env section', () => {
      expect(flyConfig.env).toBeDefined()
    })

    it('should set NODE_ENV to production', () => {
      expect(flyConfig.env?.NODE_ENV).toBe('production')
    })

    it('should have PORT configured', () => {
      expect(flyConfig.env?.PORT).toBeDefined()
    })

    it('should not contain secrets in fly.toml', () => {
      const envStr = JSON.stringify(flyConfig.env || {})

      const secretPatterns = [
        /TOKEN/i,
        /SECRET/i,
        /PASSWORD/i,
        /API_KEY/i,
      ]

      // These should be set via `fly secrets set`, not in fly.toml
      for (const pattern of secretPatterns) {
        if (envStr.match(pattern)) {
          const value = flyConfig.env?.[envStr.match(pattern)?.[0] || '']
          // Value should be empty or a placeholder
          expect(value || '').not.toMatch(/^[A-Za-z0-9]{16,}$/)
        }
      }
    })
  })

  describe('Health Check Configuration', () => {
    it('should have health checks configured', () => {
      expect(flyConfig.checks).toBeDefined()
    })

    it('should have HTTP health check', () => {
      const checks = flyConfig.checks
      const healthCheck = checks?.health || Object.values(checks || {})[0]

      expect(healthCheck).toBeDefined()
      expect(healthCheck?.type).toBe('http')
      expect(healthCheck?.path).toBeDefined()
      expect(healthCheck?.method).toBe('GET')
    })

    it('should have reasonable health check intervals', () => {
      const checks = flyConfig.checks
      const healthCheck = checks?.health || Object.values(checks || {})[0]

      if (healthCheck) {
        const interval = parseInt(healthCheck.interval || '30s')
        const timeout = parseInt(healthCheck.timeout || '5s')

        expect(interval).toBeGreaterThanOrEqual(10)
        expect(interval).toBeLessThanOrEqual(120)
        expect(timeout).toBeGreaterThanOrEqual(1)
        expect(timeout).toBeLessThanOrEqual(30)
      }
    })

    it('should have grace period configured', () => {
      const checks = flyConfig.checks
      const healthCheck = checks?.health || Object.values(checks || {})[0]

      expect(healthCheck?.grace_period).toBeDefined()
    })
  })

  describe('VM Configuration', () => {
    it('should have VM configuration', () => {
      expect(flyConfig.vm).toBeDefined()
      expect(flyConfig.vm?.length).toBeGreaterThan(0)
    })

    it('should specify memory allocation', () => {
      const vm = flyConfig.vm?.[0]
      expect(vm?.memory).toBeDefined()
    })

    it('should specify VM size', () => {
      const vm = flyConfig.vm?.[0]
      expect(vm?.size).toBeDefined()
    })
  })

  describe('Deployment Strategy', () => {
    it('should have deploy configuration', () => {
      expect(flyConfig.deploy).toBeDefined()
    })

    it('should use rolling deployment strategy', () => {
      expect(flyConfig.deploy?.strategy).toBe('rolling')
    })

    it('should have release command for migrations', () => {
      expect(flyConfig.deploy?.release_command).toBeDefined()
    })
  })

  describe('Dockerfile Validation', () => {
    let dockerfileContent: string

    beforeAll(async () => {
      await access(dockerfilePath, constants.R_OK)
      dockerfileContent = await readFile(dockerfilePath, 'utf-8')
    })

    it('should have Dockerfile for fly.io', async () => {
      expect(dockerfileContent).toBeDefined()
      expect(dockerfileContent.length).toBeGreaterThan(0)
    })

    it('should expose the same port as fly.toml', () => {
      const port = flyConfig.http_service?.internal_port || flyConfig.env?.PORT
      if (port) {
        expect(dockerfileContent).toMatch(new RegExp(`EXPOSE\\s+${port}`))
      }
    })

    it('should match fly.toml build configuration', () => {
      const buildConfig = flyConfig.build
      if (buildConfig?.dockerfile) {
        // Verify the referenced Dockerfile exists
        expect(buildConfig.dockerfile).toBe('Dockerfile')
      }
    })
  })

  describe('Metrics Configuration', () => {
    it('should have metrics endpoint configured', () => {
      expect(flyConfig.metrics).toBeDefined()
    })

    it('should expose metrics on a separate port', () => {
      const metricsPort = flyConfig.metrics?.port
      const appPort = flyConfig.http_service?.internal_port

      expect(metricsPort).toBeDefined()
      expect(metricsPort).not.toBe(appPort)
    })

    it('should have metrics path configured', () => {
      expect(flyConfig.metrics?.path).toBeDefined()
      expect(flyConfig.metrics?.path).toMatch(/^\//)
    })
  })

  describe('Security Configuration', () => {
    it('should have auto_rollback enabled', () => {
      expect(flyConfig.experimental?.auto_rollback).toBe(true)
    })

    it('should not allow additional public ports', () => {
      const allowedPorts = flyConfig.experimental?.allowed_public_ports as unknown[]
      expect(allowedPorts).toBeDefined()
      expect(allowedPorts.length).toBe(0)
    })
  })

  describe('fly CLI Validation', () => {
    let isFlyAvailable = false

    beforeAll(() => {
      try {
        execSync('which fly', { stdio: 'pipe' })
        isFlyAvailable = true
      } catch {
        isFlyAvailable = false
      }
    })

    it('should validate fly.toml with fly config validate', () => {
      if (!isFlyAvailable) {
        console.log('Skipping fly config validate - fly CLI not installed')
        return
      }

      try {
        execSync(`cd ${flyDir} && fly config validate`, {
          stdio: 'pipe'
        })
      } catch (error) {
        // fly config validate may require authentication, skip if that's the case
        const message = (error as Error).message
        if (message.includes('not logged in') || message.includes('authentication')) {
          console.log('Skipping fly config validate - not authenticated')
          return
        }
        throw error
      }
    })
  })
})
