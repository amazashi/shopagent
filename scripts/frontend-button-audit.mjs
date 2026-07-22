#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(target) : entry.name.endsWith('.tsx') ? [target] : [];
  });
}

const problems = [];
let buttonCount = 0;
for (const root of ['apps/web/src', 'apps/admin/src']) {
  for (const file of sourceFiles(root)) {
    const text = readFileSync(file, 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        node.tagName.getText(source) === 'button'
      ) {
        buttonCount += 1;
        const attributes = node.attributes.properties.filter(ts.isJsxAttribute);
        const names = new Set(attributes.map((attribute) => attribute.name.getText(source)));
        const type = attributes.find((attribute) => attribute.name.getText(source) === 'type')
          ?.initializer?.getText(source);
        if (!names.has('onClick') && type !== '"submit"') {
          const position = source.getLineAndCharacterOfPosition(node.getStart(source));
          problems.push(`${file}:${position.line + 1} button has no click or submit action`);
        }
        const click = attributes.find((attribute) => attribute.name.getText(source) === 'onClick');
        if (click) {
          const handler = click.getText(source).replace(/\s+/g, ' ');
          if (/^onClick=\{\(\w+\) => \w+\.stopPropagation\(\)\}$/.test(handler)) {
            const position = source.getLineAndCharacterOfPosition(node.getStart(source));
            problems.push(`${file}:${position.line + 1} button only stops event propagation`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
}

assert.deepEqual(problems, [], problems.join('\n'));
console.log(`[PASS] ${buttonCount} frontend buttons have explicit actions or form submit behavior`);
