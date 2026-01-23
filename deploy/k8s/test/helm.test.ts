import { describe, it, expect, beforeAll } from 'vitest'
import { readFile, access, readdir } from 'fs/promises'
import { constants } from 'fs'
import { execSync } from 'child_process'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { parse as parseYaml } from 'yaml'

const __dirname = dirname(fileURLToPath(import.meta.url))
const helmDir = join(__dirname, '..', 'helm')
const chartPath = join(helmDir, 'Chart.yaml')
const valuesPath = join(helmDir, 'values.yaml')
const templatesDir = join(helmDir, 'templates')

describe('Kubernetes Helm Chart', () => {
  describe('Chart Structure', () => {
    it('should have Chart.yaml', async () => {
      await access(chartPath, constants.R_OK)
    })

    it('should have values.yaml', async () => {
      await access(valuesPath, constants.R_OK)
    })

    it('should have templates directory', async () => {
      await access(templatesDir, constants.R_OK)
    })

    it('should have required template files', async () => {
      const files = await readdir(templatesDir)
      const requiredTemplates = [
        'deployment.yaml',
        'service.yaml',
        'configmap.yaml',
      ]

      for (const template of requiredTemplates) {
        expect(files).toContain(template)
      }
    })
  })

  describe('Chart.yaml Validation', () => {
    let chartContent: Record<string, unknown>

    beforeAll(async () => {
      const content = await readFile(chartPath, 'utf-8')
      chartContent = parseYaml(content)
    })

    it('should have valid apiVersion', () => {
      expect(chartContent.apiVersion).toBe('v2')
    })

    it('should have name field', () => {
      expect(chartContent.name).toBe('openflare')
    })

    it('should have version field', () => {
      expect(chartContent.version).toMatch(/^\d+\.\d+\.\d+/)
    })

    it('should have description', () => {
      expect(chartContent.description).toBeDefined()
      expect(typeof chartContent.description).toBe('string')
    })

    it('should have type set to application', () => {
      expect(chartContent.type).toBe('application')
    })

    it('should have appVersion field', () => {
      expect(chartContent.appVersion).toBeDefined()
    })
  })

  describe('values.yaml Validation', () => {
    let valuesContent: Record<string, unknown>

    beforeAll(async () => {
      const content = await readFile(valuesPath, 'utf-8')
      valuesContent = parseYaml(content)
    })

    it('should have replicaCount', () => {
      expect(valuesContent.replicaCount).toBeDefined()
      expect(typeof valuesContent.replicaCount).toBe('number')
    })

    it('should have image configuration', () => {
      const image = valuesContent.image as Record<string, unknown>
      expect(image).toBeDefined()
      expect(image.repository).toBeDefined()
      expect(image.pullPolicy).toBeDefined()
      expect(image.tag).toBeDefined()
    })

    it('should have service configuration', () => {
      const service = valuesContent.service as Record<string, unknown>
      expect(service).toBeDefined()
      expect(service.type).toBeDefined()
      expect(service.port).toBeDefined()
    })

    it('should have resources configuration', () => {
      const resources = valuesContent.resources as Record<string, unknown>
      expect(resources).toBeDefined()
      expect(resources.limits).toBeDefined()
      expect(resources.requests).toBeDefined()
    })

    it('should have health check probes configured', () => {
      expect(valuesContent.livenessProbe).toBeDefined()
      expect(valuesContent.readinessProbe).toBeDefined()
    })

    it('should have environment variables section', () => {
      expect(valuesContent.env).toBeDefined()
    })
  })

  describe('Template Rendering', () => {
    let isHelmAvailable = false

    beforeAll(() => {
      try {
        execSync('which helm', { stdio: 'pipe' })
        isHelmAvailable = true
      } catch {
        isHelmAvailable = false
      }
    })

    it('should render valid YAML with helm template', () => {
      if (!isHelmAvailable) {
        console.log('Skipping helm template test - helm not installed')
        return
      }

      const result = execSync(`helm template openflare ${helmDir}`, {
        encoding: 'utf-8'
      })

      // Should not be empty
      expect(result.length).toBeGreaterThan(0)

      // Should be valid YAML (parseable)
      const docs = result.split('---').filter(d => d.trim())
      for (const doc of docs) {
        expect(() => parseYaml(doc)).not.toThrow()
      }
    })

    it('should render deployment with correct structure', () => {
      if (!isHelmAvailable) {
        console.log('Skipping helm template test - helm not installed')
        return
      }

      const result = execSync(`helm template openflare ${helmDir}`, {
        encoding: 'utf-8'
      })

      const docs = result.split('---').filter(d => d.trim())
      const deployment = docs.map(d => parseYaml(d)).find(
        (d: any) => d?.kind === 'Deployment'
      )

      expect(deployment).toBeDefined()
      expect(deployment.apiVersion).toMatch(/apps\/v1/)
      expect(deployment.spec.template.spec.containers).toBeDefined()
      expect(deployment.spec.template.spec.containers.length).toBeGreaterThan(0)
    })

    it('should render service with correct port', () => {
      if (!isHelmAvailable) {
        console.log('Skipping helm template test - helm not installed')
        return
      }

      const result = execSync(`helm template openflare ${helmDir}`, {
        encoding: 'utf-8'
      })

      const docs = result.split('---').filter(d => d.trim())
      const service = docs.map(d => parseYaml(d)).find(
        (d: any) => d?.kind === 'Service'
      )

      expect(service).toBeDefined()
      expect(service.spec.ports).toBeDefined()
      expect(service.spec.ports.length).toBeGreaterThan(0)
    })

    it('should pass helm lint', () => {
      if (!isHelmAvailable) {
        console.log('Skipping helm lint test - helm not installed')
        return
      }

      expect(() => {
        execSync(`helm lint ${helmDir}`, { stdio: 'pipe' })
      }).not.toThrow()
    })
  })

  describe('Health Check Configuration', () => {
    let valuesContent: Record<string, unknown>

    beforeAll(async () => {
      const content = await readFile(valuesPath, 'utf-8')
      valuesContent = parseYaml(content)
    })

    it('should configure liveness probe', () => {
      const probe = valuesContent.livenessProbe as Record<string, unknown>
      expect(probe).toBeDefined()
      expect(probe.httpGet || probe.exec || probe.tcpSocket).toBeDefined()
    })

    it('should configure readiness probe', () => {
      const probe = valuesContent.readinessProbe as Record<string, unknown>
      expect(probe).toBeDefined()
      expect(probe.httpGet || probe.exec || probe.tcpSocket).toBeDefined()
    })

    it('should have reasonable probe intervals', () => {
      const livenessProbe = valuesContent.livenessProbe as Record<string, unknown>
      const readinessProbe = valuesContent.readinessProbe as Record<string, unknown>

      if (livenessProbe) {
        expect(livenessProbe.initialDelaySeconds).toBeDefined()
        expect(livenessProbe.periodSeconds).toBeDefined()
      }

      if (readinessProbe) {
        expect(readinessProbe.initialDelaySeconds).toBeDefined()
        expect(readinessProbe.periodSeconds).toBeDefined()
      }
    })
  })

  describe('Environment Variable Handling', () => {
    let valuesContent: Record<string, unknown>

    beforeAll(async () => {
      const content = await readFile(valuesPath, 'utf-8')
      valuesContent = parseYaml(content)
    })

    it('should support environment variables', () => {
      expect(valuesContent.env).toBeDefined()
    })

    it('should support secrets via secretRef', () => {
      expect(valuesContent.envFrom || valuesContent.secrets).toBeDefined()
    })

    it('should not have hardcoded secrets in values', () => {
      const valuesStr = JSON.stringify(valuesContent)

      const secretPatterns = [
        /"password"\s*:\s*"[^"]+"/i,
        /"token"\s*:\s*"[A-Za-z0-9]{16,}"/i,
        /"apiKey"\s*:\s*"[^"]+"/i,
      ]

      for (const pattern of secretPatterns) {
        expect(valuesStr).not.toMatch(pattern)
      }
    })
  })

  describe('Security Configuration', () => {
    let valuesContent: Record<string, unknown>

    beforeAll(async () => {
      const content = await readFile(valuesPath, 'utf-8')
      valuesContent = parseYaml(content)
    })

    it('should have securityContext configuration', () => {
      expect(
        valuesContent.securityContext ||
        valuesContent.podSecurityContext
      ).toBeDefined()
    })

    it('should configure resource limits', () => {
      const resources = valuesContent.resources as Record<string, unknown>
      expect(resources?.limits).toBeDefined()

      const limits = resources?.limits as Record<string, unknown>
      expect(limits?.memory).toBeDefined()
      expect(limits?.cpu).toBeDefined()
    })

    it('should have service account configuration', () => {
      expect(valuesContent.serviceAccount).toBeDefined()
    })
  })

  describe('Horizontal Pod Autoscaling', () => {
    let valuesContent: Record<string, unknown>

    beforeAll(async () => {
      const content = await readFile(valuesPath, 'utf-8')
      valuesContent = parseYaml(content)
    })

    it('should have autoscaling configuration', () => {
      expect(valuesContent.autoscaling).toBeDefined()
    })

    it('should configure min and max replicas', () => {
      const autoscaling = valuesContent.autoscaling as Record<string, unknown>
      if (autoscaling?.enabled) {
        expect(autoscaling.minReplicas).toBeDefined()
        expect(autoscaling.maxReplicas).toBeDefined()
        expect((autoscaling.maxReplicas as number)).toBeGreaterThanOrEqual(
          autoscaling.minReplicas as number
        )
      }
    })
  })
})
