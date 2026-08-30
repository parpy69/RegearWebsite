/** DOM id / URL hash helpers for return-to-submission focus on thread pages. */

export function submissionDomId(submissionId: string): string {
  return `sub-${submissionId}`;
}

/** Append `#sub-<id>` for officer return-to-thread focus. */
export function withSubmissionFocusHash(
  threadHref: string,
  submissionId: string,
): string {
  const base = threadHref.split("#")[0];
  return `${base}#${submissionDomId(submissionId)}`;
}
