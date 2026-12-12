import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeUsage } from './usage.js';

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.className = '';
    this.textContent = '';
    this.children = [];
    this.attributes = new Map();
    this.dataset = {};
    this.style = {};
    this.hidden = false;
  }

  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  prepend(node) { this.children.unshift(node); }
  addEventListener() {}
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  cloneNode() { return new FakeElement(this.tagName); }
}

test('does not insert the trial banner when a Reach trial is active', () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const previousCustomEvent = globalThis.CustomEvent;
  const appMain = new FakeElement('main');
  const usagePanel = new FakeElement('div');
  const icon = new FakeElement('svg');

  globalThis.document = {
    createElement: (tagName) => new FakeElement(tagName),
    createDocumentFragment: () => new FakeElement('#fragment'),
    querySelectorAll: (selector) => selector === '[data-usage-panel]' ? [usagePanel] : [],
    querySelector: (selector) => selector === '.app-main' ? appMain : icon,
  };
  globalThis.window = {
    addEventListener() {},
    dispatchEvent() {},
    CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
  };
  globalThis.CustomEvent = globalThis.window.CustomEvent;

  try {
    const usage = initializeUsage();
    usage.setUser({ uid: 'trial-user' });
    usage.setAccess({ available: true, plan: 'Reach', planStatus: 'trialing', accessUntil: '2026-12-24T00:00:00.000Z' });

    assert.equal(appMain.children.some((node) => node.className === 'plan-access-notice'), false);
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
    if (previousCustomEvent === undefined) delete globalThis.CustomEvent;
    else globalThis.CustomEvent = previousCustomEvent;
  }
});
