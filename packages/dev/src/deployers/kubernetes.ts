/**
 * Kubernetes deployer.
 *
 * Deploys OpenFlare to Kubernetes using Helm charts with full
 * runtime integration, persistent storage, and secret management.
 *
 * Key features:
 * - StatefulSet for stable network identities (pod-0, pod-1, etc.)
 * - Init containers for runtime initialization
 * - Startup probes for runtime readiness checking
 * - Leader election for single-writer guarantee
 *
 * @module deployers/kubernetes
 */

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { execPromise, execSafe } from '../utils/exec.js';

/**
 * Configuration for Kubernetes deployment
 */
export interface KubernetesConfig {
  /** Storage class for PVCs (default: standard) */
  storageClass?: string;
  /** Size of Iceberg state PVC (default: 10Gi) */
  icebergStateSize?: string;
  /** Size of WAL PVC (default: 5Gi) */
  walSize?: string;
  /** Image registry (default: ghcr.io/openflare) */
  imageRegistry?: string;
  /** Image tag (default: latest) */
  imageTag?: string;
  /** Number of replicas (default: 1) */
  replicas?: number;
  /** Enable workerd sidecar (default: true) */
  enableWorkerd?: boolean;
  /** Enable leader election for single-writer guarantee (default: true) */
  enableLeaderElection?: boolean;
  /** Leader election lease duration in seconds (default: 15) */
  leaderLeaseDurationSec?: number;
  /** Leader election renew deadline in seconds (default: 10) */
  leaderRenewDeadlineSec?: number;
  /** Leader election retry period in seconds (default: 2) */
  leaderRetryPeriodSec?: number;
}

/**
 * Storage backend credentials configuration
 */
export interface StorageCredentials {
  /** S3-compatible endpoint URL */
  endpoint: string;
  /** Bucket name for Iceberg storage */
  bucket: string;
  /** Access key ID */
  accessKeyId: string;
  /** Secret access key */
  secretAccessKey: string;
  /** AWS region (optional) */
  region?: string;
}

/**
 * Deployer for Kubernetes platform.
 *
 * Uses Helm to deploy the OpenFlare chart with:
 * - @openflare/runtime integration for portable Durable Objects
 * - Persistent Volume Claims for Iceberg state and WAL
 * - Kubernetes Secrets for storage backend credentials
 * - ConfigMaps for runtime configuration
 *
 * @example
 * ```bash
 * # Deploy to staging
 * openflare deploy --platform k8s --env staging
 *
 * # Deploy with custom storage
 * STORAGE_ENDPOINT=https://s3.amazonaws.com \
 * STORAGE_BUCKET=my-bucket \
 * openflare deploy --platform k8s --env production
 * ```
 */
export class KubernetesDeployer extends BaseDeployer {
  readonly platform = 'k8s' as const;
  readonly displayName = 'Kubernetes';
  readonly requiresAuth = true;

  /**
   * Execute Kubernetes deployment using Helm.
   *
   * Deployment steps:
   * 1. Creates namespace if it doesn't exist
   * 2. Creates or updates storage credentials secret
   * 3. Creates or updates runtime configuration ConfigMap
   * 4. Creates headless service for StatefulSet DNS
   * 5. Creates RBAC resources for leader election
   * 6. Deploys or upgrades the Helm chart with runtime values
   *
   * The deployment uses StatefulSet for:
   * - Stable network identities (pod-0, pod-1, etc.)
   * - Ordered deployment and scaling
   * - Persistent storage per pod
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @returns Deployment result
   */
  protected async executeDeployment(
    options: DeployOptions,
    context: DeployContext
  ): Promise<DeployResult> {
    const { spinner, cwd } = context;
    const namespace = `openflare-${options.env}`;
    const releaseName = 'openflare';

    // Parse configuration from environment
    const k8sConfig = this.parseKubernetesConfig(options.env);
    const credentials = this.parseStorageCredentials();

    // Step 1: Create namespace
    spinner.text = 'Creating namespace...';
    await execSafe(`kubectl create namespace ${namespace}`, { cwd });

    // Step 2: Create storage credentials secret
    spinner.text = 'Configuring storage credentials...';
    await this.createStorageSecret(namespace, credentials, cwd);

    // Step 3: Create runtime configuration ConfigMap
    spinner.text = 'Creating runtime configuration...';
    await this.createRuntimeConfigMap(namespace, options.env, k8sConfig, cwd);

    // Step 4: Create headless service for StatefulSet DNS
    spinner.text = 'Creating headless service for stable network identities...';
    await this.createHeadlessService(namespace, cwd);

    // Step 5: Create RBAC resources for leader election
    if (k8sConfig.enableLeaderElection !== false) {
      spinner.text = 'Configuring RBAC for leader election...';
      await this.createLeaderElectionRBAC(namespace, cwd);
    }

    // Step 6: Deploy using Helm with runtime values
    spinner.text = 'Deploying Helm chart with StatefulSet and runtime integration...';
    const helmValues = this.buildHelmValues(options.env, k8sConfig, credentials);
    const helmCommand = this.buildHelmCommand(releaseName, namespace, options.env, helmValues);
    await execPromise(helmCommand, { cwd });

    spinner.succeed('Deployed to Kubernetes with @openflare/runtime');

    // Print helpful commands
    console.log('\n  StatefulSet deployment with:');
    console.log(`    - Stable network identities: openflare-0.openflare-headless.${namespace}.svc.cluster.local`);
    console.log(`    - Leader election: ${k8sConfig.enableLeaderElection !== false ? 'enabled' : 'disabled'}`);
    console.log(`    - Init containers: runtime-init, storage-check`);
    console.log('\n  Useful commands:');
    console.log(`  kubectl get statefulset -n ${namespace}`);
    console.log(`  kubectl get pods -n ${namespace} -l app=openflare`);
    console.log(`  kubectl logs -n ${namespace} openflare-0 -c openflare -f`);
    console.log(`  kubectl get lease -n ${namespace} openflare-leader`);

    return {
      success: true,
      metadata: {
        namespace,
        release: releaseName,
        storageClass: k8sConfig.storageClass,
        runtimeEnabled: true,
        workerdEnabled: k8sConfig.enableWorkerd,
        leaderElectionEnabled: k8sConfig.enableLeaderElection !== false,
        statefulSetEnabled: true,
      },
    };
  }

  /**
   * Parse Kubernetes configuration from environment variables.
   *
   * @param env - Deployment environment
   * @returns Kubernetes configuration
   */
  private parseKubernetesConfig(env: string): KubernetesConfig {
    return {
      storageClass: process.env['K8S_STORAGE_CLASS'] || 'standard',
      icebergStateSize: process.env['K8S_ICEBERG_STATE_SIZE'] || (env === 'production' ? '50Gi' : '10Gi'),
      walSize: process.env['K8S_WAL_SIZE'] || (env === 'production' ? '20Gi' : '5Gi'),
      imageRegistry: process.env['K8S_IMAGE_REGISTRY'] || 'ghcr.io/openflare',
      imageTag: process.env['K8S_IMAGE_TAG'] || (env === 'production' ? 'stable' : 'latest'),
      replicas: parseInt(process.env['K8S_REPLICAS'] || (env === 'production' ? '3' : '1'), 10),
      enableWorkerd: process.env['K8S_ENABLE_WORKERD'] !== 'false',
      enableLeaderElection: process.env['K8S_ENABLE_LEADER_ELECTION'] !== 'false',
      leaderLeaseDurationSec: parseInt(process.env['K8S_LEADER_LEASE_DURATION'] || '15', 10),
      leaderRenewDeadlineSec: parseInt(process.env['K8S_LEADER_RENEW_DEADLINE'] || '10', 10),
      leaderRetryPeriodSec: parseInt(process.env['K8S_LEADER_RETRY_PERIOD'] || '2', 10),
    };
  }

  /**
   * Parse storage backend credentials from environment variables.
   *
   * @returns Storage credentials
   * @throws Error if required credentials are missing
   */
  private parseStorageCredentials(): StorageCredentials {
    const endpoint = process.env['STORAGE_ENDPOINT'] || process.env['S3_ENDPOINT'];
    const bucket = process.env['STORAGE_BUCKET'] || process.env['S3_BUCKET'];
    const accessKeyId = process.env['STORAGE_ACCESS_KEY_ID'] || process.env['AWS_ACCESS_KEY_ID'];
    const secretAccessKey = process.env['STORAGE_SECRET_ACCESS_KEY'] || process.env['AWS_SECRET_ACCESS_KEY'];

    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      throw new Error(
        'Missing storage credentials. Set STORAGE_ENDPOINT, STORAGE_BUCKET, ' +
        'STORAGE_ACCESS_KEY_ID, and STORAGE_SECRET_ACCESS_KEY environment variables.'
      );
    }

    return {
      endpoint,
      bucket,
      accessKeyId,
      secretAccessKey,
      region: process.env['STORAGE_REGION'] || process.env['AWS_REGION'],
    };
  }

  /**
   * Create or update the storage credentials Kubernetes Secret.
   *
   * @param namespace - Target namespace
   * @param credentials - Storage credentials
   * @param cwd - Working directory
   */
  private async createStorageSecret(
    namespace: string,
    credentials: StorageCredentials,
    cwd: string
  ): Promise<void> {
    // Delete existing secret if it exists (to update)
    await execSafe(`kubectl delete secret openflare-storage -n ${namespace}`, { cwd });

    // Create new secret with all credentials
    const secretCommand = [
      'kubectl create secret generic openflare-storage',
      `-n ${namespace}`,
      `--from-literal=ICEBERG_ENDPOINT=${credentials.endpoint}`,
      `--from-literal=ICEBERG_BUCKET=${credentials.bucket}`,
      `--from-literal=ICEBERG_ACCESS_KEY_ID=${credentials.accessKeyId}`,
      `--from-literal=ICEBERG_SECRET_ACCESS_KEY=${credentials.secretAccessKey}`,
      credentials.region ? `--from-literal=ICEBERG_REGION=${credentials.region}` : '',
    ].filter(Boolean).join(' ');

    await execPromise(secretCommand, { cwd });
  }

  /**
   * Create or update the runtime configuration ConfigMap.
   *
   * @param namespace - Target namespace
   * @param env - Deployment environment
   * @param config - Kubernetes configuration
   * @param cwd - Working directory
   */
  private async createRuntimeConfigMap(
    namespace: string,
    env: string,
    config: KubernetesConfig,
    cwd: string
  ): Promise<void> {
    // Delete existing ConfigMap if it exists
    await execSafe(`kubectl delete configmap openflare-runtime -n ${namespace}`, { cwd });

    // Runtime configuration values
    const runtimeConfig: Record<string, string> = {
      // OpenFlare runtime settings
      OPENFLARE_ENV: env,
      OPENFLARE_RUNTIME_ENABLED: 'true',
      OPENFLARE_AUTO_ACQUIRE_LOCK: 'true',
      OPENFLARE_AUTO_PERSIST: 'true',
      // Checkpoint interval: 60s for prod, 30s for dev
      OPENFLARE_CHECKPOINT_INTERVAL_MS: env === 'production' ? '60000' : '30000',
      // Workerd settings
      OPENFLARE_WORKERD_ENABLED: String(config.enableWorkerd),
      // Fencing settings for distributed locking
      OPENFLARE_FENCING_TTL_MS: env === 'production' ? '30000' : '15000',
      OPENFLARE_FENCING_RENEWAL_MS: env === 'production' ? '10000' : '5000',
      // Leader election settings
      OPENFLARE_LEADER_ELECTION_ENABLED: String(config.enableLeaderElection !== false),
      OPENFLARE_LEADER_LEASE_DURATION_SEC: String(config.leaderLeaseDurationSec || 15),
      OPENFLARE_LEADER_RENEW_DEADLINE_SEC: String(config.leaderRenewDeadlineSec || 10),
      OPENFLARE_LEADER_RETRY_PERIOD_SEC: String(config.leaderRetryPeriodSec || 2),
    };

    // Build ConfigMap creation command
    const configMapArgs = Object.entries(runtimeConfig)
      .map(([key, value]) => `--from-literal=${key}=${value}`)
      .join(' ');

    const configMapCommand = [
      'kubectl create configmap openflare-runtime',
      `-n ${namespace}`,
      configMapArgs,
    ].join(' ');

    await execPromise(configMapCommand, { cwd });
  }

  /**
   * Create headless service for StatefulSet DNS.
   *
   * The headless service enables stable network identities for pods:
   * - Pod-0: openflare-0.openflare-headless.{namespace}.svc.cluster.local
   * - Pod-1: openflare-1.openflare-headless.{namespace}.svc.cluster.local
   *
   * This is essential for:
   * - DO routing to specific pods
   * - Leader election coordination
   * - Inter-pod communication
   *
   * @param namespace - Target namespace
   * @param cwd - Working directory
   */
  private async createHeadlessService(
    namespace: string,
    cwd: string
  ): Promise<void> {
    const headlessServiceYaml = `
apiVersion: v1
kind: Service
metadata:
  name: openflare-headless
  namespace: ${namespace}
  labels:
    app: openflare
    component: headless
spec:
  clusterIP: None
  selector:
    app: openflare
  ports:
    - name: http
      port: 8787
      targetPort: 8787
    - name: runtime
      port: 8788
      targetPort: 8788
`;

    const escapedYaml = headlessServiceYaml.replace(/'/g, "'\\''");
    await execSafe(`echo '${escapedYaml}' | kubectl apply -f -`, { cwd });
  }

  /**
   * Create RBAC resources for leader election.
   *
   * Creates:
   * - ServiceAccount: openflare
   * - Role: openflare-leader-election
   * - RoleBinding: openflare-leader-election
   *
   * The role grants permissions to:
   * - get/update Lease objects (for leader election)
   * - get/list/watch ConfigMaps (for runtime config)
   * - get/list/watch Secrets (for storage credentials)
   *
   * @param namespace - Target namespace
   * @param cwd - Working directory
   */
  private async createLeaderElectionRBAC(
    namespace: string,
    cwd: string
  ): Promise<void> {
    const rbacYaml = `
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: openflare
  namespace: ${namespace}
  labels:
    app: openflare
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: openflare-leader-election
  namespace: ${namespace}
  labels:
    app: openflare
rules:
  # Leader election requires get/update on Lease objects
  - apiGroups: ["coordination.k8s.io"]
    resources: ["leases"]
    verbs: ["get", "create", "update", "patch", "delete"]
  # Runtime config access
  - apiGroups: [""]
    resources: ["configmaps"]
    verbs: ["get", "list", "watch"]
  # Storage credentials access
  - apiGroups: [""]
    resources: ["secrets"]
    verbs: ["get", "list", "watch"]
  # Pod information for leader identity
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list"]
  # Events for leader election status reporting
  - apiGroups: [""]
    resources: ["events"]
    verbs: ["create", "patch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: openflare-leader-election
  namespace: ${namespace}
  labels:
    app: openflare
subjects:
  - kind: ServiceAccount
    name: openflare
    namespace: ${namespace}
roleRef:
  kind: Role
  name: openflare-leader-election
  apiGroup: rbac.authorization.k8s.io
`;

    const escapedYaml = rbacYaml.replace(/'/g, "'\\''");
    await execSafe(`echo '${escapedYaml}' | kubectl apply -f -`, { cwd });
  }

  /**
   * Create PersistentVolumeClaims for Iceberg state and WAL.
   *
   * Note: With StatefulSet, PVCs are created automatically via
   * volumeClaimTemplates. This method creates standalone PVCs
   * for backward compatibility and testing purposes.
   *
   * @param namespace - Target namespace
   * @param config - Kubernetes configuration
   * @param cwd - Working directory
   * @deprecated Use StatefulSet volumeClaimTemplates instead
   */
  private async createPersistentVolumeClaims(
    namespace: string,
    config: KubernetesConfig,
    cwd: string
  ): Promise<void> {
    // With StatefulSet, PVCs are created automatically via volumeClaimTemplates
    // This method is kept for backward compatibility but is no longer needed
    // when using the StatefulSet deployment mode

    // PVC for Iceberg state (snapshots, manifests, data files)
    const icebergPvcYaml = `
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: openflare-iceberg-state
  namespace: ${namespace}
  labels:
    app: openflare
    component: iceberg
spec:
  accessModes:
    - ReadWriteOnce
  storageClassName: ${config.storageClass}
  resources:
    requests:
      storage: ${config.icebergStateSize}
`;

    // PVC for Write-Ahead Log (WAL) for durability
    const walPvcYaml = `
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: openflare-wal
  namespace: ${namespace}
  labels:
    app: openflare
    component: wal
spec:
  accessModes:
    - ReadWriteOnce
  storageClassName: ${config.storageClass}
  resources:
    requests:
      storage: ${config.walSize}
`;

    // Apply PVCs (kubectl apply is idempotent)
    const applyPvc = async (yaml: string, name: string) => {
      const escapedYaml = yaml.replace(/'/g, "'\\''");
      await execSafe(`echo '${escapedYaml}' | kubectl apply -f -`, { cwd });
    };

    await applyPvc(icebergPvcYaml, 'iceberg-state');
    await applyPvc(walPvcYaml, 'wal');
  }

  /**
   * Build Helm values for runtime integration.
   *
   * Configures:
   * - StatefulSet for stable network identities
   * - Init containers for runtime initialization
   * - Startup probes for runtime readiness
   * - Leader election for single-writer guarantee
   *
   * @param env - Deployment environment
   * @param config - Kubernetes configuration
   * @param credentials - Storage credentials
   * @returns Helm values as --set arguments
   */
  private buildHelmValues(
    env: string,
    config: KubernetesConfig,
    credentials: StorageCredentials
  ): string[] {
    const values: string[] = [
      // Image configuration
      `image.repository=${config.imageRegistry}/openflare-runtime`,
      `image.tag=${config.imageTag}`,
      `replicaCount=${config.replicas}`,

      // Use StatefulSet for stable network identities
      // Each pod gets a stable hostname: openflare-0, openflare-1, etc.
      // This is essential for DO routing and leader election
      'statefulset.enabled=true',
      'statefulset.podManagementPolicy=OrderedReady',
      'statefulset.updateStrategy.type=RollingUpdate',
      `statefulset.serviceName=openflare-headless`,

      // Runtime integration
      'runtime.enabled=true',
      'runtime.package=@openflare/runtime',

      // Init container for runtime initialization
      // Validates storage connectivity and prepares state directories
      'initContainers.enabled=true',
      'initContainers.runtime-init.image=busybox:1.36',
      'initContainers.runtime-init.command[0]=sh',
      'initContainers.runtime-init.command[1]=-c',
      'initContainers.runtime-init.command[2]=mkdir -p /data/iceberg /data/wal && chmod 755 /data/iceberg /data/wal',
      'initContainers.runtime-init.volumeMounts[0].name=iceberg-state',
      'initContainers.runtime-init.volumeMounts[0].mountPath=/data/iceberg',
      'initContainers.runtime-init.volumeMounts[1].name=wal-state',
      'initContainers.runtime-init.volumeMounts[1].mountPath=/data/wal',

      // Storage connectivity init container
      'initContainers.storage-check.image=curlimages/curl:8.5.0',
      'initContainers.storage-check.command[0]=sh',
      'initContainers.storage-check.command[1]=-c',
      `initContainers.storage-check.command[2]=until curl -sf ${credentials.endpoint} > /dev/null 2>&1; do echo "Waiting for storage endpoint..."; sleep 2; done; echo "Storage endpoint reachable"`,
      'initContainers.storage-check.envFrom[0].secretRef.name=openflare-storage',

      // Iceberg configuration
      'iceberg.enabled=true',
      `iceberg.endpoint=${credentials.endpoint}`,
      `iceberg.bucket=${credentials.bucket}`,
      'iceberg.secretName=openflare-storage',

      // Persistent storage via StatefulSet volumeClaimTemplates
      'persistence.enabled=true',
      'volumeClaimTemplates[0].metadata.name=iceberg-state',
      `volumeClaimTemplates[0].spec.storageClassName=${config.storageClass}`,
      `volumeClaimTemplates[0].spec.resources.requests.storage=${config.icebergStateSize}`,
      'volumeClaimTemplates[0].spec.accessModes[0]=ReadWriteOnce',
      'volumeClaimTemplates[1].metadata.name=wal-state',
      `volumeClaimTemplates[1].spec.storageClassName=${config.storageClass}`,
      `volumeClaimTemplates[1].spec.resources.requests.storage=${config.walSize}`,
      'volumeClaimTemplates[1].spec.accessModes[0]=ReadWriteOnce',
      'persistence.iceberg.mountPath=/data/iceberg',
      'persistence.wal.mountPath=/data/wal',

      // Workerd sidecar
      `workerd.enabled=${config.enableWorkerd}`,
      'workerd.image.repository=cloudflare/workerd',
      'workerd.image.tag=latest',

      // Environment-specific settings
      `env=${env}`,
      'configMapName=openflare-runtime',

      // Resource limits based on environment
      ...(env === 'production' ? [
        'resources.requests.memory=512Mi',
        'resources.requests.cpu=500m',
        'resources.limits.memory=2Gi',
        'resources.limits.cpu=2000m',
      ] : [
        'resources.requests.memory=256Mi',
        'resources.requests.cpu=250m',
        'resources.limits.memory=1Gi',
        'resources.limits.cpu=1000m',
      ]),

      // Startup probe for runtime initialization
      // Gives runtime time to initialize and acquire leader lock
      'startupProbe.enabled=true',
      'startupProbe.path=/startup',
      'startupProbe.initialDelaySeconds=5',
      'startupProbe.periodSeconds=5',
      'startupProbe.failureThreshold=30',
      'startupProbe.timeoutSeconds=3',

      // Liveness probe for runtime health
      'livenessProbe.enabled=true',
      'livenessProbe.path=/health',
      'livenessProbe.periodSeconds=10',
      'livenessProbe.failureThreshold=3',
      'livenessProbe.timeoutSeconds=5',

      // Readiness probe for traffic routing
      'readinessProbe.enabled=true',
      'readinessProbe.path=/ready',
      'readinessProbe.periodSeconds=5',
      'readinessProbe.failureThreshold=3',
      'readinessProbe.timeoutSeconds=3',

      // Leader election configuration for single-writer guarantee
      // Uses Kubernetes Lease objects for coordination
      `leaderElection.enabled=${config.enableLeaderElection !== false}`,
      'leaderElection.resourceName=openflare-leader',
      'leaderElection.resourceNamespace=${namespace}',
      `leaderElection.leaseDuration=${config.leaderLeaseDurationSec || 15}s`,
      `leaderElection.renewDeadline=${config.leaderRenewDeadlineSec || 10}s`,
      `leaderElection.retryPeriod=${config.leaderRetryPeriodSec || 2}s`,

      // RBAC for leader election
      // ServiceAccount needs permissions to get/update Lease objects
      'rbac.create=true',
      'rbac.leaderElection.enabled=true',
      'serviceAccount.create=true',
      'serviceAccount.name=openflare',
    ];

    return values;
  }

  /**
   * Build the Helm upgrade command.
   *
   * @param releaseName - Helm release name
   * @param namespace - Target namespace
   * @param env - Deployment environment
   * @param values - Helm values
   * @returns Complete Helm command string
   */
  private buildHelmCommand(
    releaseName: string,
    namespace: string,
    env: string,
    values: string[]
  ): string {
    const setArgs = values.map(v => `--set ${v}`).join(' ');

    return [
      'helm upgrade --install',
      releaseName,
      './chart',
      `--namespace ${namespace}`,
      `--values ./chart/values-${env}.yaml`,
      setArgs,
      '--wait',
      '--timeout 10m',
    ].join(' ');
  }
}
