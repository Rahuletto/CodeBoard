// Regression: the home editor had an empty band below the LOGS pane.
// `.codeWrapper` is a fixed 88vh box, but the Allotment inside it was pinned
// to a hardcoded 77vh / 69vh (mobile). With block layout the ~11vh remainder
// was unreachable blank wrapper background. The Allotment must instead be a
// flex child that consumes the wrapper's remaining height, so pane resizing
// keeps working at every viewport / in fullscreen (.zen).
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const stylesDir = join(import.meta.dir, '..', 'styles');
const globals = readFileSync(join(stylesDir, 'globals.css'), 'utf8');
const mobile = readFileSync(join(stylesDir, 'mobile.css'), 'utf8');
const home = readFileSync(
  join(import.meta.dir, '..', 'pages', 'index.tsx'),
  'utf8',
);

function block(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{`).exec(css);
  expect(match, `missing CSS rule ${selector}`).not.toBeNull();
  const open = css.indexOf('{', match!.index);
  const close = css.indexOf('}', open);
  return css.slice(open, close);
}

const allotmentSelector = '.allotment-module_splitView__L-yRc';

describe('home editor layout', () => {
  it('fills the fixed-height wrapper with a flex column', () => {
    const wrapper = block(globals, '.codeWrapper');
    expect(wrapper).toContain('height: 88vh');
    expect(wrapper).toContain('display: flex');
    expect(wrapper).toContain('flex-direction: column');
    expect(block(globals, '.file-holder')).toContain('flex: 0 0 auto');
  });

  it('sizes the Allotment from remaining space, not a hardcoded viewport height', () => {
    const desktop = block(globals, allotmentSelector);
    expect(desktop).toContain('flex: 1 1 auto');
    expect(desktop).toContain('min-height: 0');
    expect(desktop).not.toMatch(/height:\s*\d+vh/);

    const phone = block(mobile, allotmentSelector);
    expect(phone).toContain('flex: 1 1 auto');
    expect(phone).not.toMatch(/height:\s*\d+vh/);
  });

  it('does not reserve phantom bottom padding below the mobile editor', () => {
    const wrapper = block(mobile, '.codeWrapper');
    // Guard that we are checking the mobile wrapper rule, which keeps its
    // border / margin / radius treatment; only the stale 100px pad goes away.
    expect(wrapper).toContain('border-bottom: 5px solid var(--background-dark)');
    const padding = /padding-bottom:\s*([^;}]+)/.exec(wrapper);
    if (padding) {
      const value = padding[1].trim();
      expect(
        Number.parseFloat(value),
        'mobile .codeWrapper must not reserve positive padding-bottom',
      ).toBe(0);
    }
  });

  it('keeps the resizable two-pane editor shape on the home page', () => {
    expect(home).toContain('<div className="codeWrapper">');
    expect(home).toContain('<Allotment vertical={true} defaultSizes={[420, 80]}>');
    expect(home).toContain('<Allotment.Pane minSize={62} maxSize={420}>');
    expect(home).toContain('<Allotment.Pane minSize={80} className={styles.outputPane}>');
  });
});
