/** The five data choices. The agreement, My Data, You and the privacy page call them by the same names. */
export const DATA_CHOICES = {
  participation: { name: "Participation", hint: "Share test results and ratings." },
  monitoring: { name: "Live Activity Monitoring", hint: "Admin sees your account, pages, tests and times for 30 days." },
  songDetails: { name: "Song Details", hint: "Share tags and a file fingerprint. Audio stays on your device." },
  personalResults: { name: "Personal Test Results", hint: "Votes stay private. Reviewed group summaries may be public." },
  privateSync: { name: "Private Sync", hint: "Save a server copy for your approved devices." },
} as const;
