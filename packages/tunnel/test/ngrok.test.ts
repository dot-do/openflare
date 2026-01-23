import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NgrokTunnel, ngrokProvider, type NgrokConfig } from '../src/ngrok.js';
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

// Mock fetch for ngrok API calls
vi.mock('node:fetch', () => ({
  default: vi.fn(),
}));

describe('NgrokTunnel', () => {
  let tunnel: NgrokTunnel;

  beforeEach(() => {
    tunnel = new NgrokTunnel({ port: 8787 });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should create a tunnel with the specified port', () => {
      const tunnel = new NgrokTunnel({ port: 3000 });
      expect(tunnel).toBeInstanceOf(NgrokTunnel);
    });

    it('should accept optional auth token configuration', () => {
      const config: NgrokConfig = {
        port: 8787,
        authToken: 'test-auth-token',
      };
      const tunnel = new NgrokTunnel(config);
      expect(tunnel).toBeInstanceOf(NgrokTunnel);
    });

    it('should accept optional region configuration', () => {
      const config: NgrokConfig = {
        port: 8787,
        region: 'eu',
      };
      const tunnel = new NgrokTunnel(config);
      expect(tunnel).toBeInstanceOf(NgrokTunnel);
    });

    it('should accept all optional parameters', () => {
      const config: NgrokConfig = {
        port: 8787,
        hostname: 'localhost',
        protocol: 'https',
        authToken: 'test-token',
        region: 'us',
      };
      const tunnel = new NgrokTunnel(config);
      expect(tunnel).toBeInstanceOf(NgrokTunnel);
    });
  });

  describe('connect()', () => {
    it('should establish a tunnel connection and return connection info', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://abc123.ngrok-free.app', proto: 'https' }],
          }),
      });

      const connection = await tunnel.connect();

      expect(connection).toBeDefined();
      expect(connection.url).toBeDefined();
      expect(connection.url).toMatch(/^https:\/\/.+\.ngrok(-free)?\.app$/);
      expect(connection.connected).toBe(true);
    });

    it('should spawn ngrok process with correct arguments', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app', proto: 'https' }],
          }),
      });

      await tunnel.connect();

      expect(spawn).toHaveBeenCalledWith(
        'ngrok',
        expect.arrayContaining(['http', '8787']),
        expect.any(Object)
      );
    });

    it('should throw error if ngrok binary is not found', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        const error = new Error('spawn ngrok ENOENT') as NodeJS.ErrnoException;
        error.code = 'ENOENT';
        throw error;
      });

      await expect(tunnel.connect()).rejects.toThrow(/ngrok.*not found|ENOENT/i);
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

      // Mock fetch to never return a tunnel (keep rejecting)
      global.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

      const slowTunnel = new NgrokTunnel({ port: 8787 });
      await expect(slowTunnel.connect()).rejects.toThrow(/timeout/i);
    }, 15000);

    it('should query ngrok API to get tunnel URL', async () => {
      const expectedUrl = 'https://abc123.ngrok-free.app';
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
          pid: 12345,
        } as any;
      });

      // Mock fetch to return tunnel info from ngrok API
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [
              {
                public_url: expectedUrl,
                proto: 'https',
                config: { addr: 'http://localhost:8787' },
              },
            ],
          }),
      });

      const connection = await tunnel.connect();
      expect(connection.url).toBe(expectedUrl);
    });

    it('should use auth token when provided', async () => {
      const config: NgrokConfig = {
        port: 8787,
        authToken: 'my-auth-token',
      };
      const tunnel = new NgrokTunnel(config);
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      await tunnel.connect();

      expect(spawn).toHaveBeenCalledWith(
        'ngrok',
        expect.arrayContaining(['--authtoken', 'my-auth-token']),
        expect.anything()
      );
    });

    it('should use specified region when provided', async () => {
      const config: NgrokConfig = {
        port: 8787,
        region: 'eu',
      };
      const tunnel = new NgrokTunnel(config);
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      await tunnel.connect();

      expect(spawn).toHaveBeenCalledWith(
        'ngrok',
        expect.arrayContaining(['--region', 'eu']),
        expect.anything()
      );
    });
  });

  describe('getUrl()', () => {
    it('should return the tunnel URL after connection', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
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
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://consistent.ngrok-free.app' }],
          }),
      });

      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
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
    it('should gracefully shutdown the tunnel process', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      await tunnel.connect();
      await tunnel.disconnect();

      await expect(tunnel.getUrl()).rejects.toThrow(/not connected/i);
    });

    it('should send SIGTERM to the ngrok process', async () => {
      const mockKill = vi.fn();
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: mockKill,
          pid: 12345,
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      await tunnel.connect();
      await tunnel.disconnect();

      expect(mockKill).toHaveBeenCalledWith('SIGTERM');
    });

    it('should handle disconnect when not connected', async () => {
      await expect(tunnel.disconnect()).resolves.not.toThrow();
    });

    it('should also terminate ngrok API server', async () => {
      const mockKill = vi.fn();
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: mockKill,
          pid: 12345,
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      await tunnel.connect();
      await tunnel.disconnect();

      // Should attempt to clean up ngrok processes
      expect(mockKill).toHaveBeenCalled();
    });
  });

  describe('isAvailable()', () => {
    it('should return true when ngrok binary exists', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/ngrok'));

      const available = await tunnel.isAvailable();
      expect(available).toBe(true);
    });

    it('should return false when ngrok binary is not found', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error('command not found');
      });

      const available = await tunnel.isAvailable();
      expect(available).toBe(false);
    });

    it('should check using "which" or "where" command', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/ngrok'));

      await tunnel.isAvailable();

      expect(execSync).toHaveBeenCalledWith(
        expect.stringMatching(/which ngrok|where ngrok/),
        expect.any(Object)
      );
    });
  });

  describe('setAuthToken()', () => {
    it('should store the auth token for future connections', async () => {
      const { exec, spawn } = await import('child_process');

      // Mock exec to call callback immediately
      vi.mocked(exec).mockImplementation((cmd: string, callback: any) => {
        callback(null, '', '');
        return {} as any;
      });

      await tunnel.setAuthToken('new-token');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });

      await tunnel.connect();

      expect(spawn).toHaveBeenCalledWith(
        'ngrok',
        expect.arrayContaining(['--authtoken', 'new-token']),
        expect.anything()
      );
    });

    it('should validate auth token format', async () => {
      await expect(tunnel.setAuthToken('')).rejects.toThrow(/invalid.*token/i);
    });

    it('should configure ngrok with the auth token', async () => {
      const { exec } = await import('child_process');

      // Mock exec to call callback immediately
      vi.mocked(exec).mockImplementation((cmd: string, callback: any) => {
        callback(null, '', '');
        return {} as any;
      });

      await tunnel.setAuthToken('valid-token');

      // ngrok config add-authtoken is called to persist the token
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining('ngrok config add-authtoken'),
        expect.any(Function)
      );
    });
  });
});

describe('ngrokProvider', () => {
  it('should have the correct name', () => {
    expect(ngrokProvider.name).toBe('ngrok');
  });

  it('should create a NgrokTunnel instance', () => {
    const tunnel = ngrokProvider.create({ port: 8787 });
    expect(tunnel).toBeInstanceOf(NgrokTunnel);
  });

  it('should check if ngrok is available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/ngrok'));

    const available = await ngrokProvider.isAvailable();
    expect(typeof available).toBe('boolean');
  });
});

describe('ngrok API integration', () => {
  it('should query localhost:4040/api/tunnels for tunnel info', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          tunnels: [
            {
              name: 'command_line',
              public_url: 'https://abc123.ngrok-free.app',
              proto: 'https',
              config: { addr: 'http://localhost:8787' },
            },
          ],
        }),
    });

    const tunnel = new NgrokTunnel({ port: 8787 });
    await tunnel.connect();

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('localhost:4040/api/tunnels')
    );
  });

  it('should retry API call if ngrok is still starting', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    let callCount = 0;
    global.fetch = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount < 3) {
        return Promise.reject(new Error('ECONNREFUSED'));
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            tunnels: [{ public_url: 'https://test.ngrok-free.app' }],
          }),
      });
    });

    const tunnel = new NgrokTunnel({ port: 8787 });
    await tunnel.connect();

    expect(callCount).toBeGreaterThanOrEqual(3);
  });

  it('should handle empty tunnels array from API', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ tunnels: [] }),
    });

    const tunnel = new NgrokTunnel({ port: 8787 });
    await expect(tunnel.connect()).rejects.toThrow(/no tunnel.*found|empty/i);
  });

  it('should select the https tunnel when multiple tunnels exist', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          tunnels: [
            { public_url: 'http://abc123.ngrok-free.app', proto: 'http' },
            { public_url: 'https://abc123.ngrok-free.app', proto: 'https' },
          ],
        }),
    });

    const tunnel = new NgrokTunnel({ port: 8787 });
    const connection = await tunnel.connect();

    expect(connection.url).toMatch(/^https:\/\//);
  });
});

describe('ngrok error handling', () => {
  it('should handle auth token expired error', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'Your authtoken is invalid or expired',
      }) as any;
    });

    const tunnel = new NgrokTunnel({ port: 8787, authToken: 'expired-token' });
    await expect(tunnel.connect()).rejects.toThrow(/auth.*invalid|expired/i);
  });

  it('should handle port already in use by ngrok', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'address already in use',
      }) as any;
    });

    const tunnel = new NgrokTunnel({ port: 8787 });
    await expect(tunnel.connect()).rejects.toThrow(/address.*in use|port.*busy/i);
  });

  it('should handle session limit reached error', async () => {
    const { spawn } = await import('child_process');
    vi.mocked(spawn).mockImplementation(() => {
      return createMockProcess({
        stderrMessage: 'Your account is limited to 1 simultaneous ngrok agent session',
      }) as any;
    });

    const tunnel = new NgrokTunnel({ port: 8787 });
    await expect(tunnel.connect()).rejects.toThrow(/session.*limit|simultaneous/i);
  });
});
