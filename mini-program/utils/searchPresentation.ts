export interface SearchEmptyContext {
	keyword: string;
	tagLabel: string | null;
	localFilterNoMatch: boolean;
}

export interface SearchEmptyPresentation {
	title: string;
	text: string;
	actionLabel: string;
}

/** User-facing copy for an empty result list; it never infers why the API returned no rows. */
export function searchEmptyPresentation(context: SearchEmptyContext): SearchEmptyPresentation {
	if (context.localFilterNoMatch) {
		return {
			title: '当前结果不符合筛选条件',
			text: '调整生态筛选，或重置筛选条件后再试。',
			actionLabel: '重置筛选',
		};
	}

	const hasKeyword = context.keyword.trim().length > 0;
	const hasTag = !!context.tagLabel;
	if (hasKeyword && hasTag) {
		return {
			title: '当前条件下暂无乡村',
			text: '更换关键词，或清除分类条件后再试。',
			actionLabel: '清除搜索条件',
		};
	}
	if (hasKeyword) {
		return {
			title: '没有找到相关乡村',
			text: '试试其他关键词。',
			actionLabel: '清空关键词',
		};
	}
	if (hasTag) {
		return {
			title: '当前分类暂无乡村',
			text: '可以查看全部乡村，或选择其他特色。',
			actionLabel: '查看全部乡村',
		};
	}
	return {
		title: '暂无乡村资料',
		text: '当前没有可展示的乡村。',
		actionLabel: '',
	};
}
