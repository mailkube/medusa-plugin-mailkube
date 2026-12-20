// Gates the harness on Jest's JSON summary, not on its exit status alone: a Jest run that finds
// fewer specs than expected (a removed file) still exits 0.
//
//   node scripts/check-jest.mjs <expected case count> <jest.json>
//
// It fails unless Jest reports success, nothing failed or was skipped, and exactly the expected
// number of cases passed, each titled `case <N>:` once. Every failure prints one
// `check-jest: FAIL <reason>` line, an unreadable summary included, and one
// `check-jest: failed <title>` line per failed case.
import { readFileSync } from "node:fs";

const [expectedArg, file] = process.argv.slice(2);
const expected = Number(expectedArg);

/** Print one failure line and stop. */
function fail(reason) {
  console.error(`check-jest: FAIL ${reason}`);
  process.exit(1);
}

if (!Number.isInteger(expected) || expected < 1 || !file) {
  fail("usage: check-jest.mjs <expected case count> <jest.json>");
}

let summary;
try {
  summary = JSON.parse(readFileSync(file, "utf8"));
} catch (error) {
  fail(`cannot read ${file}: ${error.message}`);
}

const tests = (summary.testResults ?? []).flatMap((suite) => suite.assertionResults ?? []);
for (const test of tests.filter((entry) => entry.status === "failed")) {
  console.error(`check-jest: failed ${test.fullName ?? test.title}`);
}

if (summary.success !== true) {
  fail(
    `Jest did not report success (${summary.numFailedTests} failed, ${summary.numFailedTestSuites} suites failed)`,
  );
}
if (summary.numFailedTests !== 0 || summary.numPendingTests !== 0) {
  fail(`${summary.numFailedTests} failed and ${summary.numPendingTests} skipped cases`);
}

const passed = tests.filter((entry) => entry.status === "passed");
if (passed.length !== expected) {
  fail(`expected ${expected} passed cases, found ${passed.length}`);
}

const seen = new Set();
for (const test of passed) {
  const number = /\bcase (\d+):/.exec(test.title)?.[1];
  if (number === undefined) {
    fail(`passed case without a "case <N>:" title: ${test.title}`);
  }
  if (seen.has(number)) {
    fail(`case ${number} passed twice`);
  }
  seen.add(number);
}

console.log(`check-jest: ok, ${passed.length} cases`);
