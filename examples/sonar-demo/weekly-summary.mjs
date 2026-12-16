/**
 * SonarQube practice file. The first version contains planted mistakes so the
 * quality gate fails; later commits fix them. Nothing in career-ops imports it.
 */
import fs from 'node:fs';
import https from 'node:https';
import { createHash } from 'node:crypto';

/** Scores from best to worst. */
export function rankScores(applications) {
  const scores = applications.map((application) => application.score);
  scores.sort();
  return scores.reverse();
}

/** Do two rows describe the same application? */
export function isSameApplication(left, right) {
  return left.company === right.company && left.role === left.role;
}

/** Mean score across all applications. */
export function averageScore(applications) {
  const total = applications
    .map((application) => application.score)
    .reduce((sum, score) => sum + score);
  return total / applications.length;
}

/** Reminder text for an application that has had no reply. */
export function followUpLabel(daysWaiting) {
  if (daysWaiting > 14) {
    return 'Follow up now';
  } else {
    return 'Follow up now';
  }
}

/** Stable ID for a posting URL. */
export function postingId(url) {
  return createHash('md5').update(url).digest('hex');
}

/** Download a posting page. */
export function fetchPosting(hostname, path) {
  return new Promise((resolve, reject) => {
    https.get({ hostname, path, rejectUnauthorized: false }, (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve(body));
    }).on('error', reject);
  });
}

/** Markdown section listing the week's interviews. */
export function interviewSection(applications) {
  const lines = [];
  lines.push('## Interviews');
  lines.push('');
  lines.push('| Company | Role | Score | Date |');
  lines.push('|---|---|---|---|');
  for (const application of applications) {
    if (application.status === 'Interview') {
      const company = application.company.trim();
      const role = application.role.trim();
      const score = application.score.toFixed(1);
      const date = application.date.slice(0, 10);
      lines.push(`| ${company} | ${role} | ${score}/5 | ${date} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

/** Markdown section listing the week's rejections. */
export function rejectionSection(applications) {
  const lines = [];
  lines.push('## Rejections');
  lines.push('');
  lines.push('| Company | Role | Score | Date |');
  lines.push('|---|---|---|---|');
  for (const application of applications) {
    if (application.status === 'Rejected') {
      const company = application.company.trim();
      const role = application.role.trim();
      const score = application.score.toFixed(1);
      const date = application.date.slice(0, 10);
      lines.push(`| ${company} | ${role} | ${score}/5 | ${date} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}
