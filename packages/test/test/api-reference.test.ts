import { describe, it, expect } from 'vitest'
import { readdirSync, existsSync, readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/**
 * Test suite for API reference documentation generation.
 *
 * This is a RED test suite - tests should initially FAIL to drive implementation:
 * 1. TypeDoc needs to be installed and configured
 * 2. JSDoc comments need to be added to exported types
 * 3. Public APIs need documentation
 *
 * Once the API documentation infrastructure is in place and all public APIs
 * are documented, these tests will pass (GREEN phase).
 */
describe('API Reference Documentation', () => {
  const packagesDir = resolve(__dirname, '../..')
  const rootDir = resolve(__dirname, '../../..')

  // Get all package directories that should have documentation
  const getDocumentablePackages = (): string[] => {
    const entries = readdirSync(packagesDir, { withFileTypes: true })
    return entries
      .filter(entry => entry.isDirectory())
      .map(entry => join(packagesDir, entry.name))
      .filter(dir => existsSync(join(dir, 'package.json')))
      .filter(dir => {
        // Exclude test package itself from documentation requirements
        const pkgJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'))
        return pkgJson.name !== '@openflare/test'
      })
  }

  const packageDirs = getDocumentablePackages()

  describe('TypeDoc Installation and Configuration', () => {
    it('should have typedoc installed as a dev dependency', () => {
      const rootPkgJsonPath = join(rootDir, 'package.json')
      expect(existsSync(rootPkgJsonPath), 'Root package.json should exist').toBe(true)

      const rootPkgJson = JSON.parse(readFileSync(rootPkgJsonPath, 'utf-8'))
      const hasTypedoc =
        rootPkgJson.devDependencies?.typedoc ||
        rootPkgJson.dependencies?.typedoc

      expect(hasTypedoc, 'typedoc should be installed in root package.json').toBeTruthy()
    })

    it('should have a typedoc configuration file', () => {
      const possibleConfigs = [
        'typedoc.json',
        'typedoc.config.js',
        'typedoc.config.cjs',
        'typedoc.config.mjs',
      ]

      const hasConfig = possibleConfigs.some(config =>
        existsSync(join(rootDir, config))
      )

      expect(
        hasConfig,
        `TypeDoc configuration file should exist at root level. Expected one of: ${possibleConfigs.join(', ')}`
      ).toBe(true)
    })

    it('should have an api-docs npm script in root package.json', () => {
      const rootPkgJsonPath = join(rootDir, 'package.json')
      const rootPkgJson = JSON.parse(readFileSync(rootPkgJsonPath, 'utf-8'))

      const hasDocsScript =
        rootPkgJson.scripts?.['docs:api'] ||
        rootPkgJson.scripts?.['api-docs'] ||
        rootPkgJson.scripts?.typedoc

      expect(
        hasDocsScript,
        'Root package.json should have a script for generating API docs (docs:api, api-docs, or typedoc)'
      ).toBeTruthy()
    })
  })

  describe('JSDoc Comments on Exported Types', () => {
    // Helper to check if a file has JSDoc comments for exports
    const checkJSDocForExports = (filePath: string): { hasAllDocs: boolean; undocumented: string[] } => {
      if (!existsSync(filePath)) {
        return { hasAllDocs: false, undocumented: ['File does not exist'] }
      }

      const content = readFileSync(filePath, 'utf-8')
      const undocumented: string[] = []

      // Match export statements (export const, export function, export class, export interface, export type)
      const exportPatterns = [
        // export const/let/var name
        /export\s+(?:const|let|var)\s+(\w+)/g,
        // export function name
        /export\s+function\s+(\w+)/g,
        // export class name
        /export\s+class\s+(\w+)/g,
        // export interface name
        /export\s+interface\s+(\w+)/g,
        // export type name (not re-exports like `export type { X }`)
        /export\s+type\s+(\w+)\s*=/g,
      ]

      for (const pattern of exportPatterns) {
        let match
        while ((match = pattern.exec(content)) !== null) {
          const exportName = match[1]
          const exportIndex = match.index

          // Check if there's a JSDoc comment before this export
          // Look backwards from the export position
          const beforeExport = content.substring(0, exportIndex)
          const lastJSDocEnd = beforeExport.lastIndexOf('*/')

          if (lastJSDocEnd === -1) {
            undocumented.push(exportName)
            continue
          }

          // Check if the JSDoc ends within 10 characters (accounting for whitespace/newlines)
          const textBetween = beforeExport.substring(lastJSDocEnd + 2)
          // Allow only whitespace between JSDoc and export
          if (textBetween.trim().length > 0) {
            undocumented.push(exportName)
          }
        }
      }

      return {
        hasAllDocs: undocumented.length === 0,
        undocumented,
      }
    }

    packageDirs.forEach(packageDir => {
      const packageName = packageDir.split('/').pop()
      const indexPath = join(packageDir, 'src', 'index.ts')

      it(`${packageName}/src/index.ts should have JSDoc comments for direct exports`, () => {
        if (!existsSync(indexPath)) {
          // Skip packages without src/index.ts
          return
        }

        const result = checkJSDocForExports(indexPath)

        if (result.undocumented.length > 0) {
          expect.fail(
            `Missing JSDoc comments for exports in ${packageName}/src/index.ts:\n` +
            result.undocumented.map(name => `  - ${name}`).join('\n')
          )
        }
      })
    })

    it('all packages should have documented exports (summary)', () => {
      const packageResults: { name: string; undocumented: string[] }[] = []

      for (const packageDir of packageDirs) {
        const packageName = packageDir.split('/').pop()!
        const indexPath = join(packageDir, 'src', 'index.ts')

        if (!existsSync(indexPath)) continue

        const result = checkJSDocForExports(indexPath)
        if (result.undocumented.length > 0) {
          packageResults.push({
            name: packageName,
            undocumented: result.undocumented,
          })
        }
      }

      if (packageResults.length > 0) {
        const message = packageResults
          .map(pkg => `${pkg.name}:\n${pkg.undocumented.map(e => `    - ${e}`).join('\n')}`)
          .join('\n')

        expect.fail(
          `The following packages have undocumented exports:\n${message}`
        )
      }
    })
  })

  describe('Module-Level Documentation', () => {
    // Each index.ts should have a module-level JSDoc comment at the top
    packageDirs.forEach(packageDir => {
      const packageName = packageDir.split('/').pop()
      const indexPath = join(packageDir, 'src', 'index.ts')

      it(`${packageName}/src/index.ts should have a module-level JSDoc comment`, () => {
        if (!existsSync(indexPath)) {
          return // Skip packages without src/index.ts
        }

        const content = readFileSync(indexPath, 'utf-8')

        // Check for a JSDoc comment at the start of the file
        // Should be within the first 500 characters (allowing for imports before it)
        const first500 = content.substring(0, 500)
        const hasModuleDoc = /\/\*\*[\s\S]*?\*\//.test(first500)

        expect(
          hasModuleDoc,
          `${packageName}/src/index.ts should have a module-level JSDoc comment at the top of the file`
        ).toBe(true)
      })
    })
  })

  describe('Generated API Documentation', () => {
    it('should have generated API documentation directory', () => {
      const possibleDirs = [
        join(rootDir, 'docs', 'api'),
        join(rootDir, 'api-docs'),
        join(rootDir, 'docs', 'api-reference'),
        join(rootDir, 'app', '(docs)', 'api'),
      ]

      const hasDocsDir = possibleDirs.some(dir => existsSync(dir))

      expect(
        hasDocsDir,
        `Generated API documentation directory should exist. Expected one of: ${possibleDirs.map(d => d.replace(rootDir, '')).join(', ')}`
      ).toBe(true)
    })

    it('should have API documentation for each published package', () => {
      const docsDir = join(rootDir, 'docs', 'api')

      if (!existsSync(docsDir)) {
        expect.fail('API docs directory does not exist at docs/api')
        return
      }

      const missingDocs: string[] = []

      for (const packageDir of packageDirs) {
        const packageName = packageDir.split('/').pop()!
        const pkgJson = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf-8'))

        // Only check packages that are meant to be published
        if (pkgJson.private) continue

        // Check if documentation exists for this package
        const possibleDocFiles = [
          join(docsDir, `${packageName}.md`),
          join(docsDir, `${packageName}.mdx`),
          join(docsDir, packageName, 'index.md'),
          join(docsDir, packageName, 'index.mdx'),
          join(docsDir, 'modules', `${packageName}.md`),
          join(docsDir, 'modules', `_openflare_${packageName}.md`),
        ]

        const hasDoc = possibleDocFiles.some(f => existsSync(f))
        if (!hasDoc) {
          missingDocs.push(packageName)
        }
      }

      if (missingDocs.length > 0) {
        expect.fail(
          `Missing API documentation for packages:\n` +
          missingDocs.map(name => `  - ${name}`).join('\n')
        )
      }
    })
  })

  describe('TypeDoc Validation', () => {
    it('should be able to parse the codebase without errors', () => {
      // Check if typedoc is available
      const typedocPath = join(rootDir, 'node_modules', '.bin', 'typedoc')
      if (!existsSync(typedocPath)) {
        expect.fail('TypeDoc is not installed. Run npm/pnpm install to add typedoc.')
        return
      }

      // Try to run typedoc in validation mode
      try {
        execSync('npx typedoc --validation.notExported --validation.notDocumented --emit none', {
          cwd: rootDir,
          encoding: 'utf-8',
          stdio: 'pipe',
        })
      } catch (error: any) {
        // If typedoc fails, the error output will contain the issues
        const stderr = error.stderr || ''
        const stdout = error.stdout || ''
        expect.fail(
          `TypeDoc validation failed:\n${stderr}\n${stdout}`
        )
      }
    })

    it('should not have undocumented exports flagged by typedoc', () => {
      const typedocPath = join(rootDir, 'node_modules', '.bin', 'typedoc')
      if (!existsSync(typedocPath)) {
        expect.fail('TypeDoc is not installed')
        return
      }

      try {
        execSync('npx typedoc --validation.notDocumented --emit none 2>&1', {
          cwd: rootDir,
          encoding: 'utf-8',
          stdio: 'pipe',
        })
      } catch (error: any) {
        const output = (error.stdout || '') + (error.stderr || '')
        if (output.includes('not documented')) {
          expect.fail(
            `TypeDoc found undocumented exports:\n${output}`
          )
        }
        // Other errors might be configuration issues, which is fine for RED phase
        throw error
      }
    })
  })

  describe('Public API Documentation Quality', () => {
    // Helper to extract JSDoc content
    const extractJSDocContent = (content: string, exportName: string): string | null => {
      // Find the export
      const exportMatch = new RegExp(`export\\s+(?:const|let|var|function|class|interface|type)\\s+${exportName}`).exec(content)
      if (!exportMatch) return null

      const beforeExport = content.substring(0, exportMatch.index)
      const jsdocMatch = /\/\*\*([\s\S]*?)\*\/\s*$/.exec(beforeExport)
      return jsdocMatch ? jsdocMatch[1] : null
    }

    // Check that main exported classes/functions have @example tags
    packageDirs.forEach(packageDir => {
      const packageName = packageDir.split('/').pop()
      const indexPath = join(packageDir, 'src', 'index.ts')

      it(`${packageName} main exports should have @example tags in JSDoc`, () => {
        if (!existsSync(indexPath)) return

        const content = readFileSync(indexPath, 'utf-8')

        // Find main class/function exports (not types or interfaces)
        const mainExports: string[] = []
        const patterns = [
          /export\s+class\s+(\w+)/g,
          /export\s+function\s+(\w+)/g,
          /export\s+const\s+(\w+)\s*=/g,
        ]

        for (const pattern of patterns) {
          let match
          while ((match = pattern.exec(content)) !== null) {
            mainExports.push(match[1])
          }
        }

        const exportsWithoutExamples: string[] = []

        for (const exportName of mainExports) {
          const jsdoc = extractJSDocContent(content, exportName)
          if (jsdoc && !jsdoc.includes('@example')) {
            exportsWithoutExamples.push(exportName)
          }
        }

        if (exportsWithoutExamples.length > 0) {
          expect.fail(
            `Main exports in ${packageName}/src/index.ts are missing @example tags:\n` +
            exportsWithoutExamples.map(name => `  - ${name}`).join('\n')
          )
        }
      })
    })

    // Check that exported types have @description or meaningful content
    packageDirs.forEach(packageDir => {
      const packageName = packageDir.split('/').pop()
      const indexPath = join(packageDir, 'src', 'index.ts')

      it(`${packageName} exported types should have meaningful JSDoc descriptions`, () => {
        if (!existsSync(indexPath)) return

        const content = readFileSync(indexPath, 'utf-8')

        // Find exported types and interfaces
        const typeExports: string[] = []
        const patterns = [
          /export\s+interface\s+(\w+)/g,
          /export\s+type\s+(\w+)\s*=/g,
        ]

        for (const pattern of patterns) {
          let match
          while ((match = pattern.exec(content)) !== null) {
            typeExports.push(match[1])
          }
        }

        const underdocumentedTypes: string[] = []

        for (const typeName of typeExports) {
          const jsdoc = extractJSDocContent(content, typeName)
          // JSDoc should have more than just the tags - it should have description content
          if (jsdoc) {
            // Remove all @ tags and see if there's meaningful text left
            const withoutTags = jsdoc.replace(/@\w+[^\n]*/g, '').replace(/\*/g, '').trim()
            if (withoutTags.length < 10) {
              underdocumentedTypes.push(typeName)
            }
          }
        }

        if (underdocumentedTypes.length > 0) {
          expect.fail(
            `Types in ${packageName}/src/index.ts have insufficient JSDoc descriptions:\n` +
            underdocumentedTypes.map(name => `  - ${name}`).join('\n')
          )
        }
      })
    })
  })
})
