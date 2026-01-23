{{/*
=============================================================================
OpenFlare Helm Chart - Template Helpers
=============================================================================
This file contains reusable template helpers for consistent resource naming,
labeling, and configuration across all Kubernetes resources.
=============================================================================
*/}}

{{/*
Expand the name of the chart.
*/}}
{{- define "openflare.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
We truncate at 63 chars because some Kubernetes name fields are limited to this (by the DNS naming spec).
If release name contains chart name it will be used as a full name.
*/}}
{{- define "openflare.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "openflare.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
=============================================================================
LABELS - Common labeling patterns for consistency
=============================================================================
*/}}

{{/*
Common labels - applied to all resources
*/}}
{{- define "openflare.labels" -}}
helm.sh/chart: {{ include "openflare.chart" . }}
{{ include "openflare.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: openflare
{{- with .Values.commonLabels }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{/*
Selector labels - used for pod selection (must be immutable)
*/}}
{{- define "openflare.selectorLabels" -}}
app.kubernetes.io/name: {{ include "openflare.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/component: server
{{- end }}

{{/*
Pod labels - includes selector labels plus additional pod-specific labels
*/}}
{{- define "openflare.podLabels" -}}
{{ include "openflare.selectorLabels" . }}
{{- with .Values.podLabels }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{/*
Metadata labels for network policy targets
*/}}
{{- define "openflare.networkPolicyLabels" -}}
app.kubernetes.io/name: {{ include "openflare.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
=============================================================================
NAMES - Resource naming helpers
=============================================================================
*/}}

{{/*
Create the name of the service account to use
*/}}
{{- define "openflare.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "openflare.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Create the name of the secret to use
*/}}
{{- define "openflare.secretName" -}}
{{- if .Values.secrets.existingSecret }}
{{- .Values.secrets.existingSecret }}
{{- else }}
{{- include "openflare.fullname" . }}-secrets
{{- end }}
{{- end }}

{{/*
Create the name of the configmap
*/}}
{{- define "openflare.configMapName" -}}
{{- include "openflare.fullname" . }}-config
{{- end }}

{{/*
Create the name of the role to use for RBAC
*/}}
{{- define "openflare.roleName" -}}
{{- include "openflare.fullname" . }}-role
{{- end }}

{{/*
Create the name of the role binding
*/}}
{{- define "openflare.roleBindingName" -}}
{{- include "openflare.fullname" . }}-rolebinding
{{- end }}

{{/*
Create the name of the network policy
*/}}
{{- define "openflare.networkPolicyName" -}}
{{- include "openflare.fullname" . }}-netpol
{{- end }}

{{/*
Create the name of the PDB
*/}}
{{- define "openflare.pdbName" -}}
{{- include "openflare.fullname" . }}-pdb
{{- end }}

{{/*
=============================================================================
ANNOTATIONS - Common annotation patterns
=============================================================================
*/}}

{{/*
Common pod annotations
*/}}
{{- define "openflare.podAnnotations" -}}
{{- with .Values.podAnnotations }}
{{ toYaml . }}
{{- end }}
{{- if .Values.prometheus.enabled }}
prometheus.io/scrape: "true"
prometheus.io/port: "{{ .Values.service.port }}"
prometheus.io/path: "/metrics"
{{- end }}
{{- end }}

{{/*
Checksum annotations for config/secret changes to trigger pod restarts
*/}}
{{- define "openflare.checksumAnnotations" -}}
checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
{{- if include "openflare.createSecret" . }}
checksum/secret: {{ include (print $.Template.BasePath "/secret.yaml") . | sha256sum }}
{{- end }}
{{- end }}

{{/*
=============================================================================
CONDITIONALS - Helper functions for conditional logic
=============================================================================
*/}}

{{/*
Return true if a secret should be created
*/}}
{{- define "openflare.createSecret" -}}
{{- if and .Values.secrets.create (not .Values.secrets.existingSecret) }}
{{- true }}
{{- end }}
{{- end }}

{{/*
Return true if RBAC resources should be created
*/}}
{{- define "openflare.createRbac" -}}
{{- if and .Values.rbac.create .Values.serviceAccount.create }}
{{- true }}
{{- end }}
{{- end }}

{{/*
Return true if network policy should be created
*/}}
{{- define "openflare.createNetworkPolicy" -}}
{{- if .Values.networkPolicy.enabled }}
{{- true }}
{{- end }}
{{- end }}

{{/*
Return true if PDB should be created
*/}}
{{- define "openflare.createPdb" -}}
{{- if and .Values.podDisruptionBudget.enabled (gt (int .Values.replicaCount) 1) }}
{{- true }}
{{- end }}
{{- end }}

{{/*
=============================================================================
IMAGE - Image-related helpers
=============================================================================
*/}}

{{/*
Return the image name with registry, repository, and tag
*/}}
{{- define "openflare.image" -}}
{{- $registry := .Values.image.registry | default "" -}}
{{- $repository := .Values.image.repository -}}
{{- $tag := .Values.image.tag | default .Chart.AppVersion -}}
{{- if $registry }}
{{- printf "%s/%s:%s" $registry $repository $tag }}
{{- else }}
{{- printf "%s:%s" $repository $tag }}
{{- end }}
{{- end }}

{{/*
Return the image pull policy
*/}}
{{- define "openflare.imagePullPolicy" -}}
{{- .Values.image.pullPolicy | default "IfNotPresent" }}
{{- end }}

{{/*
=============================================================================
SECURITY - Security context helpers
=============================================================================
*/}}

{{/*
Return pod security context
*/}}
{{- define "openflare.podSecurityContext" -}}
{{- with .Values.podSecurityContext }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{/*
Return container security context
*/}}
{{- define "openflare.containerSecurityContext" -}}
{{- with .Values.securityContext }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{/*
=============================================================================
PROBES - Health check probe helpers
=============================================================================
*/}}

{{/*
Return liveness probe configuration
*/}}
{{- define "openflare.livenessProbe" -}}
{{- with .Values.livenessProbe }}
livenessProbe:
  httpGet:
    path: {{ .httpGet.path }}
    port: {{ .httpGet.port }}
  initialDelaySeconds: {{ .initialDelaySeconds }}
  periodSeconds: {{ .periodSeconds }}
  timeoutSeconds: {{ .timeoutSeconds }}
  failureThreshold: {{ .failureThreshold }}
  successThreshold: {{ .successThreshold }}
{{- end }}
{{- end }}

{{/*
Return readiness probe configuration
*/}}
{{- define "openflare.readinessProbe" -}}
{{- with .Values.readinessProbe }}
readinessProbe:
  httpGet:
    path: {{ .httpGet.path }}
    port: {{ .httpGet.port }}
  initialDelaySeconds: {{ .initialDelaySeconds }}
  periodSeconds: {{ .periodSeconds }}
  timeoutSeconds: {{ .timeoutSeconds }}
  failureThreshold: {{ .failureThreshold }}
  successThreshold: {{ .successThreshold }}
{{- end }}
{{- end }}
