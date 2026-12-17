// Featured buildings the visitor opened from a search card in this tab. A phone tap on such a building counts for its placement
// (`POST /ads/events`); the API answers 404 for a building with no placement, so we only send it for ones we know were featured.
const opened = new Set<string>();

export const rememberFeatured = (buildingId: string) => void opened.add(buildingId);
export const wasFeatured = (buildingId: string) => opened.has(buildingId);
