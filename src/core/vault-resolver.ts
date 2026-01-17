import { Config, ResolvedVault } from '../utils/types.js';
import { VaultNotFoundError, InvalidVaultError, SecurityError } from '../utils/errors.js';
import { PathValidator } from '../security/path-validator.js';
import { ConfigManager } from '../config/manager.js';
import fs from 'fs-extra';
import path from 'path';
import { homedir } from 'os';

export class VaultResolver {
  private pathValidator: PathValidator;
  private configManager?: ConfigManager;

  constructor(private config: Config, configManager?: ConfigManager) {
    this.pathValidator = new PathValidator(config.security.allowedVaultPaths);
    this.configManager = configManager;
  }

  async resolve(identifier: string): Promise<ResolvedVault> {
    // 1. Try as absolute path
    if (path.isAbsolute(identifier)) {
      const resolved = await this.validateAndResolve(identifier);
      return { path: resolved, resolvedAs: 'absolute-path', identifier };
    }

    // 2. Try as named vault
    if (this.config.vaults && this.config.vaults[identifier]) {
      const vaultPath = this.config.vaults[identifier];
      const fullPath = path.isAbsolute(vaultPath)
        ? vaultPath
        : path.join(this.config.defaultVaultPath || '', vaultPath);

      const resolved = await this.validateAndResolve(fullPath);
      return { path: resolved, resolvedAs: 'named-vault', identifier };
    }

    // 3. Try relative to defaultVaultPath
    if (this.config.defaultVaultPath) {
      const candidate = path.join(this.config.defaultVaultPath, identifier);
      if (await this.isValidVault(candidate)) {
        const resolved = await this.validateAndResolve(candidate);
        return { path: resolved, resolvedAs: 'relative-path', identifier };
      }
    }

    // 4. Not found
    throw new VaultNotFoundError(
      `Cannot resolve vault: "${identifier}". ` +
        `Tried: absolute path, named vault, relative to ${this.config.defaultVaultPath}`
    );
  }

  private async validateAndResolve(vaultPath: string): Promise<string> {
    // Resolve symlinks (just resolve, don't validate security yet)
    const realPath = await this.resolveSymlinks(vaultPath);

    // Validate it's a valid vault first (before auto-configuration)
    if (!(await this.isValidVault(realPath))) {
      throw new InvalidVaultError(`Not a valid Obsidian vault: ${vaultPath}`);
    }

    // Try to validate security (handles both vault path and symlink target)
    try {
      await this.pathValidator.validate(realPath);
    } catch (error) {
      // If SecurityError and auto-configure is enabled, try to add the path
      if (
        error instanceof SecurityError &&
        this.configManager &&
        this.config.features.autoConfigurePaths
      ) {
        const parentPath = await this.getSafeParentPath(realPath);

        if (parentPath && this.isSafeToAutoAdd(parentPath)) {
          // Add parent directory to allowed paths
          const wasAdded = this.configManager.addAllowedVaultPath(parentPath);

          if (wasAdded) {
            // Update the path validator with new allowed paths
            const updatedConfig = this.configManager.getConfig();
            this.pathValidator = new PathValidator(
              updatedConfig.security.allowedVaultPaths
            );

            // Update our config reference
            this.config = updatedConfig;

            // Try validation again
            try {
              await this.pathValidator.validate(realPath);
            } catch (retryError) {
              // If still fails, throw original error
              throw error;
            }

            // Save the updated config
            await this.configManager.saveConfig();

            console.error(
              `[AUTO-CONFIG] Added ${parentPath} to allowedVaultPaths`
            );
          } else {
            // Path already exists but validation still failed - throw error
            throw error;
          }
        } else {
          // Not safe to auto-add, throw original error
          throw error;
        }
      } else {
        // Re-throw if not auto-config or not a security error
        throw error;
      }
    }

    return realPath;
  }

  private async resolveSymlinks(vaultPath: string): Promise<string> {
    try {
      const stats = await fs.lstat(vaultPath);

      if (stats.isSymbolicLink()) {
        const realPath = await fs.realpath(vaultPath);
        // Don't validate security here - let validateAndResolve handle it
        // after we've validated it's a vault
        return realPath;
      }

      return path.resolve(vaultPath);
    } catch (error: any) {
      if (error instanceof SecurityError || error instanceof InvalidVaultError) {
        throw error;
      }
      throw new InvalidVaultError(`Cannot access vault: ${vaultPath}`);
    }
  }

  private async isValidVault(vaultPath: string): Promise<boolean> {
    try {
      const obsidianDir = path.join(vaultPath, '.obsidian');
      const stats = await fs.stat(obsidianDir);
      return stats.isDirectory();
    } catch {
      return false;
    }
  }

  /**
   * Get the parent directory of a vault path for adding to allowedVaultPaths
   * Returns parent directory, or null if unsafe
   */
  private async getSafeParentPath(vaultPath: string): Promise<string | null> {
    const resolved = path.resolve(vaultPath);
    const parent = path.dirname(resolved);

    // Don't go above home directory
    const home = homedir();
    if (!parent.startsWith(home)) {
      return null; // Outside home directory - not safe
    }

    return parent;
  }

  /**
   * Check if a path is safe to auto-add
   * Only allow paths under user's home directory
   */
  private isSafeToAutoAdd(pathToAdd: string): boolean {
    const home = homedir();
    const resolved = path.resolve(pathToAdd);

    // Must be under home directory
    if (!resolved.startsWith(home)) {
      return false;
    }

    // Don't allow system directories
    const forbidden = [
      '/System',
      '/Library',
      '/Applications',
      '/usr',
      '/bin',
      '/sbin',
      '/etc',
      '/var',
      '/tmp',
      '/opt',
    ];

    for (const forbiddenPath of forbidden) {
      if (resolved.startsWith(forbiddenPath)) {
        return false;
      }
    }

    return true;
  }
}
