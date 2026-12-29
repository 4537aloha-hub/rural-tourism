import type { EcoExperienceResponse, EcoThemeTourResponse } from '../types/ecoExperience';

function displayable(item: EcoExperienceResponse['recommendations'][number]) {
	const hasText = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
	const evidenceAllowed = item.evidenceStatus === 'verified' || item.evidenceStatus === 'demo';
	return (
		item.availability === 'active' &&
		evidenceAllowed &&
		item.dataSource.status === item.evidenceStatus &&
		item.dataSource.reviewStatus !== 'rejected' &&
		hasText(item.experienceType?.name) &&
		hasText(item.resourceName) &&
		hasText(item.recommendationReason)
	);
}

export function visibleEcoExperiences(result: EcoExperienceResponse | null | undefined) {
	return result?.recommendations.filter(displayable).slice(0, 3) ?? [];
}

export function visibleEcoThemes(result: EcoThemeTourResponse | null | undefined) {
	return (
		result?.themes?.flatMap((theme) => {
			const stations = theme.stations.filter(displayable);
			return theme.name.trim() && stations.length ? [{ ...theme, stations }] : [];
		}) ?? []
	);
}

