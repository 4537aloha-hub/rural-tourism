<script setup lang="ts">
	defineProps<{ name : 'leaf' | 'home' | 'family' | 'basket' | 'search' }>();
</script>
<template>
	<view class="travel-glyph" :class="`glyph-${name}`" aria-hidden="true">
		<view class="part-one" />
		<view class="part-two" />
		<view class="part-three" />
		<view v-if="name === 'family' || name === 'basket'" class="part-four" />
	</view>
</template>
<style scoped lang="scss">
	.travel-glyph {
		position: relative;
		width: 48rpx;
		height: 48rpx;
		flex-shrink: 0;
	}

	.travel-glyph view {
		position: absolute;
		box-sizing: border-box;
	}

	.glyph-leaf .part-one {
		width: 26rpx;
		height: 36rpx;
		left: 12rpx;
		top: 4rpx;
		border: 3rpx solid currentColor;
		border-radius: 28rpx 0 28rpx 0;
		transform: rotate(-14deg);
	}

	.glyph-leaf .part-two {
		width: 3rpx;
		height: 30rpx;
		background: currentColor;
		left: 23rpx;
		top: 16rpx;
		transform: rotate(17deg);
	}

	.glyph-home .part-one {
		width: 29rpx;
		height: 29rpx;
		left: 10rpx;
		top: 6rpx;
		border-top: 3rpx solid currentColor;
		border-left: 3rpx solid currentColor;
		transform: rotate(45deg);
		border-radius: 3rpx;
	}

	.glyph-home .part-two {
		width: 31rpx;
		height: 27rpx;
		left: 9rpx;
		top: 18rpx;
		border: 3rpx solid currentColor;
		border-top: 0;
		border-radius: 0 0 3rpx 3rpx;
	}

	.glyph-home .part-three {
		width: 10rpx;
		height: 17rpx;
		left: 19rpx;
		top: 28rpx;
		border: 3rpx solid currentColor;
		border-bottom: 0;
	}

	.glyph-family .part-one,
	.glyph-family .part-two {
		width: 13rpx;
		height: 13rpx;
		top: 6rpx;
		border: 3rpx solid currentColor;
		border-radius: 50%;
	}

	.glyph-family .part-one {
		left: 5rpx;
	}

	.glyph-family .part-two {
		right: 5rpx;
		top: 12rpx;
		width: 11rpx;
		height: 11rpx;
	}

	.glyph-family .part-three,
	.glyph-family .part-four {
		left: 1rpx;
		top: 23rpx;
		width: 23rpx;
		height: 21rpx;
		border: 3rpx solid currentColor;
		border-radius: 16rpx 16rpx 3rpx 3rpx;
	}

	.glyph-family .part-four {
		left: auto;
		right: 1rpx;
		top: 27rpx;
		height: 17rpx;
		width: 20rpx;
	}

	.glyph-basket .part-one {
		left: 6rpx;
		top: 20rpx;
		width: 36rpx;
		height: 24rpx;
		border: 3rpx solid currentColor;
		border-radius: 3rpx 3rpx 9rpx 9rpx;
	}

	.glyph-basket .part-two {
		left: 14rpx;
		top: 5rpx;
		width: 21rpx;
		height: 21rpx;
		border-top: 3rpx solid currentColor;
		border-left: 3rpx solid currentColor;
		transform: rotate(45deg);
		border-radius: 4rpx;
	}

	.glyph-basket .part-three,
	.glyph-basket .part-four {
		top: 27rpx;
		width: 3rpx;
		height: 10rpx;
		background: currentColor;
	}

	.glyph-basket .part-three {
		left: 18rpx;
	}

	.glyph-basket .part-four {
		right: 17rpx;
	}

	.glyph-search .part-one {
		width: 28rpx;
		height: 28rpx;
		border: 3rpx solid currentColor;
		border-radius: 50%;
		left: 6rpx;
		top: 5rpx;
	}

	.glyph-search .part-two {
		width: 3rpx;
		height: 17rpx;
		left: 34rpx;
		top: 28rpx;
		background: currentColor;
		border-radius: 3rpx;
		transform: rotate(-45deg);
	}
</style>
