import { SecurityError } from '../utils/errors.js';
import fs from 'fs-extra';
import path from 'path';

export class PathValidator {
  constructor(private allowedBasePaths: string[]) {}

  async validate(vaultPath: string, filepath?: string): Promise<void> {
    // 1. Check for path traversal attempts
    if (vaultPath.includes('..') || vaultPath.includes('~')) {
      throw new SecurityError('Path traversal patterns not allowed');
    }

    if (filepath && (filepath.includes('..') || filepath.includes('~'))) {
      throw new SecurityError('Path traversal patterns not allowed in filepath');
    }

    // 2. Resolve to absolute path
    const absolute = path.resolve(vaultPath);

    // 3. Check for symlinks and resolve
    const realPath = await this.resolveSymlinksSecurely(absolute);

    // 4. Check against allowed paths
    const isAllowed = this.allowedBasePaths.some((base) => {
      const resolvedBase = path.resolve(base);
      return realPath.startsWith(resolvedBase);
    });

    if (!isAllowed) {
      throw new SecurityError(`Vault path not in allowed directories: ${realPath}`);
    }

    // 5. Must be valid vault
    if (!(await this.isValidVault(realPath))) {
      throw new SecurityError('Not a valid Obsidian vault');
    }

    // 6. Validate filepath is within vault (if provided)
    if (filepath) {
      const fullFilePath = path.resolve(realPath, filepath);
      if (!fullFilePath.startsWith(realPath)) {
        throw new SecurityError('File path escapes vault directory');
      }
    }
  }

  private async resolveSymlinksSecurely(vaultPath: string): Promise<string> {
    try {
      const stats = await fs.lstat(vaultPath);

      if (stats.isSymbolicLink()) {
        const realPath = await fs.realpath(vaultPath);

        // Validate symlink target
        const isAllowed = this.allowedBasePaths.some((base) => {
          const resolvedBase = path.resolve(base);
          return realPath.startsWith(resolvedBase);
        });

        if (!isAllowed) {
          throw new SecurityError(
            `Symlink target outside allowed paths: ${vaultPath} -> ${realPath}`
          );
        }

        return realPath;
      }

      return path.resolve(vaultPath);
    } catch (error: any) {
      if (error instanceof SecurityError) throw error;
      throw new SecurityError(`Cannot access vault: ${vaultPath}`);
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
}
