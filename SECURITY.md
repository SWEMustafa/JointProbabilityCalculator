# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately to
**statsolverit@gmail.com**. Include the affected URL, reproduction steps, and
the impact you observed. Do not include sensitive details in a public issue.

StatSolver will acknowledge a report, investigate it, contain any active
exposure, and publish a fix or mitigation as appropriate. Good-faith research
that avoids privacy violations, service disruption, and destructive testing is
welcome.

## Current security scope

StatSolver is a static, browser-based application with no user accounts,
uploads, payments, private API, or calculator-input database. Calculator values
are processed in the browser. The last five joint-distribution calculations can
be stored in the visitor's local storage. Hosting, aggregate analytics, and
advertising are provided by Vercel and Google as described in the Privacy &
Cookie Policy.

The principal trust boundaries are user-controlled calculator input, local
storage, browser-rendered output, the static deployment, and third-party hosted
scripts. Private credentials must never be placed in repository files or
browser-delivered code.

## Release controls

Every change should pass the automated calculator, parser, history-tampering,
and DOM-injection tests. Release verification also includes dependency auditing,
static analysis, dependency review, and generation of a CycloneDX software bill
of materials. Dependabot tracks dependency updates. External scripts are pinned
where practical and deployment headers restrict framing, plugins, referrers,
browser capabilities, and insecure requests.

After a security incident, preserve evidence, remove the exposure, rotate any
affected credentials, deploy from a trusted revision, verify the production
site, assess notification duties, and document the root cause and corrective
tests.
