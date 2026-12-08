// Root local check. There is no CI: this is the gate. Run it before every push.
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { javaMajor } from './java.mjs';

const steps = [
  ['format', ['npm', 'run', 'format:check']],
  ['lint', ['npm', 'run', 'lint']],
  ['typecheck', ['npm', 'run', 'typecheck']],
  ['unit tests', ['npm', 'test']],
  ['script tests (Android policy)', ['npx', 'vitest', 'run', '--root', 'scripts']],
  ['android config', ['npm', 'run', 'validate:android']],
];

const skipRules = process.env.KINWREN_SKIP_RULES === '1';
if (!skipRules) {
  if (javaMajor() < 21) {
    console.error(
      'Java 21+ is required for the Firestore emulator rules tests and was not found on PATH.\n' +
        'Install a JDK 21 and retry. To skip the rules tests on purpose, set KINWREN_SKIP_RULES=1\n' +
        '(the result is then NOT a full check and must not be reported as one).',
    );
    process.exit(1);
  }
  appendFileSync('firebase-debug.log', ''); // the Firebase CLI wants a writable log file
  steps.push(['firestore rules (emulator)', ['npm', 'run', 'test:rules']]);
} else {
  console.warn('!! KINWREN_SKIP_RULES=1: Firestore rules tests SKIPPED. This is a partial check.');
}

for (const [name, [cmd, ...args]] of steps) {
  console.log(`\n== ${name}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\nCheck FAILED at: ${name}`);
    process.exit(r.status ?? 1);
  }
}
console.log(`\nAll checks passed${skipRules ? ' (rules tests skipped)' : ''}.`);
