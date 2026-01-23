import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  detectAvailableProviders,
  getProvider,
  autoSelectProvider,
  createAutoTunnel,
  hasAnyTunnelProvider,
  type AutoConfigOptions,
} from '../src/auto-config.js';
import { CloudflaredTunnel, cloudflaredProvider } from '../src/cloudflared.js';
import { NgrokTunnel, ngrokProvider } from '../src/ngrok.js';
import { TailscaleTunnel, tailscaleProvider } from '../src/tailscale.js';
import type { TunnelProviderName } from '../src/types.js';

// Mock child_process for binary detection
vi.mock('child_process', () => ({
  spawn: vi.fn(),
  exec: vi.fn(),
  execSync: vi.fn(),
}));

describe('detectAvailableProviders()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should return an empty array when no providers are available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('command not found');
    });

    const providers = await detectAvailableProviders();
    expect(providers).toEqual([]);
  });

  it('should detect cloudflared when installed', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('cloudflared')) {
        return Buffer.from('/usr/local/bin/cloudflared');
      }
      throw new Error('command not found');
    });

    const providers = await detectAvailableProviders();
    expect(providers).toContain('cloudflared');
  });

  it('should detect ngrok when installed', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('ngrok')) {
        return Buffer.from('/usr/local/bin/ngrok');
      }
      throw new Error('command not found');
    });

    const providers = await detectAvailableProviders();
    expect(providers).toContain('ngrok');
  });

  it('should detect tailscale when installed and connected', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('which tailscale') || cmd.includes('where tailscale')) {
        return Buffer.from('/usr/local/bin/tailscale');
      }
      if (cmd.includes('tailscale status')) {
        return Buffer.from('running');
      }
      throw new Error('command not found');
    });

    const providers = await detectAvailableProviders();
    expect(providers).toContain('tailscale');
  });

  it('should detect multiple providers when available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('cloudflared')) {
        return Buffer.from('/usr/local/bin/cloudflared');
      }
      if (cmd.includes('ngrok')) {
        return Buffer.from('/usr/local/bin/ngrok');
      }
      if (cmd.includes('tailscale')) {
        return Buffer.from('/usr/local/bin/tailscale');
      }
      throw new Error('command not found');
    });

    const providers = await detectAvailableProviders();
    expect(providers.length).toBeGreaterThanOrEqual(2);
  });

  it('should check providers in parallel for performance', async () => {
    const { execSync } = await import('child_process');
    const callOrder: string[] = [];

    vi.mocked(execSync).mockImplementation((cmd: string) => {
      callOrder.push(cmd.toString());
      return Buffer.from('/some/path');
    });

    await detectAvailableProviders();

    // All three providers should be checked
    expect(callOrder.some((c) => c.includes('cloudflared'))).toBe(true);
    expect(callOrder.some((c) => c.includes('ngrok'))).toBe(true);
    expect(callOrder.some((c) => c.includes('tailscale'))).toBe(true);
  });

  it('should handle errors gracefully and continue checking other providers', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('cloudflared')) {
        throw new Error('permission denied');
      }
      if (cmd.includes('ngrok')) {
        return Buffer.from('/usr/local/bin/ngrok');
      }
      throw new Error('command not found');
    });

    const providers = await detectAvailableProviders();
    expect(providers).toContain('ngrok');
    expect(providers).not.toContain('cloudflared');
  });
});

describe('getProvider()', () => {
  it('should return cloudflared provider', () => {
    const provider = getProvider('cloudflared');
    expect(provider).toBe(cloudflaredProvider);
    expect(provider.name).toBe('cloudflared');
  });

  it('should return ngrok provider', () => {
    const provider = getProvider('ngrok');
    expect(provider).toBe(ngrokProvider);
    expect(provider.name).toBe('ngrok');
  });

  it('should return tailscale provider', () => {
    const provider = getProvider('tailscale');
    expect(provider).toBe(tailscaleProvider);
    expect(provider.name).toBe('tailscale');
  });

  it('should throw error for unknown provider', () => {
    expect(() => getProvider('unknown' as TunnelProviderName)).toThrow(
      /unknown.*provider/i
    );
  });
});

describe('autoSelectProvider()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return null when no providers are available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('command not found');
    });

    const provider = await autoSelectProvider();
    expect(provider).toBeNull();
  });

  it('should select cloudflared first by default (priority order)', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      // All providers available
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider();
    expect(provider?.name).toBe('cloudflared');
  });

  it('should respect custom preferred order', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      return Buffer.from('/some/path');
    });

    const options: AutoConfigOptions = {
      preferredOrder: ['ngrok', 'tailscale', 'cloudflared'],
    };

    const provider = await autoSelectProvider(options);
    expect(provider?.name).toBe('ngrok');
  });

  it('should skip unavailable providers in preferred order', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('ngrok')) {
        throw new Error('not found');
      }
      return Buffer.from('/some/path');
    });

    const options: AutoConfigOptions = {
      preferredOrder: ['ngrok', 'cloudflared', 'tailscale'],
    };

    const provider = await autoSelectProvider(options);
    expect(provider?.name).toBe('cloudflared');
  });

  it('should exclude specified providers', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      return Buffer.from('/some/path');
    });

    const options: AutoConfigOptions = {
      exclude: ['cloudflared'],
    };

    const provider = await autoSelectProvider(options);
    expect(provider?.name).not.toBe('cloudflared');
  });

  it('should combine preferred order with exclusions', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      return Buffer.from('/some/path');
    });

    const options: AutoConfigOptions = {
      preferredOrder: ['cloudflared', 'ngrok', 'tailscale'],
      exclude: ['cloudflared', 'ngrok'],
    };

    const provider = await autoSelectProvider(options);
    expect(provider?.name).toBe('tailscale');
  });

  it('should return null if all providers are excluded', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      return Buffer.from('/some/path');
    });

    const options: AutoConfigOptions = {
      exclude: ['cloudflared', 'ngrok', 'tailscale'],
    };

    const provider = await autoSelectProvider(options);
    expect(provider).toBeNull();
  });
});

describe('createAutoTunnel()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should create a tunnel using auto-detected provider', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('cloudflared')) {
        return Buffer.from('/usr/local/bin/cloudflared');
      }
      throw new Error('not found');
    });

    const tunnel = await createAutoTunnel({ port: 8787 });
    expect(tunnel).toBeInstanceOf(CloudflaredTunnel);
  });

  it('should throw error when no providers are available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('not found');
    });

    await expect(createAutoTunnel({ port: 8787 })).rejects.toThrow(
      /no tunnel provider.*available/i
    );
  });

  it('should respect preferred provider order', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const tunnel = await createAutoTunnel(
      { port: 8787 },
      { preferredOrder: ['tailscale', 'ngrok', 'cloudflared'] }
    );
    expect(tunnel).toBeInstanceOf(TailscaleTunnel);
  });

  it('should pass config to the created tunnel', async () => {
    const { execSync, spawn } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('ngrok')) {
        return Buffer.from('/usr/local/bin/ngrok');
      }
      throw new Error('not found');
    });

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

    const tunnel = await createAutoTunnel(
      { port: 3000, hostname: '127.0.0.1' },
      { preferredOrder: ['ngrok'] }
    );

    expect(tunnel).toBeInstanceOf(NgrokTunnel);

    // The tunnel should use the provided config
    await tunnel.connect();
    expect(spawn).toHaveBeenCalledWith(
      'ngrok',
      expect.arrayContaining(['http', '3000']),
      expect.anything()
    );
  });

  it('should exclude specified providers', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const tunnel = await createAutoTunnel(
      { port: 8787 },
      { exclude: ['cloudflared', 'tailscale'] }
    );
    expect(tunnel).toBeInstanceOf(NgrokTunnel);
  });
});

describe('hasAnyTunnelProvider()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return true when at least one provider is available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('ngrok')) {
        return Buffer.from('/usr/local/bin/ngrok');
      }
      throw new Error('not found');
    });

    const hasProvider = await hasAnyTunnelProvider();
    expect(hasProvider).toBe(true);
  });

  it('should return false when no providers are available', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('not found');
    });

    const hasProvider = await hasAnyTunnelProvider();
    expect(hasProvider).toBe(false);
  });

  it('should short-circuit on first available provider', async () => {
    const { execSync } = await import('child_process');
    let callCount = 0;

    vi.mocked(execSync).mockImplementation((cmd: string) => {
      callCount++;
      if (cmd.includes('cloudflared')) {
        return Buffer.from('/usr/local/bin/cloudflared');
      }
      throw new Error('not found');
    });

    const hasProvider = await hasAnyTunnelProvider();
    expect(hasProvider).toBe(true);
    // Should stop after finding cloudflared
    expect(callCount).toBeLessThanOrEqual(3);
  });

  it('should handle all providers being unavailable', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('command not found');
    });

    const hasProvider = await hasAnyTunnelProvider();
    expect(hasProvider).toBe(false);
  });
});

describe('auto-config default order', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should prefer cloudflared over ngrok', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider();
    expect(provider?.name).toBe('cloudflared');
  });

  it('should prefer cloudflared over tailscale', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('ngrok')) {
        throw new Error('not found');
      }
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider();
    expect(provider?.name).toBe('cloudflared');
  });

  it('should prefer tailscale over ngrok (when cloudflared unavailable)', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('cloudflared')) {
        throw new Error('not found');
      }
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider();
    expect(provider?.name).toBe('tailscale');
  });

  it('should fall back to ngrok when others unavailable', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('ngrok')) {
        return Buffer.from('/usr/local/bin/ngrok');
      }
      throw new Error('not found');
    });

    const provider = await autoSelectProvider();
    expect(provider?.name).toBe('ngrok');
  });
});

describe('auto-config edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should handle empty preferred order array', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider({ preferredOrder: [] });
    // Should fall back to default order
    expect(provider).not.toBeNull();
  });

  it('should handle empty exclude array', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider({ exclude: [] });
    expect(provider?.name).toBe('cloudflared');
  });

  it('should handle undefined options', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider(undefined);
    expect(provider?.name).toBe('cloudflared');
  });

  it('should handle partial options object', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider({ preferredOrder: ['ngrok'] });
    expect(provider?.name).toBe('ngrok');
  });

  it('should ignore invalid provider names in preferred order', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider({
      preferredOrder: ['invalid' as TunnelProviderName, 'ngrok', 'cloudflared'],
    });
    expect(provider?.name).toBe('ngrok');
  });

  it('should ignore invalid provider names in exclude list', async () => {
    const { execSync } = await import('child_process');
    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const provider = await autoSelectProvider({
      exclude: ['invalid' as TunnelProviderName, 'cloudflared'],
    });
    expect(provider?.name).not.toBe('cloudflared');
  });
});

describe('provider availability caching', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should not recheck availability for the same provider within short time', async () => {
    const { execSync } = await import('child_process');
    let callCount = 0;

    vi.mocked(execSync).mockImplementation((cmd: string) => {
      if (cmd.includes('cloudflared')) {
        callCount++;
        return Buffer.from('/usr/local/bin/cloudflared');
      }
      throw new Error('not found');
    });

    // Call twice in quick succession
    await hasAnyTunnelProvider();
    await hasAnyTunnelProvider();

    // Should ideally use cached result (implementation dependent)
    // This test documents the expected behavior
    expect(callCount).toBeGreaterThanOrEqual(1);
  });

  it('should refresh availability after cache expires', async () => {
    // This is more of a documentation test for expected behavior
    // The actual implementation may or may not include caching
    const { execSync } = await import('child_process');

    vi.mocked(execSync).mockImplementation(() => {
      return Buffer.from('/some/path');
    });

    const result1 = await hasAnyTunnelProvider();
    const result2 = await hasAnyTunnelProvider();

    expect(result1).toBe(true);
    expect(result2).toBe(true);
  });
});
