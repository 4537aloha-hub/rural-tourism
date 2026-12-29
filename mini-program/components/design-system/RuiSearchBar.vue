<script setup lang="ts">
import RuiButton from './RuiButton.vue';
import RuiIcon from './RuiIcon.vue';
import { normalizeRuiSearchQuery, readRuiTextInput } from '../../utils/ui-components/presentation';

const props = withDefaults(
	defineProps<{
		modelValue?: string;
		variant?: 'input' | 'entry';
		placeholder?: string;
		entryLabel?: string;
		showCancel?: boolean;
		cancelLabel?: string;
		disabled?: boolean;
		maxLength?: number;
	}>(),
	{
		modelValue: '',
		variant: 'input',
		placeholder: '搜索乡村、特色与活动',
		entryLabel: '',
		showCancel: false,
		cancelLabel: '取消',
		disabled: false,
		maxLength: 100,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: string];
	search: [keyword: string];
	cancel: [];
}>();

function update(event: unknown) {
	emit('update:modelValue', readRuiTextInput(event));
}

function submit() {
	if (!props.disabled) emit('search', normalizeRuiSearchQuery(props.modelValue ?? ''));
}

function clear() {
	if (!props.disabled) emit('update:modelValue', '');
}
</script>

<template>
	<view class="rui-search-shell" :class="{ 'has-cancel': showCancel }">
		<button
			v-if="variant === 'entry'"
			class="rui-search rui-search--entry"
			:disabled="disabled"
			:aria-label="entryLabel || placeholder"
			@click="submit"
		>
			<RuiIcon name="search" tone="muted" size="medium" />
			<text class="rui-search__entry-text">{{ entryLabel || placeholder }}</text>
		</button>
		<view v-else class="rui-search" :class="{ 'is-disabled': disabled }">
			<button
				class="rui-search__search-button"
				:disabled="disabled"
				aria-label="确认搜索"
				@click="submit"
			>
				<RuiIcon name="search" tone="brand" size="medium" />
			</button>
			<input
				class="rui-search__input"
				:type="'text'"
				:value="modelValue"
				:placeholder="placeholder"
				:maxlength="maxLength"
				:disabled="disabled"
				:confirm-type="'search'"
				@input="update"
				@confirm="submit"
			/>
			<RuiButton
				v-if="modelValue"
				class="rui-search__clear"
				variant="icon"
				size="compact"
				:disabled="disabled"
				label="清空搜索"
				@click="clear"
			>
				<template #icon
					><RuiIcon name="clear" tone="muted" size="small" label="清空"
				/></template>
			</RuiButton>
		</view>
		<button
			v-if="showCancel"
			class="rui-search__cancel"
			:disabled="disabled"
			@click="!disabled && emit('cancel')"
		>
			{{ cancelLabel }}
		</button>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-search-shell {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}
.rui-search {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 12rpx;
	flex: 1;
	min-width: 0;
	min-height: 88rpx;
	padding: 0 20rpx;
	border: 1rpx solid rgba(25, 60, 43, 0.08);
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	background: ds.rui-color(surface);
	box-shadow: map.get(ds.$rui-shadows, card);
	color: ds.rui-color(text-primary);
}
.rui-search--entry {
	justify-content: flex-start;
	margin: 0;
	text-align: left;
	font-family: ds.$rui-font-family;
}
.rui-search--entry::after {
	border: 0;
}
.rui-search__entry-text {
	min-width: 0;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.rui-search__search-button {
	flex: none;
	width: 64rpx;
	height: 80rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	margin: 0;
	padding: 0;
	border: 0;
	background: transparent;
}
.rui-search__search-button::after {
	border: 0;
}
.rui-search__input {
	flex: 1;
	width: 0;
	min-width: 0;
	height: 72rpx;
	padding: 0;
	color: ds.rui-color(text-primary);
	font-family: ds.$rui-font-family;
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	line-height: 72rpx;
}
.rui-search__input::placeholder {
	color: ds.rui-color(text-muted);
}
.rui-search__clear {
	flex: none;
}
.rui-search__cancel {
	flex: none;
	min-height: 88rpx;
	margin: 0;
	padding: 0 12rpx;
	background: transparent;
	color: ds.rui-color(brand);
	font-family: ds.$rui-font-family;
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
}
.rui-search__cancel::after {
	border: 0;
}
.rui-search.is-disabled,
.rui-search:disabled {
	background: ds.rui-color(background);
	color: ds.rui-color(disabled-text);
}
.rui-search-shell.has-cancel .rui-search {
	min-width: 0;
}
</style>
