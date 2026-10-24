<script setup lang="ts">
import { reactive, ref } from 'vue';
import { DATA_SOURCE } from '../../api/runtime';
import DemoNotice from '../../components/DemoNotice.vue';
import {
	BUDGET_OPTIONS,
	DEMO_ORIGINS,
	FOCUS_ITEMS,
	TAGS,
	defaultPreferences,
} from '../../config/tourism';
import { validatePreferences } from '../../mock/recommendation';
import { useSessionStore } from '../../stores/session';
import type { FocusKey, Preferences } from '../../types/tourism';
const session = useSessionStore();
const form = reactive<Preferences>(JSON.parse(JSON.stringify(session.preferences)) as Preferences);
const error = ref(''),
	saving = ref(false);
const distances = [null, 20, 50, 100, 200];
function toggleTag(id: number) {
	form.tagIds = form.tagIds.includes(id)
		? form.tagIds.filter((tag) => tag !== id)
		: [...form.tagIds, id];
}
function setFocus(key: FocusKey, event: { detail: { value: number } }) {
	form.focusWeights[key] = event.detail.value;
}
function reset() {
	Object.assign(form, defaultPreferences());
	error.value = '';
}
async function save() {
	if (saving.value) return;
	error.value = '';
	saving.value = true;
	try {
		const saved = await session.savePreferences(validatePreferences(form));
		uni.showToast({
			title: saved
				? DATA_SOURCE === 'api'
					? '偏好已保存在服务端'
					: '偏好已保存在本机'
				: '偏好已应用，暂未保存到本机',
			icon: 'none',
		});
		session.discovery = { keyword: '', tagId: null };
		uni.switchTab({
			url: '/pages/recommend/index',
			fail: () => {
				error.value = '偏好已应用，返回推荐页即可查看。';
			},
		});
	} catch (cause) {
		error.value = cause instanceof Error ? cause.message : '偏好保存失败';
	} finally {
		saving.value = false;
	}
}
</script>
<template>
	<view class="page preferences-page"
		><DemoNotice /><text class="eyebrow">YOUR WAY TO TRAVEL</text
		><text class="page-title">这次，想怎样出发？</text
		><text class="page-subtitle">选你喜欢的，其他交给乡野。</text>
		<text class="form-heading">01 · 你喜欢的乡村体验</text
		><view class="chips"
			><button
				v-for="tag in TAGS"
				:key="tag.id"
				class="chip"
				:class="{ selected: form.tagIds.includes(tag.id) }"
				@click="toggleTag(tag.id)"
			>
				{{ tag.name }}<text v-if="form.tagIds.includes(tag.id)"> ✓</text>
			</button></view
		><text class="field-hint">可多选；不选时按综合条件推荐。</text>
		<text class="form-heading">02 · 人均预算</text
		><view class="chips"
			><button
				v-for="option in BUDGET_OPTIONS"
				:key="option.label"
				class="chip"
				:class="{
					selected: form.budgetMin === option.min && form.budgetMax === option.max,
				}"
				@click="
					form.budgetMin = option.min;
					form.budgetMax = option.max;
				"
			>
				{{ option.label }}
			</button></view
		>
		<view class="budget-modes"
			><button
				class="chip"
				:class="{ selected: form.budgetMode === 'strict' }"
				@click="form.budgetMode = 'strict'"
			>
				只看预算内</button
			><button
				class="chip"
				:class="{ selected: form.budgetMode === 'soft' }"
				@click="form.budgetMode = 'soft'"
			>
				也看看其他价位
			</button></view
		><text class="field-hint">其他价位会降低价格匹配分，不会默默突破预算筛选。</text>
		<text class="form-heading">03 · 愿意走多远</text
		><view class="chips"
			><button
				v-for="distance in distances"
				:key="String(distance)"
				class="chip"
				:class="{ selected: form.distanceLimitKm === distance }"
				@click="form.distanceLimitKm = distance"
			>
				{{ distance === null ? '不限距离' : `${distance} km 内` }}
			</button></view
		>
		<view class="panel origin-panel"
			><text class="origin-title">示例出发地</text
			><text class="field-hint">不获取你的真实定位；距离按示例坐标计算。</text
			><view class="chips"
				><button
					v-for="origin in DEMO_ORIGINS"
					:key="origin.label"
					class="chip"
					:class="{
						selected:
							form.origin?.longitude === origin.longitude &&
							form.origin?.latitude === origin.latitude,
					}"
					@click="
						form.origin = { longitude: origin.longitude, latitude: origin.latitude }
					"
				>
					{{ origin.label }}</button
				><button
					class="chip"
					:class="{ selected: form.origin === null }"
					@click="form.origin = null"
				>
					不设出发地
				</button></view
			></view
		>
		<text class="form-heading">04 · 更在意什么</text
		><view class="chips"
			><button
				class="chip"
				:class="{ selected: form.weightMode === 'default' }"
				@click="form.weightMode = 'default'"
			>
				均衡推荐</button
			><button
				class="chip"
				:class="{ selected: form.weightMode === 'custom' }"
				@click="form.weightMode = 'custom'"
			>
				自己调整
			</button></view
		>
		<view v-if="form.weightMode === 'custom'" class="panel"
			><view v-for="factor in FOCUS_ITEMS" :key="factor.key" class="focus-item"
				><view class="row-between"
					><text>{{ factor.label }}</text
					><text class="focus-value">{{ form.focusWeights[factor.key] }} / 5</text></view
				><slider
					:value="form.focusWeights[factor.key]"
					:min="0"
					:max="5"
					:step="1"
					active-color="#63824f"
					block-color="#63824f"
					:block-size="20"
					@change="setFocus(factor.key, $event)" /></view
			><text class="field-hint">兴趣匹配固定占 30%，其余 70% 按五项关注值分配。</text></view
		><text v-else class="field-hint"
			>兴趣 30% · 资源 25% · 生态 20% · 交通 10% · 住宿 5% · 价格 10%</text
		>
		<view v-if="error" class="form-error">{{ error }}</view
		><view class="form-actions"
			><button class="button secondary" :disabled="saving" @click="reset">重置本页</button
			><button class="button" :disabled="saving" :loading="saving" @click="save">
				保存并查看推荐
			</button></view
		><text class="field-hint final-hint">{{
			DATA_SOURCE === 'api'
				? '偏好保存在当前账号的服务端记录。重置后需保存才会生效。'
				: '偏好只保存在本机。重置后需保存才会生效。'
		}}</text>
	</view>
</template>
<style scoped lang="scss">
.field-hint {
	display: block;
	font-size: 22rpx;
	color: #939b84;
	line-height: 1.8;
	margin: 16rpx 0;
}
.budget-modes {
	display: flex;
	gap: 16rpx;
	margin-top: 24rpx;
}
.origin-panel .chips {
	margin-top: 22rpx;
}
.origin-title {
	font-size: 27rpx;
	font-weight: 600;
}
.focus-item {
	font-size: 27rpx;
	margin-bottom: 26rpx;
}
.focus-value {
	color: #729260;
	font-size: 23rpx;
}
.form-actions {
	display: flex;
	gap: 20rpx;
	margin-top: 42rpx;
}
.form-actions .button {
	flex: 1;
}
.form-actions .button.secondary {
	flex: 0.55;
}
.final-hint {
	text-align: center;
}
.preferences-page {
	padding-bottom: calc(35rpx + env(safe-area-inset-bottom));
}
</style>
