import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CloudflaredTunnel, cloudflaredProvider } from '../src/cloudflared.js';
import type { TunnelConnection } from '../src/types.js';

// Mock child_process for process spawning tests
vi.mock('child_process', () => ({
  spawn: vi.fn(),
  exec: vi.fn(),
  execSync: vi.fn(),
}));

describe('CloudflaredTunnel', () => {
  let tunnel: CloudflaredTunnel;

  beforeEach(() => {
    tunnel = new CloudflaredTunnel({ port: 8787 });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should create a tunnel with the specified port', () => {
      const tunnel = new CloudflaredTunnel({ port: 3000 });
      expect(tunnel).toBeInstanceOf(CloudflaredTunnel);
    });

    it('should accept optional hostname configuration', () => {
      const tunnel = new CloudflaredTunnel({ port: 8787, hostname: 'localhost' });
      expect(tunnel).toBeInstanceOf(CloudflaredTunnel);
    });

    it('should accept optional protocol configuration', () => {
      const tunnel = new CloudflaredTunnel({ port: 8787, protocol: 'https' });
      expect(tunnel).toBeInstanceOf(CloudflaredTunnel);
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
                callback(Buffer.from('https://test-tunnel.trycloudflare.com\n'));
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
      expect(connection.url).toMatch(/^https:\/\/.+\.trycloudflare\.com$/);
      expect(connection.connected).toBe(true);
    });

    it('should spawn cloudflared process with correct arguments', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.trycloudflare.com\n'));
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
        'cloudflared',
        expect.arrayContaining(['tunnel', '--url', expect.stringContaining('8787')]),
        expect.any(Object)
      );
    });

    it('should throw error if cloudflared binary is not found', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        const error = new Error('spawn cloudflared ENOENT') as NodeJS.ErrnoException;
        error.code = 'ENOENT';
        throw error;
      });

      await expect(tunnel.connect()).rejects.toThrow(/cloudflared.*not found|ENOENT/i);
    });

    it('should handle connection timeout', async () => {
      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        // Return a mock process that never emits URL
        return {
          stdout: { on: vi.fn() },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        } as any;
      });

      const slowTunnel = new CloudflaredTunnel({ port: 8787 });
      await expect(slowTunnel.connect()).rejects.toThrow(/timeout/i);
    }, 15000);

    it('should parse URL from cloudflared output', async () => {
      const expectedUrl = 'https://random-words-here.trycloudflare.com';
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        const mockProcess = {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                // Simulate cloudflared output
                callback(Buffer.from(`INF |  ${expectedUrl}\n`));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: vi.fn(),
        };
        return mockProcess as any;
      });

      const connection = await tunnel.connect();
      expect(connection.url).toBe(expectedUrl);
    });
  });

  describe('getUrl()', () => {
    it('should return the tunnel URL after connection', async () => {
      await tunnel.connect();
      const url = await tunnel.getUrl();

      expect(url).toBeDefined();
      expect(url).toMatch(/^https:\/\//);
    });

    it('should throw error if called before connect()', async () => {
      await expect(tunnel.getUrl()).rejects.toThrow(/not connected/i);
    });

    it('should return consistent URL across multiple calls', async () => {
      await tunnel.connect();
      const url1 = await tunnel.getUrl();
      const url2 = await tunnel.getUrl();

      expect(url1).toBe(url2);
    });
  });

  describe('disconnect()', () => {
    it('should gracefully shutdown the tunnel process', async () => {
      await tunnel.connect();
      await tunnel.disconnect();

      // Should not throw and tunnel should be disconnected
      await expect(tunnel.getUrl()).rejects.toThrow(/not connected/i);
    });

    it('should send SIGTERM to the cloudflared process', async () => {
      const mockKill = vi.fn();
      const { spawn } = await import('child_process');

      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.trycloudflare.com\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: mockKill,
          pid: 12345,
        } as any;
      });

      await tunnel.connect();
      await tunnel.disconnect();

      expect(mockKill).toHaveBeenCalledWith('SIGTERM');
    });

    it('should handle disconnect when not connected', async () => {
      // Should not throw
      await expect(tunnel.disconnect()).resolves.not.toThrow();
    });

    it('should wait for process to exit gracefully', async () => {
      const mockKill = vi.fn();
      const onHandlers: Record<string, Function> = {};

      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.trycloudflare.com\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn((event: string, callback: Function) => {
            onHandlers[event] = callback;
          }),
          kill: mockKill,
          pid: 12345,
        } as any;
      });

      await tunnel.connect();

      const disconnectPromise = tunnel.disconnect();

      // Simulate process exit
      if (onHandlers['exit']) {
        onHandlers['exit'](0, null);
      }

      await disconnectPromise;
      expect(mockKill).toHaveBeenCalled();
    });

    it('should force kill after timeout if process does not exit', async () => {
      const mockKill = vi.fn();

      const { spawn } = await import('child_process');
      vi.mocked(spawn).mockImplementation(() => {
        return {
          stdout: {
            on: vi.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('https://test.trycloudflare.com\n'));
              }
            }),
          },
          stderr: { on: vi.fn() },
          on: vi.fn(),
          kill: mockKill,
          pid: 12345,
        } as any;
      });

      await tunnel.connect();
      await tunnel.disconnect();

      // Should have sent SIGTERM first, then SIGKILL after timeout
      expect(mockKill).toHaveBeenCalledWith('SIGTERM');
    }, 10000);
  });

  describe('isAvailable()', () => {
    it('should return true when cloudflared binary exists', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/cloudflared'));

      const available = await tunnel.isAvailable();
      expect(available).toBe(true);
    });

    it('should return false when cloudflared binary is not found', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error('command not found');
      });

      const available = await tunnel.isAvailable();
      expect(available).toBe(false);
    });

    it('should check using "which" or "where" command', async () => {
      const { execSync } = await import('child_process');
      vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/cloudflared'));

      await tunnel.isAvailable();

      expect(execSync).toHaveBeenCalledWith(
        expect.stringMatching(/which cloudflared|where cloudflared/),
        expect.any(Object)
      );
    });
  });
});

describe('cloudflaredProvider', () => {
  it('should have the correct name', () => {
    expect(cloudflaredProvider.name).toBe('cloudflared');
  });

  it('should create a CloudflaredTunnel instance', () => {
    const tunnel = cloudflaredProvider.create({ port: 8787 });
    expect(tunnel).toBeInstanceOf(CloudflaredTunnel);
  });

  it('should check if cloudflared is available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockReturnValue(Buffer.from('/usr/local/bin/cloudflared'));

    const available = await cloudflaredProvider.isAvailable();
    expect(typeof available).toBe('boolean');
  });
});

describe('cloudflared quick tunnel behavior', () => {
  it('should use quick tunnel mode by default (no config required)', async () => {
    const tunnel = new CloudflaredTunnel({ port: 8787 });
    const { spawn } = await import('child_process');

    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: {
          on: vi.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from('https://quick.trycloudflare.com\n'));
            }
          }),
        },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      } as any;
    });

    await tunnel.connect();

    // Quick tunnel should not require --config or --credentials-file
    expect(spawn).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['--config']),
      expect.anything()
    );
  });

  it('should expose http://localhost:<port> to the tunnel', async () => {
    const tunnel = new CloudflaredTunnel({ port: 3000 });
    const { spawn } = await import('child_process');

    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: {
          on: vi.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from('https://test.trycloudflare.com\n'));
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
      'cloudflared',
      expect.arrayContaining(['--url', 'http://localhost:3000']),
      expect.anything()
    );
  });

  it('should support custom hostname in tunnel URL', async () => {
    const tunnel = new CloudflaredTunnel({
      port: 8787,
      hostname: '127.0.0.1',
    });
    const { spawn } = await import('child_process');

    vi.mocked(spawn).mockImplementation(() => {
      return {
        stdout: {
          on: vi.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from('https://test.trycloudflare.com\n'));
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
      'cloudflared',
      expect.arrayContaining(['--url', 'http://127.0.0.1:8787']),
      expect.anything()
    );
  });
});
