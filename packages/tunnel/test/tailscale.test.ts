import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TailscaleTunnel, tailscaleProvider, type TailscaleConfig } from '../src/tailscale.js';
import type { TunnelConnection } from '../src/types.js';

// Factory function for creating mock process with error handling
interface MockProcessOptions {
  stderrMessage?: string;
  stdoutMessage?: string;
  exitCode?: number;
  exitDelay?: number;
}

function createMockProcess(options: MockProcessOptions = {}) {
  const {
    stderrMessage,
    stdoutMessage,
    exitCode = 1,
    exitDelay = 10,
  } = options;

  return {
    stdout: {
      on: vi.fn((event, callback) => {
        if (event === 'data' && stdoutMessage) {
          callback(Buffer.from(stdoutMessage));
        }
      }),
    },
    stderr: {
      on: vi.fn((event, callback) => {
        if (event === 'data' && stderrMessage) {
          callback(Buffer.from(stderrMessage));
        }
      }),
    },
    on: vi.fn((event, callback) => {
      if (event === 'exit') {
        setTimeout(() => callback(exitCode, null), exitDelay);
      }
    }),
    kill: vi.fn(),
  };
}

// Mock child_process for process spawning tests
vi.mock('child_process', () => ({
  spawn: vi.fn(),
  exec: vi.fn(),
  execSync: vi.fn(),
}));

describe('TailscaleTunnel', () => {
  let tunnel: TailscaleTunnel;

  beforeEach(() => {
    tunnel = new TailscaleTunnel({ port: 8787 });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should create a tunnel with the specified port', () => {
      const tunnel = new TailscaleTunnel({ port: 3000 });
      expect(tunnel).toBeInstanceOf(TailscaleTunnel);
    });

    it('should accept optional funnel configuration (public access)', () => {
      const config: TailscaleConfig = {
        port: 8787,
        funnel: true,
      };
      const tunnel = new TailscaleTunnel(config);
      expect(tunnel).toBeInstanceOf(TailscaleTunnel);
    });

    it('should accept optional allowLan configuration', () => {
      const config: TailscaleConfig = {
        port: 8787,
        allowLan: true,
      };
      const tunnel = new TailscaleTunnel(config);
      expect(tunnel).toBeInstanceOf(TailscaleTunnel);
    });

    it('should default to funnel mode for public access', () => {
      const config: TailscaleConfig = {
        port: 8787,
      };
      const tunnel = new TailscaleTunnel(config);
      expect(tunnel).toBeInstanceOf(TailscaleTunnel);
    });
  });

  describe('connect()', () => {
    it('should establish a tunnel connection and return connection info', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://myhost.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      const connection = await tunnel.connect();

      expect(connection).toBeDefined();
      expect(connection.url).toBeDefined();
      expect(connection.url).toMatch(/^https:\/\/.+\.ts\.net(:\d+)?$/);
      expect(connection.connected).toBe(true);
    });

    it('should use tailscale funnel command for public access', async () => {
      const config: TailscaleConfig = { port: 8787, funnel: true };
      const tunnel = new TailscaleTunnel(config);
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://machine.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      await tunnel.connect();

      expect(spawn).toHaveBeenCalledWith(
        'tailscale',
        expect.arrayContaining(['funnel', '8787']),
        expect.any(Object)
      );
    });

    it('should use tailscale serve command for tailnet-only access', async () => {
      const config: TailscaleConfig = { port: 8787, funnel: false };
      const tunnel = new TailscaleTunnel(config);
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://machine.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      await tunnel.connect();

      expect(spawn).toHaveBeenCalledWith(
        'tailscale',
        expect.arrayContaining(['serve', '8787']),
        expect.any(Object)
      );
    });

    it('should throw error if tailscale binary is not found', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        const error = new Error('spawn tailscale ENOENT') as NodeJS.ErrnoException;
        error.code = 'ENOENT';
        throw error;
      });

      await expect(tunnel.connect()).rejects.toThrow(/tailscale.*not found|ENOENT/i);
    });

    it('should throw error if not logged into tailscale', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return createMockProcess({
          stderrMessage: 'not logged in',
        }) as any;
      });

      await expect(tunnel.connect()).rejects.toThrow(/not logged in|authenticate/i);
    });

    it('should throw error if funnel is not enabled on tailnet', async () => {
      const config: TailscaleConfig = { port: 8787, funnel: true };
      const tunnel = new TailscaleTunnel(config);
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return createMockProcess({
          stderrMessage: 'Funnel not available; HTTPS must be enabled',
        }) as any;
      });

      await expect(tunnel.connect()).rejects.toThrow(/funnel.*not.*enabled|HTTPS.*enabled/i);
    });

    it('should parse URL from tailscale output', async () => {
      const expectedUrl = 'https://myhost.tail12345.ts.net';
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from(`Available on the internet:\n\n${expectedUrl}:8787/\n`));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      const connection = await tunnel.connect();
      expect(connection.url).toContain('ts.net');
    });

    it('should handle connection timeout', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      const slowTunnel = new TailscaleTunnel({ port: 8787 });
      await expect(slowTunnel.connect()).rejects.toThrow(/timeout/i);
    }, 15000);
  });

  describe('getUrl()', () => {
    it('should return the tunnel URL after connection', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://myhost.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      await tunnel.connect();
      const url = await tunnel.getUrl();

      expect(url).toBeDefined();
      expect(url).toMatch(/^https:\/\//);
    });

    it('should throw error if called before connect()', async () => {
      await expect(tunnel.getUrl()).rejects.toThrow(/not connected/i);
    });

    it('should return consistent URL across multiple calls', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://consistent.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      await tunnel.connect();
      const url1 = await tunnel.getUrl();
      const url2 = await tunnel.getUrl();

      expect(url1).toBe(url2);
    });
  });

  describe('disconnect()', () => {
    it('should gracefully shutdown the tunnel', async () => {
      const { spawn, exec } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      // Mock exec to call callback immediately
      vi.mocked(exec).mockImplementation((cmd, callback: any) => {
        callback(null, '', '');
        return {} as any;
      });

      await tunnel.connect();
      await tunnel.disconnect();

      await expect(tunnel.getUrl()).rejects.toThrow(/not connected/i);
    });

    it('should run tailscale serve/funnel off command', async () => {
      const { spawn, exec } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      vi.mocked(exec).mockImplementation((cmd, callback: any) => {
        callback(null, '', '');
        return {} as any;
      });

      await tunnel.connect();
      await tunnel.disconnect();

      // Should call tailscale funnel/serve off
      expect(exec).toHaveBeenCalledWith(
        expect.stringMatching(/tailscale (funnel|serve) .* off/),
        expect.any(Function)
      );
    });

    it('should handle disconnect when not connected', async () => {
      await expect(tunnel.disconnect()).resolves.not.toThrow();
    });

    it('should send SIGTERM to any running serve process', async () => {
      const mockKill = vi.fn();
      const { spawn, exec } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.tail12345.ts.net:8787/\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: mockKill,
          pid: 12345,
        } as any;
      });

      vi.mocked(exec).mockImplementation((cmd, callback: any) => {
        callback(null, '', '');
        return {} as any;
      });

      await tunnel.connect();
      await tunnel.disconnect();

      expect(mockKill).toHaveBeenCalledWith('SIGTERM');
    });
  });

  describe('isAvailable()', () => {
    it('should return true when tailscale binary exists and is connected', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync)
        .mockReturnValueOnce(Buffer.from('/usr/local/bin/tailscale'))
        .mockReturnValueOnce(Buffer.from('running'));

      const available = await tunnel.isAvailable();
      expect(available).toBe(true);
    });

    it('should return false when tailscale binary is not found', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error('command not found');
      });

      const available = await tunnel.isAvailable();
      expect(available).toBe(false);
    });

    it('should return false when tailscale is not running', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync)
        .mockReturnValueOnce(Buffer.from('/usr/local/bin/tailscale'))
        .mockReturnValueOnce(Buffer.from('stopped'));

      const available = await tunnel.isAvailable();
      expect(available).toBe(false);
    });

    it('should check tailscale status', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('running'));

      await tunnel.isAvailable();

      expect(execSync).toHaveBeenCalledWith(
        expect.stringContaining('tailscale status'),
        expect.any(Object)
      );
    });
  });

  describe('isFunnelEnabled()', () => {
    it('should return true when funnel is enabled on the tailnet', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(
        Buffer.from(JSON.stringify({ Funnel: { 8787: true } }))
      );

      const enabled = await tunnel.isFunnelEnabled();
      expect(enabled).toBe(true);
    });

    it('should return false when funnel is not enabled', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('{}'));

      const enabled = await tunnel.isFunnelEnabled();
      expect(enabled).toBe(false);
    });

    it('should query tailscale serve status', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('{}'));

      await tunnel.isFunnelEnabled();

      expect(execSync).toHaveBeenCalledWith(
        expect.stringContaining('tailscale serve status'),
        expect.any(Object)
      );
    });
  });

  describe('getTailnetDomain()', () => {
    it('should return the tailnet domain for the current machine', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(
        Buffer.from(JSON.stringify({ Self: { DNSName: 'myhost.tail12345.ts.net.' } }))
      );

      const domain = await tunnel.getTailnetDomain();
      expect(domain).toBe('myhost.tail12345.ts.net');
    });

    it('should throw error if not connected to tailnet', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error('not connected');
      });

      await expect(tunnel.getTailnetDomain()).rejects.toThrow(/not connected/i);
    });

    it('should query tailscale status --json', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(
        Buffer.from(JSON.stringify({ Self: { DNSName: 'test.ts.net.' } }))
      );

      await tunnel.getTailnetDomain();

      expect(execSync).toHaveBeenCalledWith(
        expect.stringContaining('tailscale status --json'),
        expect.any(Object)
      );
    });
  });
});

describe('tailscaleProvider', () => {
  it('should have the correct name', () => {
    expect(tailscaleProvider.name).toBe('tailscale');
  });

  it('should create a TailscaleTunnel instance', () => {
    const tunnel = tailscaleProvider.create({ port: 8787 });
    expect(tunnel).toBeInstanceOf(TailscaleTunnel);
  });

  it('should check if tailscale is available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/tailscale'));

    const available = await tailscaleProvider.isAvailable();
    expect(typeof available).toBe('boolean');
  });
});

describe('tailscale serve vs funnel', () => {
  it('should use serve for tailnet-only access (default)', async () => {
    const tunnel = new TailscaleTunnel({ port: 8787, funnel: false });
    const { spawn } = await import('child_process');

    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: {
          on: vi.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from('https://test.tail12345.ts.net:8787/\n'));
            }
          }),
        },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    await tunnel.connect();

    expect(spawn).toHaveBeenCalledWith(
      'tailscale',
      expect.arrayContaining(['serve']),
      expect.anything()
    );
    expect(spawn).not.toHaveBeenCalledWith(
      'tailscale',
      expect.arrayContaining(['funnel']),
      expect.anything()
    );
  });

  it('should use funnel for public internet access', async () => {
    const tunnel = new TailscaleTunnel({ port: 8787, funnel: true });
    const { spawn } = await import('child_process');

    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: {
          on: vi.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from('https://test.tail12345.ts.net:8787/\n'));
            }
          }),
        },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    await tunnel.connect();

    expect(spawn).toHaveBeenCalledWith(
      'tailscale',
      expect.arrayContaining(['funnel']),
      expect.anything()
    );
  });

  it('should include port in serve/funnel command', async () => {
    const tunnel = new TailscaleTunnel({ port: 3000 });
    const { spawn } = await import('child_process');

    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: {
          on: vi.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from('https://test.tail12345.ts.net:3000/\n'));
            }
          }),
        },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    await tunnel.connect();

    expect(spawn).toHaveBeenCalledWith(
      'tailscale',
      expect.arrayContaining(['3000']),
      expect.anything()
    );
  });
});

describe('tailscale error handling', () => {
  it('should handle ACL permission denied', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'access denied by ACL',
      }) as any;
    });

    const tunnel = new TailscaleTunnel({ port: 8787, funnel: true });
    await expect(tunnel.connect()).rejects.toThrow(/access denied|ACL|permission/i);
  });

  it('should handle MagicDNS not enabled', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'MagicDNS must be enabled',
      }) as any;
    });

    const tunnel = new TailscaleTunnel({ port: 8787 });
    await expect(tunnel.connect()).rejects.toThrow(/MagicDNS/i);
  });

  it('should handle HTTPS certificates not ready', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'HTTPS certificate not ready yet',
      }) as any;
    });

    const tunnel = new TailscaleTunnel({ port: 8787, funnel: true });
    await expect(tunnel.connect()).rejects.toThrow(/certificate|HTTPS/i);
  });

  it('should handle tailscaled daemon not running', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'Failed to connect to local Tailscale daemon',
      }) as any;
    });

    const tunnel = new TailscaleTunnel({ port: 8787 });
    await expect(tunnel.connect()).rejects.toThrow(/daemon|tailscaled/i);
  });
});
