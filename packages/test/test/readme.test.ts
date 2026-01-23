import { describe, it, expect } from 'vitest'
import { readdirSync, existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/**
 * Test that verifies each package in the monorepo has a README.md file.
 *
 * This is a RED test - it should initially FAIL to prove the need for README files
 * in each package. Once README files are added to all packages, this test will pass.
 */
describe('Package README files', () => {
  // Navigate from packages/test/test/ to packages/
  const packagesDir = resolve(__dirname, '../..')

  // Get all package directories (directories with package.json)
  const getPackageDirectories = (): string[] => {
    const entries = readdirSync(packagesDir, { withFileTypes: true })
    return entries
      .filter(entry => entry.isDirectory())
      .map(entry => join(packagesDir, entry.name))
      .filter(dir => existsSync(join(dir, 'package.json')))
  }

  const packageDirs = getPackageDirectories()

  it('should find packages in the monorepo', () => {
    expect(packageDirs.length).toBeGreaterThan(0)
  })

  describe('README.md existence', () => {
    packageDirs.forEach(packageDir => {
      const packageName = packageDir.split('/').pop()

      it(`${packageName} should have a README.md file`, () => {
        const readmePath = join(packageDir, 'README.md')
        expect(existsSync(readmePath), `Missing README.md in packages/${packageName}`).toBe(true)
      })
    })
  })

  describe('README.md content', () => {
    packageDirs.forEach(packageDir => {
      const packageName = packageDir.split('/').pop()
      const readmePath = join(packageDir, 'README.md')

      it(`${packageName} README.md should have non-empty content`, () => {
        // Skip if README doesn't exist (covered by existence test)
        if (!existsSync(readmePath)) {
          expect.fail(`README.md does not exist in packages/${packageName}`)
          return
        }

        const content = readFileSync(readmePath, 'utf-8').trim()
        expect(content.length, `README.md in packages/${packageName} is empty`).toBeGreaterThan(0)
      })
    })
  })

  it('all packages should have README.md files (summary)', () => {
    const missingReadmes = packageDirs.filter(dir => {
      const readmePath = join(dir, 'README.md')
      return !existsSync(readmePath)
    })

    if (missingReadmes.length > 0) {
      const missingNames = missingReadmes.map(dir => dir.split('/').pop())
      expect.fail(
        `The following packages are missing README.md files:\n` +
        missingNames.map(name => `  - packages/${name}`).join('\n')
      )
    }
  })
})
