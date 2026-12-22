import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function runWorker() {
  let payload;
  try {
    const raw = readFileSync(0, 'utf8');
    payload = JSON.parse(raw);
  } catch (err) {
    process.stdout.write(JSON.stringify({
      passedCount: 0,
      totalCount: 0,
      passed: false,
      failedCase: 'invalid-payload',
      error: err?.message || 'Invalid worker payload'
    }));
    return;
  }

  const fnName = String(payload?.fnName || '');
  const codeStr = String(payload?.codeStr || '');
  const tests = Array.isArray(payload?.tests) ? payload.tests : [];
  const checkMutation = Boolean(payload?.checkMutation);

  if (!/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(fnName)) {
    process.stdout.write(JSON.stringify({
      passedCount: 0,
      totalCount: tests.length,
      passed: false,
      failedCase: 'invalid-fn',
      error: 'Invalid function name'
    }));
    return;
  }

  const ctx = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false }
  });

  let hasFn = false;
  try {
    const wrapped = `(() => {\n${codeStr}\n; return typeof ${fnName} === 'function' ? ${fnName} : null; })()`;
    ctx.__fn = vm.runInContext(wrapped, ctx, { timeout: 60 });
    hasFn = vm.runInContext('typeof __fn === "function"', ctx, { timeout: 10 });
  } catch (err) {
    process.stdout.write(JSON.stringify({
      passedCount: 0,
      totalCount: tests.length,
      passed: false,
      failedCase: 'syntax-or-init',
      error: String(err?.message || 'Syntax/init error').slice(0, 120)
    }));
    return;
  }

  if (!hasFn) {
    process.stdout.write(JSON.stringify({
      passedCount: 0,
      totalCount: tests.length,
      passed: false,
      failedCase: 'missing-fn',
      error: `Function ${fnName} not defined`
    }));
    return;
  }

  const harness = `
    (function() {
      const __norm = v => {
        if (typeof v === 'number') return Object.is(v, -0) ? 0 : v;
        if (Array.isArray(v)) return v.map(__norm);
        return v;
      };
      const __origArgs = JSON.parse(__argsJson);
      const __res = __fn(...__origArgs);
      if (__checkMutation) {
        const __afterJson = JSON.stringify(__norm(__origArgs));
        if (__afterJson !== __argsJson) return 'mutated';
      }
      const __actualJson = JSON.stringify(__norm(__res));
      return __actualJson === __expectedJson ? 'pass' : 'fail';
    })()
  `;

  let passedCount = 0;
  let failedCase = '';
  for (const tc of tests) {
    const label = String(tc?.label || 'case');
    try {
      ctx.__argsJson = JSON.stringify(tc.args);
      ctx.__expectedJson = JSON.stringify(tc.expected);
      ctx.__checkMutation = checkMutation;
      const status = vm.runInContext(harness, ctx, { timeout: 40 });
      if (status === 'pass') {
        passedCount += 1;
      } else if (status === 'mutated') {
        if (!failedCase) failedCase = `${label}:mutated`;
      } else {
        if (!failedCase) failedCase = label;
      }
    } catch {
      if (!failedCase) failedCase = label;
    } finally {
      delete ctx.__argsJson;
      delete ctx.__expectedJson;
      delete ctx.__checkMutation;
    }
  }

  process.stdout.write(JSON.stringify({
    passedCount,
    totalCount: tests.length,
    passed: tests.length > 0 && passedCount === tests.length,
    failedCase,
    error: ''
  }));
}

runWorker();
