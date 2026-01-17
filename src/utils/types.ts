export interface Config {
  defaultVaultPath?: string;
  vaults?: Record<string, string>;
  security: SecurityConfig;
  features: FeatureConfig;
  logging: LoggingConfig;
}

export interface SecurityConfig {
  allowedVaultPaths: string[];
  allowedHosts: string[];
  allowedPortRange: [number, number];
  rateLimit: RateLimitConfig;
  cacheTtlMs: number;
}

export interface RateLimitConfig {
  global: { requestsPerMinute: number; burstSize: number };
  perVault: { requestsPerMinute: number };
  perOperation: {
    read: { requestsPerMinute: number };
    write: { requestsPerMinute: number };
    command: { requestsPerMinute: number };
  };
}

export interface FeatureConfig {
  autoDiscoverVaults: boolean;
  autoConfigurePaths: boolean;
  cacheEnabled: boolean;
  watchForChanges: boolean;
  maxFileSizeMb: number;
  fileLocking: {
    enabled: boolean;
    timeout: number;
    cleanupInterval: number;
  };
}

export interface LoggingConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
  sanitizeSensitive: boolean;
}

export interface APICredentials {
  apiKey: string;
  port: number;
  insecurePort?: number;
  useSecure: boolean;
  host: string;
  pluginVersion: string;
}

export interface VaultInfo {
  name: string;
  path: string;
  hasRestApi: boolean;
  pluginVersion?: string;
  fileCount?: number;
}

export interface FileContent {
  content: string;
  path: string;
  size: number;
  modified: Date;
  frontmatter?: Record<string, any>;
}

export interface FileInfo {
  path: string;
  name: string;
  isDirectory: boolean;
  size: number;
  modified: Date;
  created: Date;
}

export interface SearchResult {
  path: string;
  matches: SearchMatch[];
  score: number;
}

export interface SearchMatch {
  line: number;
  column: number;
  text: string;
  context: string;
}

export interface Metadata {
  frontmatter?: Record<string, any>;
  tags: string[];
  links: string[];
  backlinks: string[];
  wordCount: number;
  created: Date;
  modified: Date;
}

export interface LockHandle {
  filepath: string;
  type: 'read' | 'write';
  acquiredAt: number;
  release: () => void;
}

export interface ResolvedVault {
  path: string;
  resolvedAs: 'absolute-path' | 'named-vault' | 'relative-path';
  identifier: string;
}

export interface ParsedMarkdown {
  content: string;
  frontmatter?: Record<string, any>;
  links: string[];
  tags: string[];
}
