export type TableAlignment = 'left' | 'center' | 'right';

export type MarkdownBlock =
	| {
			type: 'html';
			html: string;
	  }
	| {
			type: 'table';
			headers: string[];
			alignments: TableAlignment[];
			rows: string[][];
	  }
	| {
			type: 'code';
			language: string;
			code: string;
	  };

const HEADING_STYLES: Record<number, string> = {
	1: 'font-size:16px;font-weight:700;color:#1a241e;line-height:1.4;margin:10px 0 6px;',
	2: 'font-size:15px;font-weight:700;color:#1a241e;line-height:1.45;margin:10px 0 5px;',
	3: 'font-size:14px;font-weight:600;color:#23352b;line-height:1.45;margin:8px 0 4px;',
	4: 'font-size:13.5px;font-weight:600;color:#2d4036;line-height:1.45;margin:6px 0 4px;',
};

const PARAGRAPH_STYLE =
	'margin:6px 0;font-size:14px;line-height:1.68;color:#27302b;word-break:break-word;';
const LIST_STYLE =
	'margin:6px 0;padding-left:18px;font-size:14px;line-height:1.65;color:#27302b;';
const LIST_ITEM_STYLE = 'margin:3px 0;word-break:break-word;';
const BLOCKQUOTE_STYLE =
	'margin:8px 0;padding:6px 10px;border-left:3px solid #6eb08b;background-color:#f4f8f5;border-radius:0 6px 6px 0;color:#4a5a51;font-size:13.5px;line-height:1.6;';
const HR_STYLE = 'border:none;border-top:1px solid #e6ece8;margin:10px 0;';
const INLINE_CODE_STYLE =
	'display:inline-block;padding:1px 6px;margin:0 2px;border-radius:5px;background-color:#eff4f0;color:#235c3f;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.45;word-break:break-all;';
const STRONG_STYLE = 'font-weight:600;color:#1a2b22;';
const LINK_STYLE = 'color:#2b7550;text-decoration:underline;';
const DEL_STYLE = 'text-decoration:line-through;color:#86909c;';

export function escapeHtml(raw: string): string {
	return raw
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

export function renderInlineMarkdown(raw: string): string {
	if (!raw) return '';

	const codeTokens: string[] = [];
	const withPlaceholders = raw.replace(/`([^`\n]+)`/g, (_match, code: string) => {
		const index = codeTokens.length;
		codeTokens.push(`<code style="${INLINE_CODE_STYLE}">${escapeHtml(code)}</code>`);
		return `\u0000CODE${index}\u0000`;
	});

	let html = escapeHtml(withPlaceholders);

	// 链接 [text](https://...)
	html = html.replace(
		/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
		(_match, label: string) => `<span style="${LINK_STYLE}">${label}</span>`,
	);

	// 加粗 **text** 或 __text__
	html = html.replace(
		/\*\*([^*\n]+?)\*\*/g,
		(_match, content: string) => `<strong style="${STRONG_STYLE}">${content}</strong>`,
	);
	html = html.replace(
		/__([^_\n]+?)__/g,
		(_match, content: string) => `<strong style="${STRONG_STYLE}">${content}</strong>`,
	);

	// 删除线 ~~text~~
	html = html.replace(
		/~~([^~\n]+?)~~/g,
		(_match, content: string) => `<del style="${DEL_STYLE}">${content}</del>`,
	);

	// 斜体 *text*（避免误伤数学乘号或列表符号）
	html = html.replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');

	// 还原行内代码
	html = html.replace(/\u0000CODE(\d+)\u0000/g, (_match, indexStr: string) => {
		const idx = Number(indexStr);
		return codeTokens[idx] ?? '';
	});

	return html;
}

function splitTableRow(line: string): string[] {
	let trimmed = line.trim();
	if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
	if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
	return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
	const cells = splitTableRow(trimmed);
	if (cells.length === 0) return false;
	return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseTableAlignments(line: string): TableAlignment[] {
	return splitTableRow(line).map((cell) => {
		const left = cell.startsWith(':');
		const right = cell.endsWith(':');
		if (left && right) return 'center';
		if (right) return 'right';
		return 'left';
	});
}

function isTableStart(lines: string[], index: number): boolean {
	if (index + 1 >= lines.length) return false;
	const headerLine = lines[index].trim();
	const sepLine = lines[index + 1].trim();
	if (!headerLine.includes('|')) return false;
	if (!isTableSeparatorLine(sepLine)) return false;
	const headers = splitTableRow(headerLine);
	const sepCells = splitTableRow(sepLine);
	return headers.length > 0 && headers.length === sepCells.length;
}

function isBlockBoundary(lines: string[], index: number): boolean {
	const line = lines[index];
	const trimmed = line.trim();
	if (!trimmed) return true;
	if (/^```/.test(trimmed)) return true;
	if (/^#{1,6}\s+/.test(trimmed)) return true;
	if (/^([-*_])\1{2,}$/.test(trimmed.replace(/\s+/g, ''))) return true;
	if (/^>\s?/.test(trimmed)) return true;
	if (/^[-*+]\s+/.test(trimmed)) return true;
	if (/^\d+\.\s+/.test(trimmed)) return true;
	if (isTableStart(lines, index)) return true;
	return false;
}

function trimEdgeMargins(fragments: string[]): string {
	if (!fragments.length) return '';
	const normalized = [...fragments];
	normalized[0] = normalized[0].replace(/margin:\s*\d+(?:\.\d+)?px\s+/, 'margin:0 ');
	const lastIdx = normalized.length - 1;
	normalized[lastIdx] = normalized[lastIdx].replace(
		/margin:\s*([^;]*?)\s+\d+(?:\.\d+)?px;/,
		'margin:$1 0;',
	);
	return normalized.join('');
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
	const source = (markdown ?? '').replace(/\r\n?/g, '\n').trim();
	if (!source) return [];

	const lines = source.split('\n');
	const blocks: MarkdownBlock[] = [];
	let htmlFragments: string[] = [];

	const flushHtml = () => {
		if (!htmlFragments.length) return;
		blocks.push({
			type: 'html',
			html: trimEdgeMargins(htmlFragments),
		});
		htmlFragments = [];
	};

	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		const trimmed = line.trim();

		if (!trimmed) {
			i += 1;
			continue;
		}

		// 1. 围栏代码块 ```lang
		const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)\s*$/);
		if (fenceMatch) {
			flushHtml();
			const language = fenceMatch[1] ?? '';
			const codeLines: string[] = [];
			i += 1;
			while (i < lines.length && !lines[i].trim().startsWith('```')) {
				codeLines.push(lines[i]);
				i += 1;
			}
			if (i < lines.length && lines[i].trim().startsWith('```')) {
				i += 1;
			}
			blocks.push({
				type: 'code',
				language,
				code: codeLines.join('\n'),
			});
			continue;
		}

		// 2. Markdown 表格
		if (isTableStart(lines, i)) {
			flushHtml();
			const rawHeaders = splitTableRow(lines[i]);
			const alignments = parseTableAlignments(lines[i + 1]);
			const colCount = rawHeaders.length;
			const headers = rawHeaders.map((cell) => renderInlineMarkdown(cell));
			const rows: string[][] = [];
			i += 2;

			while (i < lines.length) {
				const rowLine = lines[i].trim();
				if (!rowLine || !rowLine.includes('|')) break;
				const rawCells = splitTableRow(rowLine);
				const normalizedRow: string[] = [];
				for (let col = 0; col < colCount; col += 1) {
					normalizedRow.push(renderInlineMarkdown(rawCells[col] ?? ''));
				}
				rows.push(normalizedRow);
				i += 1;
			}

			blocks.push({
				type: 'table',
				headers,
				alignments,
				rows,
			});
			continue;
		}

		// 3. 标题 # ~ ######
		const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
		if (headingMatch) {
			const level = Math.min(4, headingMatch[1].length);
			const style = HEADING_STYLES[level] ?? HEADING_STYLES[4];
			htmlFragments.push(`<h${level} style="${style}">${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
			i += 1;
			continue;
		}

		// 4. 分割线 --- / *** / ___
		if (/^([-*_])\1{2,}$/.test(trimmed.replace(/\s+/g, ''))) {
			htmlFragments.push(`<hr style="${HR_STYLE}" />`);
			i += 1;
			continue;
		}

		// 5. 引用块 >
		if (/^>\s?/.test(trimmed)) {
			const quoteLines: string[] = [];
			while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
				quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
				i += 1;
			}
			const inner = quoteLines.map((q) => renderInlineMarkdown(q)).join('<br/>');
			htmlFragments.push(`<blockquote style="${BLOCKQUOTE_STYLE}">${inner}</blockquote>`);
			continue;
		}

		// 6. 无序列表
		if (/^[-*+]\s+/.test(trimmed)) {
			const items: string[] = [];
			while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
				const itemText = lines[i].trim().replace(/^[-*+]\s+/, '');
				items.push(`<li style="${LIST_ITEM_STYLE}">${renderInlineMarkdown(itemText)}</li>`);
				i += 1;
			}
			htmlFragments.push(`<ul style="${LIST_STYLE}">${items.join('')}</ul>`);
			continue;
		}

		// 7. 有序列表
		if (/^\d+\.\s+/.test(trimmed)) {
			const items: string[] = [];
			while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
				const itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
				items.push(`<li style="${LIST_ITEM_STYLE}">${renderInlineMarkdown(itemText)}</li>`);
				i += 1;
			}
			htmlFragments.push(`<ol style="${LIST_STYLE}">${items.join('')}</ol>`);
			continue;
		}

		// 8. 普通段落（合并连续的非块级边界行）
		const paraLines: string[] = [];
		while (i < lines.length && !isBlockBoundary(lines, i)) {
			paraLines.push(lines[i].trim());
			i += 1;
		}
		if (paraLines.length) {
			const inner = paraLines.map((p) => renderInlineMarkdown(p)).join('<br/>');
			htmlFragments.push(`<p style="${PARAGRAPH_STYLE}">${inner}</p>`);
		} else {
			i += 1;
		}
	}

	flushHtml();
	return blocks;
}
