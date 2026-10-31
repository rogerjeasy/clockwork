import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sortCss } from './sortCss';

describe('sortCss (F1.2: one ordered stylesheet)', () => {
  it('moves at-rules after the base rules they refine, in every CSS asset', () => {
    const asset = {
      type: 'asset',
      source: '@media (width>=30rem){._b{display:revert}}._a{display:none}',
    };
    const chunk = { type: 'chunk', code: '._a{}' };
    const bundle: Record<string, unknown> = { 'style.css': asset, 'index.js': chunk };
    sortCss().generateBundle({}, bundle);
    expect(asset.source.indexOf('._a{')).toBeLessThan(asset.source.indexOf('@media'));
    expect(chunk.code).toBe('._a{}');
  });

  it('runs after Vite has written the stylesheet', () => {
    expect(sortCss().enforce).toBe('post');
  });
});

const PACKAGES = fileURLToPath(new URL('../packages', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist') return [];
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('our own styles and the sorted stylesheet (ADR-34)', () => {
  it('never hide with display: none, which Atlaskit’s width rules override in the static sheet', () => {
    // Compiled injects our cssMap styles at runtime, after the sorted stylesheet; a
    // base `display: none` of ours would share Atlaskit's atomic class and beat its
    // media queries again. Hide with Atlaskit's Show/Hide, or render nothing.
    const offenders = sources(PACKAGES).filter((file) =>
      /display:\s*['"]none['"]/.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
