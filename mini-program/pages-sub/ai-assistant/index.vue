<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import SubPageNav from '../../components/SubPageNav.vue';
import LucideIcon from '../../components/LucideIcon.vue';
import MarkdownRichText from '../../components/MarkdownRichText.vue';
import { aiApi, type AiChatStreamHandle } from '../../api/ai';
import { ApiError, friendlyRequestError } from '../../utils/request';
import { Cancellation, isRequestCancelled } from '../../utils/requestContext';

interface ChatMessage {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	status: 'done' | 'loading' | 'streaming' | 'error';
	retryQuery?: string;
}

const QUICK_QUESTIONS = [
	'生态评价有哪些维度和权重？',
	'帮我推荐一个适合周末亲子的生态乡村',
	'生态评分数据不完整时怎么处理？',
] as const;

const WELCOME_GUIDE =
	'你好，我可以为你解读生态评分维度与权重，或推荐适合出行的生态乡村。';

const AI_ASSISTANT_ICON = '/static/icons/ai-assistant.png';
const SCROLL_THROTTLE_MS = 120;

const messages = ref<ChatMessage[]>([]);
const draft = ref('');
const sending = ref(false);
const scrollIntoId = ref('');

let seq = 0;
let unmounted = false;
let autoFollow = true;
let lastScrollTop = 0;
let lastAutoScrollAt = 0;
let scrollTimer: ReturnType<typeof setTimeout> | null = null;
let activeCancellation: Cancellation | null = null;
let activeStream: AiChatStreamHandle | null = null;
let activeAssistantId: string | null = null;

function clearScrollTimer() {
	if (scrollTimer !== null) {
		clearTimeout(scrollTimer);
		scrollTimer = null;
	}
}

onBeforeUnmount(() => {
	unmounted = true;
	clearScrollTimer();
	activeStream?.abort();
	activeStream = null;
	activeCancellation?.cancel();
	activeCancellation = null;
	activeAssistantId = null;
	sending.value = false;
});

const canSend = computed(() => !sending.value && draft.value.trim().length > 0);

function nextId(prefix: string): string {
	seq += 1;
	return `${prefix}-${seq}`;
}

function triggerScrollToBottom() {
	scrollIntoId.value = '';
	void nextTick(() => {
		if (!unmounted && autoFollow) {
			scrollIntoId.value = 'chat-bottom-anchor';
		}
	});
}

function scrollToBottom(options: { force?: boolean } = {}) {
	if (options.force) {
		autoFollow = true;
		clearScrollTimer();
		lastAutoScrollAt = Date.now();
		triggerScrollToBottom();
		return;
	}
	if (!autoFollow) return;
	const elapsed = Date.now() - lastAutoScrollAt;
	if (elapsed >= SCROLL_THROTTLE_MS) {
		clearScrollTimer();
		lastAutoScrollAt = Date.now();
		triggerScrollToBottom();
	} else if (scrollTimer === null) {
		scrollTimer = setTimeout(() => {
			scrollTimer = null;
			if (!unmounted && autoFollow) {
				lastAutoScrollAt = Date.now();
				triggerScrollToBottom();
			}
		}, SCROLL_THROTTLE_MS - elapsed);
	}
}

function handleScroll(event: unknown) {
	const detail = (event as { detail?: { scrollTop?: number; deltaY?: number } })?.detail;
	const scrollTop = typeof detail?.scrollTop === 'number' ? detail.scrollTop : lastScrollTop;
	// 用户主动向上滚动超过 12px 时暂停自动滚底，允许安心翻阅历史记录
	if (scrollTop < lastScrollTop - 12) {
		autoFollow = false;
	}
	lastScrollTop = scrollTop;
}

function handleScrollToLower() {
	autoFollow = true;
}

function resolveErrorMessage(cause: unknown): string {
	if (cause instanceof ApiError) return cause.message;
	return friendlyRequestError(cause, 'AI 助手暂时无法回应，请稍后重试');
}

function askQuestion(rawText: string, options: { retryMessageId?: string } = {}) {
	const query = rawText.trim();
	if (!query || sending.value) return;

	sending.value = true;
	const cancellation = new Cancellation();
	activeStream?.abort();
	activeCancellation?.cancel();
	activeCancellation = cancellation;

	let assistantMsg: ChatMessage;

	if (options.retryMessageId) {
		const existing = messages.value.find((item) => item.id === options.retryMessageId);
		if (existing) {
			existing.status = 'loading';
			existing.content = '';
			existing.retryQuery = query;
			assistantMsg = existing;
		} else {
			assistantMsg = {
				id: nextId('ai'),
				role: 'assistant',
				content: '',
				status: 'loading',
				retryQuery: query,
			};
			messages.value.push(assistantMsg);
		}
	} else {
		draft.value = '';
		messages.value.push({
			id: nextId('user'),
			role: 'user',
			content: query,
			status: 'done',
		});
		assistantMsg = {
			id: nextId('ai'),
			role: 'assistant',
			content: '',
			status: 'loading',
			retryQuery: query,
		};
		messages.value.push(assistantMsg);
	}

	activeAssistantId = assistantMsg.id;
	scrollToBottom({ force: true });

	const finalizeSession = () => {
		if (activeCancellation === cancellation) {
			activeCancellation = null;
			activeStream = null;
			activeAssistantId = null;
		}
		if (!unmounted) {
			sending.value = false;
			scrollToBottom();
		}
	};

	const streamHandle = aiApi.chatStream(query, {
		signal: cancellation,
		onDelta: (delta) => {
			if (unmounted || !delta) return;
			const target = messages.value.find((item) => item.id === assistantMsg.id);
			if (!target) return;
			if (target.status === 'loading') {
				target.status = 'streaming';
			}
			target.content += delta;
			scrollToBottom();
		},
		onDone: () => {
			if (unmounted) return;
			const target = messages.value.find((item) => item.id === assistantMsg.id);
			if (target && target.status !== 'error') {
				if (target.content.length > 0) {
					target.status = 'done';
					target.retryQuery = undefined;
				} else if (cancellation.cancelled) {
					// 首字到达前被用户主动停止，移除空占位气泡
					messages.value = messages.value.filter((item) => item.id !== assistantMsg.id);
				} else {
					target.status = 'error';
					target.content = 'AI 助手未返回有效回答，请稍后重试';
					target.retryQuery = query;
				}
			}
			finalizeSession();
		},
		onError: (cause) => {
			if (unmounted || cancellation.cancelled || isRequestCancelled(cause)) {
				finalizeSession();
				return;
			}
			const target = messages.value.find((item) => item.id === assistantMsg.id);
			if (target) {
				if (target.content.length > 0) {
					// 已输出部分内容时保留已有回答，避免覆盖用户已阅读的文本
					target.status = 'done';
					target.retryQuery = undefined;
				} else {
					target.status = 'error';
					target.content = resolveErrorMessage(cause);
					target.retryQuery = query;
				}
			}
			finalizeSession();
		},
	});

	activeStream = streamHandle;
}

function handleStop() {
	if (!sending.value) return;
	const targetId = activeAssistantId;
	activeCancellation?.cancel();
	activeStream?.abort();
	activeStream = null;
	activeCancellation = null;
	activeAssistantId = null;

	if (targetId) {
		const target = messages.value.find((item) => item.id === targetId);
		if (target) {
			if (target.content.length > 0) {
				target.status = 'done';
				target.retryQuery = undefined;
			} else {
				messages.value = messages.value.filter((item) => item.id !== targetId);
			}
		}
	}
	sending.value = false;
}

function handleSend() {
	if (!canSend.value) return;
	askQuestion(draft.value);
}

function handleActionButton() {
	if (sending.value) {
		handleStop();
		return;
	}
	handleSend();
}

function handleQuickQuestion(question: string) {
	if (sending.value) return;
	askQuestion(question);
}

function handleRetry(message: ChatMessage) {
	if (sending.value || !message.retryQuery) return;
	askQuestion(message.retryQuery, { retryMessageId: message.id });
}
</script>

<template>
	<view class="ai-page">
		<SubPageNav title="AI 生态旅游助手" borderless />

		<scroll-view
			class="ai-scroll"
			scroll-y
			:scroll-into-view="scrollIntoId"
			scroll-with-animation
			:lower-threshold="60"
			@scroll="handleScroll"
			@scrolltolower="handleScrollToLower"
		>
			<view class="ai-content">
				<view class="ai-welcome">
					<view class="ai-welcome__head">
						<view class="ai-welcome__icon">
							<image
								class="ai-welcome__icon-img"
								:src="AI_ASSISTANT_ICON"
								mode="aspectFit"
								aria-hidden="true"
							/>
						</view>
						<text class="ai-welcome__guide" selectable>{{ WELCOME_GUIDE }}</text>
					</view>

					<view class="ai-quick-tags">
						<button
							v-for="question in QUICK_QUESTIONS"
							:key="question"
							class="ai-quick-tag"
							:disabled="sending"
							@click="handleQuickQuestion(question)"
						>
							<text class="ai-quick-tag__text">{{ question }}</text>
						</button>
					</view>
				</view>

				<view v-if="messages.length" class="ai-message-list">
					<view
						v-for="msg in messages"
						:key="msg.id"
						class="ai-message-row"
						:class="msg.role === 'user' ? 'ai-message-row--user' : 'ai-message-row--assistant'"
					>
						<view v-if="msg.role === 'assistant'" class="ai-avatar">
							<image
								class="ai-avatar__img"
								:src="AI_ASSISTANT_ICON"
								mode="aspectFit"
								aria-hidden="true"
							/>
						</view>

						<view
							class="ai-bubble"
							:class="[
								msg.role === 'user' ? 'ai-bubble--user' : 'ai-bubble--assistant',
								msg.status === 'error' ? 'ai-bubble--error' : '',
							]"
						>
							<view v-if="msg.status === 'loading'" class="ai-thinking">
								<view class="ai-thinking-dots" aria-hidden="true">
									<view class="ai-thinking-dot" />
									<view class="ai-thinking-dot" />
									<view class="ai-thinking-dot" />
								</view>
								<text class="ai-thinking-text">思考中…</text>
							</view>

							<template v-else-if="msg.status === 'error'">
								<text class="ai-error-text" selectable>{{ msg.content }}</text>
								<button
									class="ai-retry-btn"
									:disabled="sending"
									@click="handleRetry(msg)"
								>
									<LucideIcon name="refresh-cw" :size="24" color="#2f7d57" />
									<text class="ai-retry-btn__text">重新尝试</text>
								</button>
							</template>

							<MarkdownRichText
								v-else-if="msg.role === 'assistant'"
								:content="msg.content"
								:streaming="msg.status === 'streaming'"
							/>

							<text v-else class="ai-user-text" selectable>{{ msg.content }}</text>
						</view>
					</view>
				</view>

				<view id="chat-bottom-anchor" class="ai-bottom-anchor" />
			</view>
		</scroll-view>

		<view class="ai-composer-wrap">
			<view class="ai-composer-pill">
				<input
					v-model="draft"
					class="ai-input"
					type="text"
					:maxlength="1000"
					:disabled="sending"
					confirm-type="send"
					placeholder="输入你想了解的乡村或生态评价问题…"
					placeholder-class="ai-input-placeholder"
					@confirm="handleSend"
				/>
				<button
					class="ai-send-btn"
					:class="{
						'is-active': !sending && canSend,
						'is-stopping': sending,
					}"
					:disabled="!sending && !canSend"
					:aria-label="sending ? '停止生成' : '发送问题'"
					@click="handleActionButton"
				>
					<view v-if="sending" class="ai-stop-square" aria-hidden="true" />
					<LucideIcon
						v-else
						name="arrow-up"
						:size="32"
						:color="canSend ? '#ffffff' : '#9aa8a0'"
						:stroke-width="2.1"
					/>
				</button>
			</view>
			<text class="ai-disclaimer">生态评分为项目试算结果，不代表国家环境质量标准</text>
		</view>
	</view>
</template>

<style scoped lang="scss">
.ai-page {
	display: flex;
	flex-direction: column;
	height: 100vh;
	max-width: 750rpx;
	margin: 0 auto;
	background: #f7f8f5;
	color: #1d2621;
	overflow: hidden;
}

.ai-scroll {
	flex: 1;
	min-height: 0;
}

.ai-content {
	padding: 20rpx 28rpx 28rpx;
	box-sizing: border-box;
}

.ai-welcome {
	padding: 12rpx 4rpx 8rpx;
}

.ai-welcome__head {
	display: flex;
	align-items: flex-start;
	gap: 18rpx;
}

.ai-welcome__icon {
	width: 68rpx;
	height: 68rpx;
	border-radius: 50%;
	background: #edf6f0;
	border: 1rpx solid rgba(52, 148, 92, 0.16);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	margin-top: 2rpx;
	box-sizing: border-box;
}

.ai-welcome__icon-img {
	display: block;
	width: 42rpx;
	height: 42rpx;
}

.ai-welcome__guide {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	line-height: 1.65;
	color: #46544c;
	word-break: break-word;
}

.ai-quick-tags {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
	margin-top: 22rpx;
}

.ai-quick-tag {
	display: inline-flex;
	align-items: center;
	max-width: 100%;
	padding: 14rpx 24rpx;
	margin: 0;
	border: 1rpx solid #e3ebe6;
	border-radius: 999rpx;
	background: #ffffff;
	text-align: left;
	line-height: 1.4;
	transition: background-color 150ms ease, border-color 150ms ease;
}

.ai-quick-tag::after {
	border: 0;
}

.ai-quick-tag:active {
	background: #edf5f0;
	border-color: #cfe0d5;
}

.ai-quick-tag[disabled] {
	opacity: 0.55;
}

.ai-quick-tag__text {
	font-size: 24rpx;
	font-weight: 500;
	color: #2b5c43;
	white-space: normal;
	word-break: break-word;
}

.ai-message-list {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
	margin-top: 28rpx;
}

.ai-message-row {
	display: flex;
	align-items: flex-start;
	gap: 14rpx;
	width: 100%;
	min-width: 0;
}

.ai-message-row--user {
	justify-content: flex-end;
}

.ai-message-row--assistant {
	justify-content: flex-start;
}

.ai-avatar {
	width: 56rpx;
	height: 56rpx;
	border-radius: 50%;
	background: #edf6f0;
	border: 1rpx solid rgba(52, 148, 92, 0.16);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	margin-top: 4rpx;
	box-sizing: border-box;
}

.ai-avatar__img {
	display: block;
	width: 34rpx;
	height: 34rpx;
}

.ai-bubble {
	box-sizing: border-box;
	border-radius: 24rpx;
	min-width: 0;
}

.ai-bubble--user {
	max-width: 78%;
	padding: 20rpx 26rpx;
	background: linear-gradient(135deg, #3e8d64 0%, #2e7552 100%);
	color: #ffffff;
	border-bottom-right-radius: 8rpx;
}

.ai-bubble--assistant {
	flex: 1;
	max-width: calc(100% - 70rpx);
	padding: 22rpx 26rpx;
	background: #ffffff;
	color: #27302b;
	border: 1rpx solid #eaefe9;
	border-top-left-radius: 8rpx;
}

.ai-bubble--error {
	background: #fff8f7;
	border-color: #f3d7d3;
}

.ai-user-text {
	display: block;
	font-size: 28rpx;
	line-height: 1.62;
	color: #ffffff;
	white-space: pre-wrap;
	word-break: break-word;
}

.ai-thinking {
	display: inline-flex;
	align-items: center;
	gap: 14rpx;
}

.ai-thinking-dots {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
}

.ai-thinking-dot {
	width: 10rpx;
	height: 10rpx;
	border-radius: 50%;
	background: #3a855e;
	animation: aiPulse 1.2s infinite ease-in-out;
}

.ai-thinking-dot:nth-child(2) {
	animation-delay: 0.2s;
}

.ai-thinking-dot:nth-child(3) {
	animation-delay: 0.4s;
}

@keyframes aiPulse {
	0%,
	80%,
	100% {
		opacity: 0.3;
		transform: scale(0.85);
	}
	40% {
		opacity: 1;
		transform: scale(1.1);
	}
}

.ai-thinking-text {
	font-size: 26rpx;
	color: #627068;
}

.ai-error-text {
	display: block;
	font-size: 26rpx;
	line-height: 1.55;
	color: #b43c32;
	white-space: pre-wrap;
	word-break: break-word;
}

.ai-retry-btn {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	height: 54rpx;
	margin: 16rpx 0 0;
	padding: 0 22rpx;
	border: 1rpx solid #d4e3d9;
	border-radius: 999rpx;
	background: #ffffff;
	line-height: 1;
}

.ai-retry-btn::after {
	border: 0;
}

.ai-retry-btn__text {
	font-size: 24rpx;
	font-weight: 500;
	color: #2f7d57;
}

.ai-bottom-anchor {
	height: 16rpx;
}

.ai-composer-wrap {
	flex-shrink: 0;
	padding: 14rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	background: #f7f8f5;
}

.ai-composer-pill {
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: 10rpx 10rpx 10rpx 28rpx;
	border-radius: 999rpx;
	background: #ffffff;
	border: 1rpx solid #e2eae5;
	box-sizing: border-box;
}

.ai-input {
	flex: 1;
	min-width: 0;
	height: 64rpx;
	font-size: 27rpx;
	color: #1d2621;
	background: transparent;
}

.ai-input-placeholder {
	color: #9ba6a0;
}

.ai-send-btn {
	flex-shrink: 0;
	width: 64rpx;
	height: 64rpx;
	padding: 0;
	margin: 0;
	border: 0;
	border-radius: 50%;
	background: #e5ece7;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	transition: background-color 150ms ease, transform 150ms ease;
}

.ai-send-btn::after {
	border: 0;
}

.ai-send-btn.is-active {
	background: #2f7d57;
}

.ai-send-btn.is-active:active {
	transform: scale(0.94);
	background: #266948;
}

.ai-send-btn.is-stopping {
	background: #24332b;
}

.ai-send-btn.is-stopping:active {
	transform: scale(0.94);
	background: #18231d;
}

.ai-stop-square {
	width: 22rpx;
	height: 22rpx;
	border-radius: 5rpx;
	background: #ffffff;
}

.ai-disclaimer {
	display: block;
	margin-top: 12rpx;
	text-align: center;
	font-size: 20rpx;
	line-height: 1.4;
	color: #a8b2ad;
}

@media (prefers-reduced-motion: reduce) {
	.ai-thinking-dot {
		animation: none !important;
	}
	.ai-quick-tag,
	.ai-send-btn {
		transition: none !important;
	}
}
</style>
