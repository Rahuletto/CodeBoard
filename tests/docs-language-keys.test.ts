// Regression: `/docs/npm`, `/docs/ping`, `/docs/save`, `/docs/fetch` and
// `/docs/teapot` 500'd on Workers SSR with
//   TypeError: $3.shell is not a function
// where `$3` was the minified `langs` binding from
// `@uiw/codemirror-extensions-langs`. That package exposes `bash`, `sh`,
// `ksh`, `nsh` — but NOT `shell`. Every docs page that called `langs.shell()`
// threw during render; `/docs` (which calls none) stayed 200.
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { langs } from '@uiw/codemirror-extensions-langs';

const docsDir = join(import.meta.dir, '..', 'pages', 'docs');
const docsFiles = readdirSync(docsDir).filter((f) => f.endsWith('.tsx'));
const languageKeys = langs as unknown as Record<string, unknown>;

describe('docs SSR language extensions', () => {
  it('every langs.<key>() used by a docs page is a real language factory', () => {
    const used = new Set<string>();
    for (const file of docsFiles) {
      const source = readFileSync(join(docsDir, file), 'utf8');
      for (const match of source.matchAll(/langs\.([A-Za-z0-9_]+)\s*\(/g)) {
        const key = match[1]!;
        used.add(key);
        expect(
          typeof languageKeys[key],
          `${file}: langs.${key} must be a function`,
        ).toBe('function');
      }
    }
    expect(used.size).toBeGreaterThan(0);
    // These three names are NOT keys of `langs` in the locked dependency.
    for (const invalid of ['shell', 'javascript', 'typescript']) {
      expect(used.has(invalid), `langs.${invalid}() must not be used`).toBe(false);
    }
    for (const valid of ['bash', 'js', 'ts', 'json']) {
      expect(used.has(valid), `langs.${valid}() should be used`).toBe(true);
    }
  });

  it('keeps the shell-snippet pages backed by an existing shell language', () => {
    for (const file of [
      'npm.tsx',
      'ping.tsx',
      'save.tsx',
      'fetch.tsx',
      'teapot.tsx',
    ]) {
      const source = readFileSync(join(docsDir, file), 'utf8');
      expect(source).toContain('langs.bash()');
      expect(source).not.toContain('langs.shell()');
      expect(source).not.toContain('langs.javascript()');
      expect(source).not.toContain('langs.typescript()');
    }
  });
});
