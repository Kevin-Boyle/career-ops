/**
 * SonarQube practice file. The first version contains planted mistakes so the
 * quality gate fails; later commits fix them. Nothing in career-ops imports it.
 */
import https from 'node:https';
import { createHash } from 'node:crypto';

/** Scores from best to worst. */
export function rankScores(applications) {
  return applications
    .map((application) => application.score)
    .sort((a, b) => b - a);
}

/** Do two rows describe the same application? */
export function isSameApplication(left, right) {
  return left.company === right.company && left.role === right.role;
}

/** Mean score across all applications, or null when there are none. */
export function averageScore(applications) {
  if (applications.length === 0) return null;
  const total = applications
    .map((application) => application.score)
    .reduce((sum, score) => sum + score, 0);
  return total / applications.length;
}

/** Reminder text for an application that has had no reply. */
export function followUpLabel(daysWaiting) {
  return daysWaiting > 14 ? 'Follow up now' : 'Wait for a reply';
}

/** Stable ID for a posting URL. */
export function postingId(url) {
  return createHash('sha256').update(url).digest('hex');
}

/** Download a posting page. */
export function fetchPosting(hostname, path) {
  return new Promise((resolve, reject) => {
    https.get({ hostname, path }, (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve(body));
    }).on('error', reject);
  });
}

/** Markdown table of the applications that have one status. */
function statusSection(title, status, applications) {
  const rows = applications
    .filter((application) => application.status === status)
    .map(({ company, role, score, date }) => (
      `| ${company.trim()} | ${role.trim()} | ${score.toFixed(1)}/5 | ${date.slice(0, 10)} |`
    ));
  return [
    `## ${title}`,
    '',
    '| Company | Role | Score | Date |',
    '|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

/** Markdown section listing the week's interviews. */
export function interviewSection(applications) {
  return statusSection('Interviews', 'Interview', applications);
}

/** Markdown section listing the week's rejections. */
export function rejectionSection(applications) {
  return statusSection('Rejections', 'Rejected', applications);
}
