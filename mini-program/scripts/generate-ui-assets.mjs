// 原创几何图标与自然风景占位，无第三方素材/字体；Node 内置模块生成小程序 PNG。
// node mini-program/scripts/generate-ui-assets.mjs [--preview]
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const tokens = readFileSync(new URL('styles/tokens.scss', root), 'utf8');
const token = (name) => {
	const value = tokens.match(new RegExp(`\\$${name}: (#[0-9a-f]{6});`, 'i'))?.[1];
	if (!value) throw new Error(`Missing color token: ${name}`);
	return value;
};
const palette = {
	idle: token('color-text-muted'),
	active: token('color-primary'),
	white: '#fffef9',
};
const rgba = (hex) => [
	...hex
		.slice(1)
		.match(/../g)
		.map((v) => parseInt(v, 16)),
	255,
];
const stroke = (points, color, width = 1.65) => ({ points, color, width });
const fill = (points, color) => ({ points, color });
const circle = (x, y, radius, color, width = 0) => ({ x, y, radius, color, width });
const segmentDistance = (x, y, a, b) => {
	const dx = b[0] - a[0],
		dy = b[1] - a[1];
	const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
	return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
};
function contains(shape, x, y) {
	if (shape.radius !== undefined) {
		const d = Math.hypot(x - shape.x, y - shape.y);
		return shape.width ? Math.abs(d - shape.radius) <= shape.width / 2 : d <= shape.radius;
	}
	if (shape.width)
		return shape.points
			.slice(1)
			.some((p, i) => segmentDistance(x, y, shape.points[i], p) <= shape.width / 2);
	let inside = false;
	for (let i = 0, j = shape.points.length - 1; i < shape.points.length; j = i++) {
		const a = shape.points[i],
			b = shape.points[j];
		if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
			inside = !inside;
	}
	return inside;
}
function icon(name, active) {
	const c = active ? palette.active : palette.idle;
	if (name === 'home') {
		const roof = [
			[3, 10.5],
			[12, 3],
			[21, 10.5],
		];
		const house = [
			[5.5, 10],
			[5.5, 20.5],
			[18.5, 20.5],
			[18.5, 10],
		];
		return active
			? [
					fill(roof, c),
					fill(house, c),
					fill(
						[
							[10, 14],
							[14, 14],
							[14, 21],
							[10, 21],
						],
						null,
					),
				]
			: [
					stroke(roof, c),
					stroke(house, c),
					stroke(
						[
							[10, 20],
							[10, 14],
							[14, 14],
							[14, 20],
						],
						c,
						1.5,
					),
				];
	}
	if (name === 'recommend')
		return [
			circle(12, 12, 8.7, c, active ? 0 : 1.65),
			fill(
				[
					[16, 7],
					[13.8, 13.8],
					[8, 17],
					[10.2, 10.2],
				],
				active ? palette.white : c,
			),
			fill(
				[
					[12, 12],
					[13.8, 13.8],
					[8, 17],
				],
				active ? '#aec0a4' : palette.white,
			),
		];
	if (name === 'map') {
		const border = [
			[3.5, 5.5],
			[9, 3.5],
			[15, 5.5],
			[20.5, 3.5],
			[20.5, 18.5],
			[15, 20.5],
			[9, 18.5],
			[3.5, 20.5],
			[3.5, 5.5],
		];
		return [
			active ? fill(border, c) : stroke(border, c),
			stroke(
				[
					[9, 4],
					[9, 18],
				],
				active ? palette.white : c,
				1.4,
			),
			stroke(
				[
					[15, 6],
					[15, 20],
				],
				active ? palette.white : c,
				1.4,
			),
		];
	}
	const shoulders = [
		[4.5, 20.5],
		[5, 17.5],
		[6.5, 15.3],
		[9, 14],
		[15, 14],
		[17.5, 15.3],
		[19, 17.5],
		[19.5, 20.5],
		[4.5, 20.5],
	];
	return [
		circle(12, 7, 3.4, c, active ? 0 : 1.65),
		active ? fill(shoulders, c) : stroke(shoulders, c),
	];
}
function raster(width, height, shapes, scale = 3) {
	const data = Buffer.alloc(width * height * 4);
	const colored = shapes.map((s) => ({ ...s, rgba: s.color ? rgba(s.color) : [0, 0, 0, 0] }));
	for (let py = 0; py < height; py++)
		for (let px = 0; px < width; px++) {
			const sums = [0, 0, 0, 0];
			for (let sy = 0; sy < 4; sy++)
				for (let sx = 0; sx < 4; sx++) {
					let sample = [0, 0, 0, 0];
					for (const s of colored)
						if (
							contains(
								s,
								(px + (sx + 0.5) / 4) / scale,
								(py + (sy + 0.5) / 4) / scale,
							)
						)
							sample = s.rgba;
					for (let k = 0; k < 4; k++) sums[k] += sample[k];
				}
			const i = (py * width + px) * 4;
			for (let k = 0; k < 3; k++)
				data[i + k] = sums[3] ? Math.round((sums[k] * 255) / sums[3]) : 0;
			data[i + 3] = Math.round(sums[3] / 16);
		}
	return data;
}
function crc32(data) {
	let crc = 0xffffffff;
	for (const byte of data) {
		crc ^= byte;
		for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	return (crc ^ 0xffffffff) >>> 0;
}
function png(width, height, data) {
	const chunk = (type, body) => {
		const size = Buffer.alloc(4);
		size.writeUInt32BE(body.length);
		const content = Buffer.concat([Buffer.from(type), body]);
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(crc32(content));
		return Buffer.concat([size, content, crc]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 6;
	const rows = [];
	for (let y = 0; y < height; y++)
		rows.push(Buffer.from([0]), data.subarray(y * width * 4, (y + 1) * width * 4));
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(Buffer.concat(rows))),
		chunk('IEND', Buffer.alloc(0)),
	]);
}
const names = ['home', 'recommend', 'map', 'user'];
const images = [];
mkdirSync(new URL('static/tabs/', root), { recursive: true });
for (const active of [false, true])
	for (const name of names) {
		const pixels = raster(72, 72, icon(name, active));
		writeFileSync(
			new URL(`static/tabs/${name}${active ? '-active' : ''}.png`, root),
			png(72, 72, pixels),
		);
		images.push(pixels);
	}
const placeholder = [
	fill(
		[
			[0, 0],
			[140, 0],
			[140, 70],
			[0, 70],
		],
		'#e8eee3',
	),
	circle(111, 15, 6.2, token('color-accent-soft')),
	fill(
		[
			[0, 47],
			[23, 27],
			[43, 43],
			[67, 15],
			[92, 43],
			[113, 24],
			[140, 46],
			[140, 70],
			[0, 70],
		],
		'#c4d1ba',
	),
	fill(
		[
			[0, 53],
			[25, 40],
			[47, 51],
			[68, 34],
			[94, 54],
			[117, 39],
			[140, 52],
			[140, 70],
			[0, 70],
		],
		'#aabd9f',
	),
	fill(
		[
			[0, 62],
			[34, 54],
			[60, 64],
			[90, 53],
			[118, 64],
			[140, 57],
			[140, 70],
			[0, 70],
		],
		'#91a987',
	),
];
writeFileSync(
	new URL('static/images/village-landscape-placeholder.png', root),
	png(420, 210, raster(420, 210, placeholder, 3)),
);
if (process.argv.includes('--preview')) {
	const preview = Buffer.alloc(384 * 176 * 4);
	for (let i = 0; i < images.length; i++)
		for (let y = 0; y < 72; y++)
			for (let x = 0; x < 72; x++) {
				const target = (((i < 4 ? 8 : 96) + y) * 384 + (i % 4) * 96 + 12 + x) * 4;
				images[i].copy(preview, target, (y * 72 + x) * 4, (y * 72 + x + 1) * 4);
			}
	mkdirSync(new URL('../../backups/11R-A-checks/', import.meta.url), { recursive: true });
	writeFileSync(
		fileURLToPath(new URL('../../backups/11R-A-checks/tab-icons.png', import.meta.url)),
		png(384, 176, preview),
	);
}
