<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { parseMarkdownBlocks, type MarkdownBlock } from '../utils/markdown';

const props = withDefaults(
	defineProps<{
		content: string;
		streaming?: boolean;
	}>(),
	{
		streaming: false,
	},
);

const STREAM_THROTTLE_MS = 60;

const blocks = ref<MarkdownBlock[]>(parseMarkdownBlocks(props.content));
let lastRenderAt = Date.now();
let throttleTimer: ReturnType<typeof setTimeout> | null = null;

function clearThrottleTimer() {
	if (throttleTimer !== null) {
		clearTimeout(throttleTimer);
		throttleTimer = null;
	}
}

function renderNow(content: string) {
	clearThrottleTimer();
	blocks.value = parseMarkdownBlocks(content);
	lastRenderAt = Date.now();
}

watch(
	() => props.content,
	(nextContent) => {
		if (!props.streaming) {
			renderNow(nextContent);
			return;
		}
		const elapsed = Date.now() - lastRenderAt;
		if (elapsed >= STREAM_THROTTLE_MS) {
			renderNow(nextContent);
		} else if (throttleTimer === null) {
			throttleTimer = setTimeout(() => {
				throttleTimer = null;
				renderNow(props.content);
			}, STREAM_THROTTLE_MS - elapsed);
		}
	},
);

watch(
	() => props.streaming,
	(isStreaming) => {
		if (!isStreaming) {
			renderNow(props.content);
		}
	},
);

onBeforeUnmount(() => {
	clearThrottleTimer();
});
</script>

<template>
	<view class="md-root">
		<template v-for="(block, index) in blocks" :key="index">
			<rich-text
				v-if="block.type === 'html'"
				class="md-rich"
				:nodes="block.html"
				user-select
			/>

			<view v-else-if="block.type === 'table'" class="md-table-wrap">
				<scroll-view class="md-table-scroll" scroll-x :show-scrollbar="false">
					<view class="md-table">
						<view class="md-thead">
							<view class="md-tr md-tr--head">
								<view
									v-for="(header, colIdx) in block.headers"
									:key="colIdx"
									class="md-th"
									:style="{ textAlign: block.alignments[colIdx] || 'left' }"
								>
									<rich-text class="md-cell-rich md-cell-rich--head" :nodes="header" user-select />
								</view>
							</view>
						</view>

						<view class="md-tbody">
							<view
								v-for="(row, rowIdx) in block.rows"
								:key="rowIdx"
								class="md-tr"
								:class="{ 'md-tr--alt': rowIdx % 2 === 1 }"
							>
								<view
									v-for="(cell, colIdx) in row"
									:key="colIdx"
									class="md-td"
									:style="{ textAlign: block.alignments[colIdx] || 'left' }"
								>
									<rich-text class="md-cell-rich" :nodes="cell" user-select />
								</view>
							</view>
						</view>
					</view>
				</scroll-view>
			</view>

			<view v-else-if="block.type === 'code'" class="md-code-wrap">
				<text v-if="block.language" class="md-code-lang">{{ block.language }}</text>
				<scroll-view class="md-code-scroll" scroll-x :show-scrollbar="false">
					<text class="md-code-text" selectable>{{ block.code }}</text>
				</scroll-view>
			</view>
		</template>
	</view>
</template>

<style scoped lang="scss">
.md-root {
	display: flex;
	flex-direction: column;
	gap: 14rpx;
	width: 100%;
	min-width: 0;
}

.md-rich {
	display: block;
	width: 100%;
	font-size: 28rpx;
	line-height: 1.68;
	color: #27302b;
	word-break: break-word;
}

.md-table-wrap {
	width: 100%;
	min-width: 0;
	border: 1rpx solid #e3ebe6;
	border-radius: 16rpx;
	background: #ffffff;
	overflow: hidden;
}

.md-table-scroll {
	width: 100%;
	white-space: nowrap;
}

.md-table {
	display: table;
	min-width: 100%;
	border-collapse: collapse;
}

.md-thead {
	display: table-header-group;
}

.md-tbody {
	display: table-row-group;
}

.md-tr {
	display: table-row;
}

.md-tr--head {
	background: #f1f6f3;
}

.md-tr--alt {
	background: #fafcfb;
}

.md-th,
.md-td {
	display: table-cell;
	padding: 16rpx 20rpx;
	vertical-align: top;
	border-bottom: 1rpx solid #e8efea;
	border-right: 1rpx solid #edf2ef;
	white-space: nowrap;
	box-sizing: border-box;
}

.md-th:last-child,
.md-td:last-child {
	border-right: 0;
}

.md-tbody .md-tr:last-child .md-td {
	border-bottom: 0;
}

.md-th {
	font-size: 24rpx;
	font-weight: 600;
	color: #204b35;
	line-height: 1.45;
}

.md-td {
	font-size: 25rpx;
	color: #2c3831;
	line-height: 1.55;
}

.md-cell-rich {
	display: inline-block;
	font-size: 25rpx;
	line-height: 1.55;
	color: #2c3831;
	white-space: nowrap;
}

.md-cell-rich--head {
	font-size: 24rpx;
	font-weight: 600;
	color: #204b35;
}

.md-code-wrap {
	width: 100%;
	min-width: 0;
	padding: 16rpx 20rpx;
	border-radius: 14rpx;
	background: #f3f7f4;
	border: 1rpx solid #e3ece6;
	box-sizing: border-box;
}

.md-code-lang {
	display: block;
	margin-bottom: 8rpx;
	font-size: 20rpx;
	font-weight: 600;
	color: #6b7d73;
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.md-code-scroll {
	width: 100%;
}

.md-code-text {
	display: inline-block;
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 23rpx;
	line-height: 1.6;
	color: #234935;
	white-space: pre;
}
</style>
