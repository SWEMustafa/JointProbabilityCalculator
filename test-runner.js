const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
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
const vercelConfig = JSON.parse(fs.readFileSync(path.join(projectRoot, 'vercel.json'), 'utf8'));
const securityHeaders = vercelConfig.headers.flatMap(rule => rule.headers);
const csp = securityHeaders.find(header => header.key === 'Content-Security-Policy')?.value || '';
const scriptDirective = csp.split(';').find(directive => directive.trim().startsWith('script-src')) || '';
const hashSource = (algorithm, value) => `'${algorithm}-${crypto.createHash(algorithm).update(value).digest('base64')}'`;

assert(scriptDirective.includes("'strict-dynamic'") && !scriptDirective.includes("'unsafe-inline'"), 'CSP uses a strict script policy');

let allInlineScriptsAuthorized = true;
let allEventHandlersAuthorized = scriptDirective.includes("'unsafe-hashes'");
let allExternalScriptsPinned = true;
let allLocalIntegrityHashesCurrent = true;
let allPublicPagesDeclareAdSenseAccount = true;
let calculatorPagesUseAutoAdsOnly = true;
let calculatorPagesHaveSubstantiveGuides = true;
let allPublicPagesHaveReviewMetadata = true;
let allInternalLinksResolve = true;
let allRoutesHaveVercelRewrites = true;
let sitemapMatchesPublicRoutes = true;
let noLegacyBrandingRemains = true;
const htmlFiles = fs.readdirSync(projectRoot).filter(file => file.endsWith('.html'));
const publicPageFiles = new Set([
    'index.html',
    'joint-distribution.html',
    'binomial-distribution.html',
    'geometric-distribution.html',
    'poisson-distribution.html',
    'bernoulli-distribution.html',
    'probability-distributions.html',
    'methodology.html',
    'about.html',
    'contact.html',
    'privacy.html',
    'terms.html'
]);
const routeToFile = new Map([
    ['/', 'index.html'],
    ['/joint-distribution', 'joint-distribution.html'],
    ['/binomial-distribution', 'binomial-distribution.html'],
    ['/geometric-distribution', 'geometric-distribution.html'],
    ['/poisson-distribution', 'poisson-distribution.html'],
    ['/bernoulli-distribution', 'bernoulli-distribution.html'],
    ['/probability-distributions', 'probability-distributions.html'],
    ['/methodology', 'methodology.html'],
    ['/about', 'about.html'],
    ['/contact', 'contact.html'],
    ['/privacy', 'privacy.html'],
    ['/terms', 'terms.html']
]);
const calculatorFiles = new Set([
    'joint-distribution.html',
    'binomial-distribution.html',
    'geometric-distribution.html',
    'bernoulli-distribution.html',
    'poisson-distribution.html'
]);
for (const file of htmlFiles) {
    const source = fs.readFileSync(path.join(projectRoot, file), 'utf8');
    const pageDom = new JSDOM(source);
    const pageDocument = pageDom.window.document;

    if (file !== 'googled4c9fa28af5ed421.html') {
        const accountMeta = pageDocument.querySelector('meta[name="google-adsense-account"]');
        if (accountMeta?.content !== 'ca-pub-3219678174256241') {
            allPublicPagesDeclareAdSenseAccount = false;
        }
    }

    if (publicPageFiles.has(file)) {
        const title = pageDocument.querySelector('title')?.textContent.trim();
        const description = pageDocument.querySelector('meta[name="description"]')?.content.trim();
        const canonical = pageDocument.querySelector('link[rel="canonical"]')?.href;
        const author = pageDocument.querySelector('meta[name="author"]')?.content.trim();
        const ogTitle = pageDocument.querySelector('meta[property="og:title"]')?.content.trim();
        const ogDescription = pageDocument.querySelector('meta[property="og:description"]')?.content.trim();
        const twitterTitle = pageDocument.querySelector('meta[name="twitter:title"]')?.content.trim();
        const twitterDescription = pageDocument.querySelector('meta[name="twitter:description"]')?.content.trim();
        if (!title || !description || !canonical || !author || !ogTitle || !ogDescription
            || !twitterTitle || !twitterDescription || !canonical.startsWith('https://statsolver.it.com/')) {
            allPublicPagesHaveReviewMetadata = false;
        }

        pageDocument.querySelectorAll('a[href]').forEach(anchor => {
            const href = anchor.getAttribute('href') || '';
            if (!href.startsWith('/') || href.startsWith('//')) return;
            const targetPath = href.split(/[?#]/, 1)[0] || '/';
            if (targetPath.endsWith('.md')) {
                if (!fs.existsSync(path.join(projectRoot, targetPath.slice(1)))) allInternalLinksResolve = false;
                return;
            }
            const targetFile = routeToFile.get(targetPath);
            if (!targetFile || !fs.existsSync(path.join(projectRoot, targetFile))) allInternalLinksResolve = false;
        });
    }

    if (calculatorFiles.has(file)) {
        const guideWords = (pageDocument.querySelector('.calculator-education')?.textContent || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean).length;
        if (!pageDocument.body.classList.contains('calculator-page') || pageDocument.querySelector('.adsbygoogle')) {
            calculatorPagesUseAutoAdsOnly = false;
        }
        if (guideWords < 300 || pageDocument.querySelectorAll('.calculator-education h2, .calculator-education h3').length < 5) {
            calculatorPagesHaveSubstantiveGuides = false;
        }
    }

    pageDocument.querySelectorAll('script').forEach(script => {
        if (script.src) {
            const integrityHashes = (script.getAttribute('integrity') || '').trim().split(/\s+/).filter(Boolean);
            if (integrityHashes.length === 0 || !integrityHashes.every(hash => scriptDirective.includes(`'${hash}'`))) {
                allExternalScriptsPinned = false;
            }

            const sourcePath = script.getAttribute('src');
            if (sourcePath?.startsWith('/')) {
                const localFile = path.join(projectRoot, sourcePath);
                const localSource = fs.readFileSync(localFile);
                if (!integrityHashes.some(hash => {
                    const [algorithm, expected] = hash.split('-', 2);
                    return crypto.createHash(algorithm).update(localSource).digest('base64') === expected;
                })) {
                    allLocalIntegrityHashesCurrent = false;
                }
            }
        } else if (script.textContent.trim()) {
            if (!scriptDirective.includes(hashSource('sha256', script.textContent))) {
                allInlineScriptsAuthorized = false;
            }
        }
    });

    pageDocument.querySelectorAll('*').forEach(element => {
        [...element.attributes].forEach(attribute => {
            if (attribute.name.startsWith('on') && !scriptDirective.includes(hashSource('sha256', attribute.value))) {
                allEventHandlersAuthorized = false;
            }
        });
    });
    pageDom.window.close();
}

for (const file of publicPageFiles) {
    if (!fs.existsSync(path.join(projectRoot, file))) allRoutesHaveVercelRewrites = false;
}
const rewriteSources = new Set((vercelConfig.rewrites || []).map(rule => rule.source));
for (const route of routeToFile.keys()) {
    if (route !== '/' && !rewriteSources.has(route)) allRoutesHaveVercelRewrites = false;
}

const sitemapSource = fs.readFileSync(path.join(projectRoot, 'sitemap.xml'), 'utf8');
const sitemapRoutes = [...sitemapSource.matchAll(/<loc>https:\/\/statsolver\.it\.com([^<]*)<\/loc>/g)]
    .map(match => match[1] || '/');
const publicRoutes = [...routeToFile.keys()];
if (sitemapRoutes.length !== publicRoutes.length || publicRoutes.some(route => !sitemapRoutes.includes(route))) {
    sitemapMatchesPublicRoutes = false;
}

noLegacyBrandingRemains = [...htmlFiles, 'ads.txt', 'robots.txt', 'sitemap.xml']
    .every(file => !fs.readFileSync(path.join(projectRoot, file), 'utf8').match(/SolveStat|© 2025|2025/));

assert(allInlineScriptsAuthorized, 'CSP authorizes every static inline script by hash');
assert(allEventHandlersAuthorized, 'CSP authorizes only exact legacy event handlers');
assert(allExternalScriptsPinned, 'Every parser-loaded script has matching SRI and CSP hashes');
assert(allLocalIntegrityHashesCurrent, 'Local script integrity hashes match current file contents');
assert(allPublicPagesDeclareAdSenseAccount, 'Every public page declares the verified AdSense publisher account');
assert(allPublicPagesHaveReviewMetadata, 'Every reviewable page has author, description, canonical, Open Graph, and X metadata');
assert(allInternalLinksResolve, 'Every internal HTML link resolves to a checked route or repository asset');
assert(allRoutesHaveVercelRewrites, 'Every clean public route maps to its static HTML file in Vercel configuration');
assert(sitemapMatchesPublicRoutes, 'Sitemap contains exactly the reviewable public routes');
assert(noLegacyBrandingRemains, 'No stale SolveStat or 2025 branding remains in public site files');
assert(calculatorPagesUseAutoAdsOnly, 'Calculator pages use Auto ads without manual ad slots');
assert(calculatorPagesHaveSubstantiveGuides, 'Every calculator has a substantive distribution-specific guide');
assert(
    fs.readFileSync(path.join(projectRoot, 'ads.txt'), 'utf8').trim()
        === 'google.com, pub-3219678174256241, DIRECT, f08c47fec0942fa0',
    'ads.txt authorizes the configured Google publisher account'
);
assert(!/onclick=/.test(appSource), 'Generated result markup contains no inline click handlers');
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
window.document.getElementById('bin-mean').click();
assert(window.document.getElementById('work-content').textContent.includes('Binomial Mean'), 'Delegated explanation controls work without inline handlers');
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
