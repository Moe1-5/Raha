import { productionReadiness } from '../production-readiness.js';
const launch = process.argv.includes('--launch');
const issues = productionReadiness(process.env, launch);
for (const issue of issues) process.stdout.write(`BLOCKED [${issue.check}]: ${issue.message}\n`);
process.stdout.write(issues.length ? `${issues.length} configuration blockers. No changes made.\n`
  : 'Configuration checks passed. This is not launch approval or proof of hosting, backups, email delivery or real payment acceptance.\n');
process.exitCode = issues.length ? 1 : 0;
