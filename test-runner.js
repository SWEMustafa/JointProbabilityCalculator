const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const projectRoot = __dirname;
const html = fs.readFileSync(path.join(projectRoot, 'joint-distribution.html'), 'utf8');
const appSource = fs.readFileSync(path.join(projectRoot, 'script.js'), 'utf8');
const testSource = fs.readFileSync(path.join(projectRoot, 'tests.js'), 'utf8');

const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    url: 'https://statsolver.it.com/joint-distribution'
});

const { window } = dom;
window.console = console;
window.__STAT_SOLVER_TEST_MODE__ = true;
window.eval(appSource);
window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
window.eval(testSource);

const failures = [];
let hardeningCheckCount = 0;
const assert = (condition, message) => {
    hardeningCheckCount++;
    if (condition) {
        console.log(`✅ ${message}`);
    } else {
        console.error(`❌ ${message}`);
        failures.push(message);
    }
};
const evaluate = expression => window.eval(expression);
const hasErrorMessage = text => [...window.document.querySelectorAll('#error-message, .error-message')]
    .some(element => element.textContent.includes(text));

console.log('\nSecurity and edge-case checks');
assert(Number.isNaN(evaluate('parseInput("<script>alert(1)</script>")')), 'Rejects HTML payloads');
assert(Number.isNaN(evaluate('parseInput("0.5<img src=x onerror=alert(1)>")')), 'Rejects numeric-prefix HTML payloads');
assert(Number.isNaN(evaluate('parseInput("\\\"><svg onload=alert(1)>")')), 'Rejects attribute-breaking SVG payloads');
assert(Number.isNaN(evaluate('parseInput("1/2abc")')), 'Rejects malformed fractions');
assert(Number.isNaN(evaluate('parseInput("1//2")')), 'Rejects fractions with multiple separators');
assert(Number.isNaN(evaluate('parseInput("1/0")')), 'Rejects division by zero');
assert(Number.isNaN(evaluate('parseInput("0/0")')), 'Rejects indeterminate fractions');
assert(Number.isNaN(evaluate('parseInput("1e309")')), 'Rejects non-finite values');
assert(Number.isNaN(evaluate(`parseInput("${'9'.repeat(5000)}")`)), 'Rejects overflowing oversized numbers');
assert(evaluate('parseInput("1 / 2")') === 0.5, 'Accepts fractions with surrounding whitespace');
assert(evaluate('parseInput("1e-3")') === 0.001, 'Accepts finite scientific notation');
assert(evaluate('validateProbabilities([[-0.1, 1.1], [0, 0]])') === false, 'Rejects negative and above-one probabilities');
assert(evaluate('validateProbabilities([[0.1, 0.2], [0.3, 0.3999999999999999]])') === true, 'Accepts normal floating-point sum drift');

window.localStorage.setItem('calcHistory', JSON.stringify([{
    timestamp: new Date().toISOString(),
    dimensions: { rows: '<img src=x onerror=alert(1)>', cols: 2 },
    xValues: [0, 1],
    yValues: [0, 1],
    jointDist: [[0.25, 0.25], [0.25, 0.25]],
    covariance: 0,
    correlation: 0
}]));
evaluate('showHistoryModal()');
assert(window.document.querySelectorAll('#history-content img[onerror]').length === 0, 'History rendering does not create injected elements');
assert(evaluate('loadHistory().length') === 0, 'Tampered history entries are discarded');
window.localStorage.clear();

window.document.getElementById('binomial-n').value = '10';
window.document.getElementById('binomial-p').value = '0.5';
evaluate('calculateBinomial()');
assert(window.document.getElementById('bin-mean').textContent === '5', 'Binomial mean is correct');
assert(window.document.getElementById('bin-var').textContent === '2.5', 'Binomial variance is correct');
window.document.getElementById('binomial-n').value = '10trials';
evaluate('calculateBinomial()');
assert(hasErrorMessage('integer between 1 and 1000'), 'Binomial rejects numeric-prefix junk');

window.document.getElementById('geo-p').value = '0.25';
evaluate('calculateGeometric()');
assert(window.document.getElementById('geo-mean').textContent === '4', 'Geometric mean is correct');
assert(window.document.getElementById('geo-var').textContent === '12', 'Geometric variance is correct');

window.document.getElementById('bernoulli-p').value = '0.25';
evaluate('calculateBernoulli()');
const bernoulliValues = [...window.document.querySelectorAll('#bernoulli-stats .quick-stat-value')].map(element => element.textContent);
assert(bernoulliValues[0] === '0.25', 'Bernoulli mean is correct');
assert(bernoulliValues[1] === '0.1875', 'Bernoulli variance is correct');

window.document.getElementById('poisson-lambda').value = '5';
evaluate('calculatePoisson()');
const poissonValues = [...window.document.querySelectorAll('#poisson-stats .quick-stat-value')].map(element => element.textContent);
assert(poissonValues[0] === '5' && poissonValues[1] === '5', 'Poisson mean and variance are correct');
window.document.getElementById('poisson-lambda').value = '5events';
evaluate('calculatePoisson()');
assert(hasErrorMessage('positive number'), 'Poisson rejects numeric-prefix junk');

const originalResult = window.__STAT_SOLVER_TEST_RESULT__;
if (!originalResult?.passed) {
    failures.push('Existing joint-distribution regression suite failed');
}

dom.window.close();

if (failures.length > 0) {
    console.error(`\n${failures.length} automated check(s) failed.`);
    process.exit(1);
}

console.log(`\nAll ${originalResult.totalCount} regression tests and ${hardeningCheckCount} hardening checks passed.`);
