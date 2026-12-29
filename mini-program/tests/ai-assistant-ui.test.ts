import test from 'node:test';
import assert from 'node:assert/strict';
import {
	clampFloatingBallPosition,
	computeFloatingBallBounds,
	computeFloatingBallDisplayX,
	getInitialFloatingBallPosition,
	isFloatingBallTap,
	snapFloatingBallToEdge,
} from '../utils/floatingBall';
import { parseMarkdownBlocks, renderInlineMarkdown } from '../utils/markdown';
import { SseParser, Utf8StreamDecoder } from '../utils/sse';

test('floating ball bounds match 84rpx diameter, 24rpx edge margin, and safe vertical limits', () => {
	const bounds = computeFloatingBallBounds({
		windowWidth: 375,
		windowHeight: 667,
		topInsetPx: 88,
	});

	assert.equal(bounds.ballSize, 42);
	assert.equal(bounds.edgeMargin, 12);
	assert.equal(bounds.minX, 12);
	assert.equal(bounds.maxX, 375 - 42 - 12);
	assert.equal(bounds.minY, 88 + 6);
	assert.equal(bounds.maxY, 667 - 42 - 12);

	const initial = getInitialFloatingBallPosition(bounds);
	assert.equal(initial.x, bounds.maxX);
	assert.ok(initial.y >= bounds.minY && initial.y <= bounds.maxY);

	const clamped = clampFloatingBallPosition({ x: -50, y: 999 }, bounds);
	assert.equal(clamped.x, bounds.minX);
	assert.equal(clamped.y, bounds.maxY);
});

test('floating ball snaps to nearest edge, tucks 50% on scroll, and distinguishes tap from drag (< 5px)', () => {
	const bounds = computeFloatingBallBounds({
		windowWidth: 375,
		windowHeight: 667,
		topInsetPx: 64,
	});

	const snappedLeft = snapFloatingBallToEdge({ x: 100, y: 300 }, bounds, 375);
	assert.equal(snappedLeft.x, bounds.minX);
	assert.equal(snappedLeft.y, 300);

	const snappedRight = snapFloatingBallToEdge({ x: 220, y: 300 }, bounds, 375);
	assert.equal(snappedRight.x, bounds.maxX);
	assert.equal(snappedRight.y, 300);

	assert.equal(computeFloatingBallDisplayX(snappedLeft.x, bounds, 375, false), snappedLeft.x);
	assert.equal(computeFloatingBallDisplayX(snappedLeft.x, bounds, 375, true), -21);
	assert.equal(computeFloatingBallDisplayX(snappedRight.x, bounds, 375, true), 375 - 21);

	assert.equal(isFloatingBallTap(0), true);
	assert.equal(isFloatingBallTap(4.9), true);
	assert.equal(isFloatingBallTap(5), false);
	assert.equal(isFloatingBallTap(12), false);
});

test('markdown parser renders headings, lists, bold, inline code, and escapes raw HTML', () => {
	const md = [
		'## 生态评价维度',
		'',
		'综合评分由以下 **4 个维度** 构成，核心指标如 `PM2.5` 与 `负氧离子`：',
		'',
		'- **空气质量**：权重 30%',
		'- **森林覆盖率**：权重 25%',
		'',
		'1. 第一步：采集原始指标',
		'2. 第二步：计算 `<script>alert(1)</script>` 安全转义',
	].join('\n');

	const blocks = parseMarkdownBlocks(md);
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0].type, 'html');
	if (blocks[0].type !== 'html') return;

	assert.match(blocks[0].html, /<h2 style="[^"]*">生态评价维度<\/h2>/);
	assert.match(blocks[0].html, /<strong style="[^"]*">4 个维度<\/strong>/);
	assert.match(blocks[0].html, /<code style="[^"]*">PM2\.5<\/code>/);
	assert.match(blocks[0].html, /<ul style="[^"]*">/);
	assert.match(blocks[0].html, /<ol style="[^"]*">/);
	assert.doesNotMatch(blocks[0].html, /<script>/);
	assert.match(blocks[0].html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('markdown parser extracts tables and fenced code blocks as dedicated scrollable blocks', () => {
	const md = [
		'以下是生态评分权重表：',
		'',
		'| 评价维度 | 权重 | 代表指标 |',
		'| :--- | :---: | ---: |',
		'| **生态本底** | `35%` | 森林覆盖率 |',
		'| 环境质量 | `30%` | AQI / 水质 |',
		'',
		'```json',
		'{ "score": 92.5 }',
		'```',
	].join('\n');

	const blocks = parseMarkdownBlocks(md);
	assert.equal(blocks.length, 3);
	assert.equal(blocks[0].type, 'html');
	assert.equal(blocks[1].type, 'table');
	assert.equal(blocks[2].type, 'code');

	if (blocks[1].type === 'table') {
		assert.deepEqual(blocks[1].alignments, ['left', 'center', 'right']);
		assert.equal(blocks[1].headers.length, 3);
		assert.equal(blocks[1].rows.length, 2);
		assert.match(blocks[1].rows[0][0], /<strong style="[^"]*">生态本底<\/strong>/);
		assert.match(blocks[1].rows[0][1], /<code style="[^"]*">35%<\/code>/);
	}

	if (blocks[2].type === 'code') {
		assert.equal(blocks[2].language, 'json');
		assert.equal(blocks[2].code, '{ "score": 92.5 }');
	}

	assert.match(renderInlineMarkdown('参考 `eco_score` 与 **权重**'), /<code style="[^"]*">eco_score<\/code>/);
});

test('Utf8StreamDecoder handles split multibyte Chinese and emoji sequences without corruption', () => {
	const text = '生态乡村推荐 🌿 负氧离子 95分';
	const encoded = new TextEncoder().encode(text);

	for (const forceFallback of [false, true]) {
		const decoder = new Utf8StreamDecoder({ forceFallback });
		let output = '';
		// 故意按 2 字节切片，打断 3 字节中文与 4 字节 Emoji 的 UTF-8 边界
		for (let i = 0; i < encoded.length; i += 2) {
			output += decoder.decode(encoded.slice(i, i + 2));
		}
		output += decoder.flush();
		assert.equal(output, text);
	}
});

test('SseParser reassembles split JSON frames and parses delta, error, and [DONE] events', () => {
	const parser = new SseParser();

	const e1 = parser.push('data: {"del');
	assert.deepEqual(e1, []);

	const e2 = parser.push('ta":"你好，"}\r\n\r\ndata: {"delta":"乡野');
	assert.deepEqual(e2, [{ type: 'delta', delta: '你好，' }]);

	const e3 = parser.push('生态"}\n\ndata: [DONE]\n\n');
	assert.deepEqual(e3, [
		{ type: 'delta', delta: '乡野生态' },
		{ type: 'done' },
	]);

	const errParser = new SseParser();
	const errEvents = [
		...errParser.push('data: {"error":"服务繁忙"}\n\n'),
		...errParser.flush(),
	];
	assert.deepEqual(errEvents, [{ type: 'error', message: '服务繁忙' }]);
});
