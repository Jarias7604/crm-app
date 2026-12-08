import test from 'node:test';
import assert from 'node:assert/strict';
import {
  installDomMutationSafety,
  isExternalDomMutationError,
  isStaleChunkError,
} from '../src/utils/domSafety.ts';

function createFakeNodeClass() {
  class FakeNode {
    constructor(name) {
      this.name = name;
      this.parentNode = null;
      this.children = [];
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx === -1) {
        const err = new Error(
          "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node."
        );
        err.name = 'NotFoundError';
        throw err;
      }
      this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    insertBefore(newNode, referenceNode) {
      if (referenceNode && !this.children.includes(referenceNode)) {
        const err = new Error(
          "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node."
        );
        err.name = 'NotFoundError';
        throw err;
      }
      newNode.parentNode = this;
      if (!referenceNode) {
        this.children.push(newNode);
      } else {
        const idx = this.children.indexOf(referenceNode);
        this.children.splice(idx, 0, newNode);
      }
      return newNode;
    }
  }
  return FakeNode;
}

test('installDomMutationSafety prevents NotFoundError when Google Translate wraps text nodes in <font>', () => {
  const FakeNode = createFakeNodeClass();
  assert.equal(installDomMutationSafety(FakeNode), true);
  // Idempotent second call
  assert.equal(installDomMutationSafety(FakeNode), false);

  const div = new FakeNode('div');
  const textNode = new FakeNode('#text');
  div.appendChild(textNode);

  // Simulate Google Translate moving textNode inside <font>
  const font = new FakeNode('font');
  div.children = [font];
  font.parentNode = div;
  font.appendChild(textNode);

  // Without guard this throws NotFoundError (Grecia's exact crash in CotizadorPro)
  const removed = div.removeChild(textNode);
  assert.equal(removed, textNode);

  // Simulate React insertBefore referencing the wrapped node
  const newSpan = new FakeNode('span');
  const inserted = div.insertBefore(newSpan, textNode);
  assert.equal(inserted, newSpan);
});

test('installDomMutationSafety preserves normal removeChild and insertBefore behavior', () => {
  const FakeNode = createFakeNodeClass();
  installDomMutationSafety(FakeNode);

  const parent = new FakeNode('ul');
  const a = new FakeNode('li-a');
  const b = new FakeNode('li-b');
  parent.appendChild(a);
  parent.insertBefore(b, a);
  assert.deepEqual(parent.children.map((c) => c.name), ['li-b', 'li-a']);

  parent.removeChild(b);
  assert.deepEqual(parent.children.map((c) => c.name), ['li-a']);
  assert.equal(b.parentNode, null);
});

test('isExternalDomMutationError detects English and Chrome-translated Spanish removeChild errors', () => {
  assert.equal(
    isExternalDomMutationError(
      new Error("NotFoundError: error al ejecutar 'removeChild' en 'Node': El nodo que se va a eliminar no es un hijo de este nodo.")
    ),
    true
  );
  assert.equal(
    isExternalDomMutationError(
      new Error("Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.")
    ),
    true
  );
  assert.equal(isExternalDomMutationError(new Error('Network timeout')), false);
});

test('isStaleChunkError detects Vite and dynamic import chunk errors', () => {
  assert.equal(isStaleChunkError(new Error('Failed to fetch dynamically imported module: https://ariascrm.com/assets/x.js')), true);
  assert.equal(isStaleChunkError(new Error('ChunkLoadError: Loading chunk 42 failed')), true);
  assert.equal(isStaleChunkError(new Error('TypeError: undefined is not a function')), false);
});
