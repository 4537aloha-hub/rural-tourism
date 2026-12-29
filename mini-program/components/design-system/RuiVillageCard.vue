<script setup lang="ts">
import { computed } from 'vue';
import type { RuiVillageCardData } from '../../utils/ui-components/types';
import RuiFavoriteButton from './RuiFavoriteButton.vue';
import RuiTag from './RuiTag.vue';
import ContentImage from '../ContentImage.vue';

const props = withDefaults(
	defineProps<{
		village: RuiVillageCardData;
		variant?: 'featured' | 'horizontal';
		saved?: boolean;
		favoriteBusy?: boolean;
		compared?: boolean;
		showCompare?: boolean;
		placeholderSrc?: string;
	}>(),
	{
		variant: 'featured',
		saved: false,
		favoriteBusy: false,
		compared: false,
		showCompare: false,
		placeholderSrc: '/static/ui/illustrations/village-placeholder.png',
	},
);
const emit = defineEmits<{ open: []; favorite: []; compare: [] }>();
const score = computed(() => {
	const ecology = props.village.ecology;
	return ecology?.status === 'rated' &&
		Number.isFinite(ecology.score) &&
		ecology.score >= 0 &&
		ecology.score <= 100
		? ecology.score
		: null;
});
const ecoLabel = computed(() => props.village.ecology?.label ?? '暂无生态评价');
</script>

<template>
	<view
		class="rui-village-card"
		:class="`rui-village-card--${variant}`"
		role="button"
		tabindex="0"
		:aria-label="`查看${village.name}详情`"
		@click="emit('open')"
	>
		<view class="rui-village-card__media">
			<ContentImage
				class="rui-village-card__image"
				:src="village.cover"
				:label="village.coverLabel || `${village.name}封面`"
				:show-placeholder-text="!village.cover"
				:placeholder-src="placeholderSrc"
			/>
			<RuiFavoriteButton
				v-if="variant !== 'horizontal'"
				class="rui-village-card__favorite"
				:saved="saved"
				:busy="favoriteBusy"
				:label="village.name"
				tone="inverse"
				overlay
				@click.stop
				@toggle="emit('favorite')"
			/>
		</view>
		<view v-if="variant === 'horizontal'" class="rui-village-card__horizontal-body">
			<view class="rui-village-card__horizontal-title-row">
				<text class="rui-village-card__name">{{ village.name }}</text>
				<RuiFavoriteButton
					class="rui-village-card__horizontal-favorite"
					:saved="saved"
					:busy="favoriteBusy"
					:label="village.name"
					@click.stop
					@toggle="emit('favorite')"
				/>
			</view>
			<text v-if="village.location" class="rui-village-card__horizontal-info">{{
				village.location
			}}</text>
			<text v-if="village.subtitle" class="rui-village-card__horizontal-info">{{
				village.subtitle
			}}</text>
			<view
				class="rui-village-card__horizontal-ecology"
				:class="{ 'is-empty': score === null }"
			>
				<template v-if="score !== null">
					<text class="rui-village-card__horizontal-eco-label">{{
						village.ecology?.label || '生态评分'
					}}</text>
					<text class="rui-village-card__horizontal-eco-score">{{
						score.toFixed(1)
					}}</text>
					<text class="rui-village-card__horizontal-eco-unit">分</text>
				</template>
				<text v-else class="rui-village-card__horizontal-eco-empty">{{ ecoLabel }}</text>
			</view>
			<view
				v-if="village.tags?.length || village.price || village.demoNotice"
				class="rui-village-card__horizontal-meta"
			>
				<view v-if="village.tags?.length" class="rui-village-card__tags">
					<RuiTag v-for="tag in village.tags.slice(0, 3)" :key="tag" tone="neutral">{{
						tag
					}}</RuiTag>
				</view>
				<view v-if="village.price" class="rui-village-card__price">
					<text class="rui-village-card__price-value">{{ village.price.value }}</text>
					<text class="rui-village-card__price-meaning">{{ village.price.meaning }}</text>
				</view>
				<text v-if="village.demoNotice" class="rui-village-card__demo">{{
					village.demoNotice
				}}</text>
			</view>
			<text v-if="village.ecology?.note" class="rui-village-card__note">{{
				village.ecology.note
			}}</text>
			<view v-if="$slots.details" class="rui-village-card__details" @click.stop>
				<slot name="details" />
			</view>
			<button
				v-if="showCompare"
				class="rui-village-card__compare"
				:aria-pressed="compared"
				@click.stop="emit('compare')"
			>
				{{ compared ? '已加入对比' : '加入对比' }}
			</button>
		</view>
		<view v-else class="rui-village-card__body">
			<view class="rui-village-card__title-row">
				<text class="rui-village-card__name">{{ village.name }}</text>
				<RuiTag v-if="score !== null" tone="success" class="rui-village-card__eco">
					生态 {{ score.toFixed(1) }}
				</RuiTag>
				<RuiTag v-else tone="neutral" class="rui-village-card__eco">{{ ecoLabel }}</RuiTag>
			</view>
			<text v-if="village.location" class="rui-village-card__location">{{
				village.location
			}}</text>
			<text v-if="village.subtitle" class="rui-village-card__subtitle">{{
				village.subtitle
			}}</text>
			<view
				v-if="village.tags?.length || village.price"
				class="rui-village-card__meta"
			>
				<view v-if="village.tags?.length" class="rui-village-card__tags">
					<RuiTag v-for="tag in village.tags.slice(0, 3)" :key="tag" tone="neutral">{{
						tag
					}}</RuiTag>
				</view>
				<view v-if="village.price" class="rui-village-card__price">
					<text class="rui-village-card__price-value">{{ village.price.value }}</text>
					<text class="rui-village-card__price-meaning">{{ village.price.meaning }}</text>
				</view>
			</view>
			<text v-if="village.ecology?.note" class="rui-village-card__note">{{
				village.ecology.note
			}}</text>
			<text v-if="village.demoNotice" class="rui-village-card__demo">{{
				village.demoNotice
			}}</text>
			<view v-if="$slots.details" class="rui-village-card__details" @click.stop>
				<slot name="details" />
			</view>
			<button
				v-if="showCompare"
				class="rui-village-card__compare"
				:aria-pressed="compared"
				@click.stop="emit('compare')"
			>
				{{ compared ? '已加入对比' : '加入对比' }}
			</button>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-village-card {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	overflow: hidden;
	border: 1rpx solid #f0f1f3;
	border-radius: 28rpx;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
	color: #1d2129;
	transition:
		transform 160ms ease,
		box-shadow 160ms ease;
}
.rui-village-card:active {
	transform: scale(0.99);
}
.rui-village-card__media {
	position: relative;
	height: 348rpx;
	min-width: 0;
	overflow: hidden;
	background: ds.rui-color(background);
}
.rui-village-card__media::after {
	content: '';
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	height: 96rpx;
	background: linear-gradient(180deg, rgba(16, 36, 25, 0) 0%, rgba(16, 36, 25, 0.28) 100%);
	pointer-events: none;
}
.rui-village-card__image {
	width: 100%;
	height: 100%;
}
.rui-village-card__favorite {
	position: absolute;
	z-index: 2;
	top: 16rpx;
	right: 16rpx;
}
.rui-village-card__body {
	min-width: 0;
	padding: 24rpx 28rpx 26rpx;
}
.rui-village-card__title-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	min-width: 0;
}
.rui-village-card__name {
	flex: 1;
	min-width: 0;
	color: #1d2129;
	font-size: 34rpx;
	font-weight: map.get(ds.$rui-font-weights, bold);
	line-height: map.get(ds.$rui-line-heights, compact);
	letter-spacing: 0.01em;
	overflow-wrap: anywhere;
}
.rui-village-card__eco {
	flex: none;
	max-width: 48%;
	font-variant-numeric: tabular-nums;
}
.rui-village-card__location,
.rui-village-card__subtitle,
.rui-village-card__note,
.rui-village-card__demo {
	display: block;
	margin-top: 8rpx;
	color: #86909c;
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.rui-village-card__meta {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 12rpx;
	min-width: 0;
	margin-top: 16rpx;
}
.rui-village-card__tags {
	display: flex;
	flex: 1;
	flex-wrap: wrap;
	gap: 8rpx;
	min-width: 0;
}
.rui-village-card__price {
	flex: none;
	max-width: 45%;
	text-align: right;
	color: ds.rui-color(brand);
}
.rui-village-card__price-value {
	display: block;
	font-size: 32rpx;
	font-weight: map.get(ds.$rui-font-weights, bold);
	font-variant-numeric: tabular-nums;
	line-height: 1.2;
	overflow-wrap: anywhere;
}
.rui-village-card__price-meaning {
	display: block;
	margin-top: 2rpx;
	color: ds.rui-color(text-muted);
	font-size: 20rpx;
	line-height: 1.3;
	overflow-wrap: anywhere;
}
.rui-village-card__demo {
	margin-top: 12rpx;
	padding: 0;
	background: transparent;
	color: ds.rui-color(text-muted);
	font-size: 21rpx;
}
.rui-village-card__details {
	min-width: 0;
	margin-top: 18rpx;
	padding-top: 16rpx;
	border-top: 1px solid #f0f1f3;
}
.rui-village-card__compare {
	width: 100%;
	min-height: 88rpx;
	margin: 16rpx 0 0;
	border: 1rpx solid ds.rui-color(border);
	border-radius: 16rpx;
	background: ds.rui-color(surface);
	color: ds.rui-color(brand);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
}
.rui-village-card__compare[aria-pressed='true'] {
	background: rgba(36, 83, 62, 0.08);
	border-color: ds.rui-color(secondary);
}
.rui-village-card--horizontal {
	display: grid;
	grid-template-columns: 200rpx minmax(0, 1fr);
	align-items: stretch;
	gap: 22rpx;
	min-height: 0;
	padding: 18rpx;
	border-radius: 24rpx;
}
.rui-village-card--horizontal .rui-village-card__media {
	align-self: stretch;
	height: auto;
	min-height: 160rpx;
	border-radius: 16rpx;
}
.rui-village-card--horizontal .rui-village-card__media::after {
	height: 52rpx;
}
.rui-village-card--horizontal .rui-village-card__favorite {
	top: 8rpx;
	right: 8rpx;
}
.rui-village-card--horizontal .rui-village-card__horizontal-body {
	display: flex;
	flex-direction: column;
	justify-content: flex-start;
	min-width: 0;
	padding: 0 4rpx 0 0;
}
.rui-village-card--horizontal .rui-village-card__horizontal-title-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 4rpx;
	min-width: 0;
}
.rui-village-card--horizontal .rui-village-card__name {
	flex: 1;
	min-width: 0;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, card-title);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
	overflow-wrap: anywhere;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}
.rui-village-card--horizontal .rui-village-card__horizontal-favorite {
	flex: none;
	background: transparent;
	box-shadow: none;
}
.rui-village-card--horizontal .rui-village-card__horizontal-favorite:active {
	background: rgba(36, 83, 62, 0.08);
	transform: none;
}
.rui-village-card--horizontal .rui-village-card__horizontal-info {
	display: -webkit-box;
	margin-top: 4rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
	overflow-wrap: anywhere;
}
.rui-village-card--horizontal .rui-village-card__horizontal-ecology {
	display: flex;
	align-items: baseline;
	gap: 6rpx;
	min-width: 0;
	margin-top: 8rpx;
	line-height: map.get(ds.$rui-line-heights, compact);
}
.rui-village-card--horizontal .rui-village-card__horizontal-ecology.is-empty {
	margin-top: auto;
	padding-top: 8rpx;
}
.rui-village-card--horizontal .rui-village-card__horizontal-eco-label,
.rui-village-card--horizontal .rui-village-card__horizontal-eco-empty {
	min-width: 0;
	color: ds.rui-color(text-muted);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, regular);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.rui-village-card--horizontal .rui-village-card__horizontal-eco-label {
	flex: 1;
}
.rui-village-card--horizontal .rui-village-card__horizontal-eco-score {
	flex: none;
	color: ds.rui-color(brand);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	font-variant-numeric: tabular-nums;
}
.rui-village-card--horizontal .rui-village-card__horizontal-eco-unit {
	flex: none;
	color: ds.rui-color(text-muted);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
}
.rui-village-card--horizontal .rui-village-card__horizontal-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6rpx;
	min-width: 0;
	margin-top: 8rpx;
}
.rui-village-card--horizontal .rui-village-card__horizontal-meta .rui-village-card__tags {
	flex-wrap: nowrap;
	gap: 6rpx;
	overflow: hidden;
}
.rui-village-card--horizontal .rui-village-card__horizontal-meta :deep(.rui-tag) {
	flex: none;
	min-height: 36rpx;
	padding: 2rpx 8rpx;
	font-size: 18rpx;
}
.rui-village-card--horizontal .rui-village-card__price {
	display: flex;
	align-items: baseline;
	gap: 4rpx;
	max-width: 52%;
	text-align: right;
	white-space: nowrap;
}
.rui-village-card--horizontal .rui-village-card__price-value {
	display: inline;
	font-size: 22rpx;
}
.rui-village-card--horizontal .rui-village-card__price-meaning {
	display: inline;
	font-size: 16rpx;
}
.rui-village-card--horizontal .rui-village-card__demo {
	flex: none;
	overflow: hidden;
	max-width: 26%;
	margin-top: 0;
	padding: 2rpx 6rpx;
	border-radius: 6rpx;
	font-size: 18rpx;
	line-height: 1.2;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
