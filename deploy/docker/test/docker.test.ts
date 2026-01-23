import { describe, it, expect, beforeAll } from 'vitest'
import { readFile, access } from 'fs/promises'
import { constants } from 'fs'
import { execSync } from 'child_process'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const dockerDir = join(__dirname, '..')
const dockerfilePath = join(dockerDir, 'Dockerfile')

let dockerfileContent: string

describe('Docker Deployment Configuration', () => {
  beforeAll(async () => {
    // Verify Dockerfile exists
    await access(dockerfilePath, constants.R_OK)
    dockerfileContent = await readFile(dockerfilePath, 'utf-8')
  })

  describe('Dockerfile', () => {
    it('should have a valid Dockerfile', async () => {
      expect(dockerfileContent).toBeDefined()
      expect(dockerfileContent.length).toBeGreaterThan(0)
    })

    it('should use a Node.js base image', () => {
      expect(dockerfileContent).toMatch(/FROM\s+node:/)
    })

    it('should use multi-stage build for smaller image size', () => {
      const fromStatements = dockerfileContent.match(/^FROM\s+/gm)
      expect(fromStatements?.length).toBeGreaterThanOrEqual(2)
    })

    it('should set working directory', () => {
      expect(dockerfileContent).toMatch(/WORKDIR\s+\//)
    })

    it('should copy package files before source for layer caching', () => {
      const packageCopyIndex = dockerfileContent.indexOf('COPY package')
      const sourceCopyIndex = dockerfileContent.lastIndexOf('COPY .')
      expect(packageCopyIndex).toBeLessThan(sourceCopyIndex)
    })

    it('should expose the correct port', () => {
      expect(dockerfileContent).toMatch(/EXPOSE\s+\d+/)
    })

    it('should have a health check instruction', () => {
      expect(dockerfileContent).toMatch(/HEALTHCHECK/)
    })

    it('should run as non-root user for security', () => {
      expect(dockerfileContent).toMatch(/USER\s+(?!root)\w+/)
    })

    it('should have CMD or ENTRYPOINT defined', () => {
      expect(dockerfileContent).toMatch(/(?:CMD|ENTRYPOINT)\s+/)
    })
  })

  describe('Docker Build Validation', () => {
    it('should pass Dockerfile linting with hadolint', async () => {
      // Check if hadolint is available
      try {
        execSync('which hadolint', { stdio: 'pipe' })
        const result = execSync(`hadolint ${dockerfilePath}`, {
          encoding: 'utf-8',
          stdio: 'pipe'
        })
        // No output means no linting errors
        expect(result).toBe('')
      } catch (error) {
        // Skip if hadolint is not installed
        if ((error as Error).message.includes('which hadolint')) {
          console.log('Skipping hadolint check - hadolint not installed')
          return
        }
        throw error
      }
    })

    it('should have valid Docker syntax', () => {
      // Use docker build --check if available (Docker BuildKit)
      try {
        execSync(`docker build --check -f ${dockerfilePath} ${dockerDir}`, {
          stdio: 'pipe'
        })
      } catch (error) {
        // Fall back to basic syntax check if --check not available
        // Basic validation: no empty FROM, valid instruction names
        const lines = dockerfileContent.split('\n').filter(l =>
          l.trim() && !l.trim().startsWith('#')
        )

        const validInstructions = [
          'FROM', 'RUN', 'CMD', 'LABEL', 'EXPOSE', 'ENV', 'ADD', 'COPY',
          'ENTRYPOINT', 'VOLUME', 'USER', 'WORKDIR', 'ARG', 'ONBUILD',
          'STOPSIGNAL', 'HEALTHCHECK', 'SHELL'
        ]

        for (const line of lines) {
          const instruction = line.split(/\s+/)[0].toUpperCase()
          if (!validInstructions.includes(instruction)) {
            throw new Error(`Invalid Dockerfile instruction: ${instruction}`)
          }
        }
      }
    })
  })

  describe('Environment Variable Handling', () => {
    it('should define required environment variables', () => {
      const requiredEnvVars = [
        'NODE_ENV',
        'PORT',
      ]

      for (const envVar of requiredEnvVars) {
        expect(dockerfileContent).toMatch(new RegExp(`ENV\\s+${envVar}|ARG\\s+${envVar}`))
      }
    })

    it('should not contain hardcoded secrets', () => {
      const secretPatterns = [
        /API_KEY\s*=\s*["'][^"']+["']/i,
        /SECRET\s*=\s*["'][^"']+["']/i,
        /PASSWORD\s*=\s*["'][^"']+["']/i,
        /TOKEN\s*=\s*["'][A-Za-z0-9]+["']/i,
      ]

      for (const pattern of secretPatterns) {
        expect(dockerfileContent).not.toMatch(pattern)
      }
    })

    it('should support build-time configuration via ARG', () => {
      // ARG should be available for customizing build (e.g., NODE_VERSION)
      expect(dockerfileContent).toMatch(/ARG\s+\w+/)
    })
  })

  describe('Health Check Endpoint', () => {
    it('should configure health check with reasonable intervals', () => {
      const healthcheckMatch = dockerfileContent.match(
        /HEALTHCHECK\s+(?:--interval=(\d+)s?\s*)?(?:--timeout=(\d+)s?\s*)?(?:--retries=(\d+)\s*)?/
      )

      expect(healthcheckMatch).toBeTruthy()

      if (healthcheckMatch) {
        const interval = healthcheckMatch[1] ? parseInt(healthcheckMatch[1]) : 30
        const timeout = healthcheckMatch[2] ? parseInt(healthcheckMatch[2]) : 30
        const retries = healthcheckMatch[3] ? parseInt(healthcheckMatch[3]) : 3

        expect(interval).toBeGreaterThanOrEqual(5)
        expect(interval).toBeLessThanOrEqual(60)
        expect(timeout).toBeGreaterThanOrEqual(3)
        expect(timeout).toBeLessThanOrEqual(30)
        expect(retries).toBeGreaterThanOrEqual(1)
        expect(retries).toBeLessThanOrEqual(5)
      }
    })

    it('should use curl or wget for health check', () => {
      expect(dockerfileContent).toMatch(/HEALTHCHECK.*(?:curl|wget).*(?:\/health|\/healthz|\/ready)/)
    })
  })

  describe('Security Best Practices', () => {
    it('should pin base image version', () => {
      // Should not use :latest tag
      expect(dockerfileContent).not.toMatch(/FROM\s+\w+:latest/)
      // Should use specific version
      expect(dockerfileContent).toMatch(/FROM\s+node:\d+/)
    })

    it('should use slim or alpine base image', () => {
      expect(dockerfileContent).toMatch(/FROM\s+node:[\w.-]+-(?:slim|alpine)/)
    })

    it('should clean up package manager cache', () => {
      expect(dockerfileContent).toMatch(/(?:npm cache clean|rm -rf.*node_modules|--production)/)
    })

    it('should set NODE_ENV to production', () => {
      expect(dockerfileContent).toMatch(/ENV\s+NODE_ENV\s*=?\s*production/)
    })
  })
})
