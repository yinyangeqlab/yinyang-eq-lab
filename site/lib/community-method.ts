// The current Community reference method. Dependency-free so the scheduler, the private analyzer and the
// public status route all read one value. Each catalog keeps the method it was created under
// (community_catalogs.method_version); results from different methods are never pooled.
// The consent notice ID is separate: site/lib/community-notice.ts.
export const COMMUNITY_METHOD = "uniform-reference-fixed10-v2";
