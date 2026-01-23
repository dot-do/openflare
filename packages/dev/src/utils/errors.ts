/**
 * Custom error classes for standardized error handling across the CLI.
 *
 * @module utils/errors
 */

import {
  OpenFlareError as BaseOpenFlareError,
  type OpenFlareErrorOptions
} from '@openflare/errors';

/**
 * Base error class for all OpenFlare CLI errors.
 * Provides consistent error structure with exit codes and user-friendly messages.
 */
export class OpenFlareError extends BaseOpenFlareError {
  /** Exit code to use when this error causes process termination */
  readonly exitCode: number;

  /** Whether this error has already been displayed to the user */
  displayed: boolean = false;

  constructor(message: string, code: string, options?: OpenFlareErrorOptions & { exitCode?: number }) {
    super(message, code, options);
    this.name = 'OpenFlareError';
    this.exitCode = options?.exitCode ?? 1;
  }
}

/**
 * Error thrown when authentication is required but not present or invalid.
 */
export class AuthenticationError extends OpenFlareError {
  constructor(message: string = 'Authentication required. Run: openflare login', options?: OpenFlareErrorOptions) {
    super(message, 'DEV_AUTHENTICATION_ERROR', options);
    this.name = 'AuthenticationError';
  }
}

/**
 * Error thrown when a required configuration value is missing.
 */
export class ConfigurationError extends OpenFlareError {
  /** The configuration key that is missing or invalid */
  readonly configKey?: string;

  constructor(message: string, configKey?: string, options?: OpenFlareErrorOptions) {
    super(message, 'DEV_CONFIGURATION_ERROR', {
      ...options,
      details: {
        configKey,
        ...options?.details,
      },
    });
    this.name = 'ConfigurationError';
    this.configKey = configKey;
  }
}

/**
 * Error thrown when a deployment operation fails.
 */
export class DeploymentError extends OpenFlareError {
  /** The platform where deployment failed */
  readonly platform?: string;

  constructor(message: string, platform?: string, cause?: Error, options?: OpenFlareErrorOptions) {
    super(message, 'DEV_DEPLOYMENT_ERROR', {
      ...options,
      cause: cause ?? options?.cause,
      details: {
        platform,
        ...options?.details,
      },
    });
    this.name = 'DeploymentError';
    this.platform = platform;
  }
}

/**
 * Error thrown when a network operation fails.
 */
export class NetworkError extends OpenFlareError {
  /** The URL or endpoint that failed */
  readonly endpoint?: string;

  constructor(message: string, endpoint?: string, options?: OpenFlareErrorOptions) {
    super(message, 'DEV_NETWORK_ERROR', {
      ...options,
      details: {
        endpoint,
        ...options?.details,
      },
    });
    this.name = 'NetworkError';
    this.endpoint = endpoint;
  }
}

/**
 * Error thrown when user input or arguments are invalid.
 */
export class ValidationError extends OpenFlareError {
  /** The field or parameter that failed validation */
  readonly field?: string;

  constructor(message: string, field?: string, options?: OpenFlareErrorOptions) {
    super(message, 'DEV_VALIDATION_ERROR', {
      ...options,
      details: {
        field,
        ...options?.details,
      },
    });
    this.name = 'ValidationError';
    this.field = field;
  }
}

/**
 * Handle an error consistently across the CLI.
 * Logs the error message and exits with the appropriate code.
 *
 * @param error - The error to handle
 * @param spinner - Optional ora spinner to fail
 */
export function handleError(error: unknown, spinner?: { fail: (msg: string) => void }): never {
  if (error instanceof OpenFlareError) {
    if (!error.displayed && spinner) {
      spinner.fail(error.message);
      error.displayed = true;
    } else if (!error.displayed) {
      console.error(error.message);
      error.displayed = true;
    }
    process.exit(error.exitCode);
  }

  // Handle unknown errors
  const message = error instanceof Error ? error.message : String(error);
  if (spinner) {
    spinner.fail(message);
  } else {
    console.error(message);
  }
  process.exit(1);
}
