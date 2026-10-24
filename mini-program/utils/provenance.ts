import type { Provenance } from '../types/provenance';
export function imageLabel(value?: Provenance | null, sourceType?: string) {
	if (!value) return sourceType === 'demo' ? 'AI 示意 · 非实地照片' : '图片类型待说明';
	return {
		'ai-illustration': 'AI 示意 · 非实地照片',
		'field-photo': '实地照片（来源见说明）',
		licensed: '授权素材（来源见说明）',
		placeholder: '占位示意',
		unknown: '图片类型待说明',
	}[value.imageType];
}
