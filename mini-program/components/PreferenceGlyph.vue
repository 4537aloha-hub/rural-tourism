<script setup lang="ts">
defineProps<{
	name:
		| 'leaf'
		| 'camera'
		| 'home'
		| 'food'
		| 'family'
		| 'tent'
		| 'fruit'
		| 'fish'
		| 'flower'
		| 'walk'
		| 'culture'
		| 'farm'
		| 'currency'
		| 'location'
		| 'car'
		| 'tag'
		| 'eye'
		| 'mountain'
		| 'info';
}>();
</script>

<template>
	<view class="preference-glyph" :class="`glyph-${name}`" aria-hidden="true">
		<view class="glyph-part part-one" />
		<view class="glyph-part part-two" />
		<view class="glyph-part part-three" />
		<view class="glyph-part part-four" />
		<text v-if="name === 'currency'" class="glyph-symbol">¥</text>
		<text v-if="name === 'info'" class="glyph-symbol info-symbol">i</text>
	</view>
</template>

<style scoped lang="scss">
.preference-glyph {
	position: relative;
	width: 40rpx;
	height: 40rpx;
	flex: 0 0 40rpx;
	color: currentColor;
}
.glyph-part {
	position: absolute;
	box-sizing: border-box;
}
.glyph-leaf .part-one {
	left: 9rpx;
	top: 3rpx;
	width: 23rpx;
	height: 31rpx;
	border: 3rpx solid currentColor;
	border-radius: 25rpx 0 25rpx 0;
	transform: rotate(-15deg);
}
.glyph-leaf .part-two {
	left: 19rpx;
	top: 15rpx;
	width: 3rpx;
	height: 22rpx;
	background: currentColor;
	transform: rotate(17deg);
}
.glyph-camera .part-one {
	left: 4rpx;
	top: 11rpx;
	width: 32rpx;
	height: 23rpx;
	border: 3rpx solid currentColor;
	border-radius: 5rpx;
}
.glyph-camera .part-two {
	left: 12rpx;
	top: 5rpx;
	width: 12rpx;
	height: 8rpx;
	border: 3rpx solid currentColor;
	border-bottom: 0;
	border-radius: 4rpx 4rpx 0 0;
}
.glyph-camera .part-three {
	left: 15rpx;
	top: 16rpx;
	width: 11rpx;
	height: 11rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-home .part-one,
.glyph-farm .part-one {
	left: 8rpx;
	top: 4rpx;
	width: 23rpx;
	height: 23rpx;
	border-top: 3rpx solid currentColor;
	border-left: 3rpx solid currentColor;
	transform: rotate(45deg);
}
.glyph-home .part-two,
.glyph-farm .part-two {
	left: 7rpx;
	top: 17rpx;
	width: 27rpx;
	height: 20rpx;
	border: 3rpx solid currentColor;
	border-top: 0;
	border-radius: 0 0 3rpx 3rpx;
}
.glyph-home .part-three,
.glyph-farm .part-three {
	left: 17rpx;
	top: 26rpx;
	width: 8rpx;
	height: 11rpx;
	border: 3rpx solid currentColor;
	border-bottom: 0;
}
.glyph-food .part-one,
.glyph-food .part-two {
	top: 4rpx;
	width: 3rpx;
	background: currentColor;
}
.glyph-food .part-one {
	left: 11rpx;
	height: 32rpx;
}
.glyph-food .part-two {
	left: 27rpx;
	height: 29rpx;
	border-radius: 4rpx;
}
.glyph-food .part-three {
	left: 6rpx;
	top: 4rpx;
	width: 13rpx;
	height: 13rpx;
	border-right: 3rpx solid currentColor;
	border-left: 3rpx solid currentColor;
}
.glyph-family .part-one,
.glyph-family .part-two {
	top: 4rpx;
	width: 12rpx;
	height: 12rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-family .part-one {
	left: 6rpx;
}
.glyph-family .part-two {
	right: 5rpx;
	top: 8rpx;
	width: 11rpx;
	height: 11rpx;
}
.glyph-family .part-three,
.glyph-family .part-four {
	left: 1rpx;
	top: 21rpx;
	width: 22rpx;
	height: 16rpx;
	border: 3rpx solid currentColor;
	border-bottom: 0;
	border-radius: 18rpx 18rpx 0 0;
}
.glyph-family .part-four {
	left: auto;
	right: 0;
	top: 24rpx;
	width: 19rpx;
	height: 13rpx;
}
.glyph-tent .part-one {
	left: 4rpx;
	top: 5rpx;
	width: 0;
	height: 0;
	border-right: 16rpx solid transparent;
	border-bottom: 29rpx solid currentColor;
	border-left: 16rpx solid transparent;
}
.glyph-tent .part-two {
	left: 14rpx;
	top: 20rpx;
	width: 12rpx;
	height: 14rpx;
	border: 2rpx solid #f7f7ef;
	border-bottom: 0;
}
.glyph-fruit .part-one {
	left: 7rpx;
	top: 11rpx;
	width: 26rpx;
	height: 24rpx;
	border: 3rpx solid currentColor;
	border-radius: 45% 45% 48% 48%;
}
.glyph-fruit .part-two {
	left: 18rpx;
	top: 4rpx;
	width: 3rpx;
	height: 10rpx;
	background: currentColor;
	transform: rotate(-13deg);
}
.glyph-fruit .part-three {
	left: 21rpx;
	top: 4rpx;
	width: 10rpx;
	height: 6rpx;
	border: 2rpx solid currentColor;
	border-radius: 10rpx 0 10rpx 0;
	transform: rotate(-20deg);
}
.glyph-fish .part-one {
	left: 5rpx;
	top: 10rpx;
	width: 26rpx;
	height: 18rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-fish .part-two {
	right: 1rpx;
	top: 12rpx;
	width: 0;
	height: 0;
	border-top: 8rpx solid transparent;
	border-bottom: 8rpx solid transparent;
	border-left: 10rpx solid currentColor;
}
.glyph-fish .part-three {
	left: 11rpx;
	top: 17rpx;
	width: 4rpx;
	height: 4rpx;
	border-radius: 50%;
	background: currentColor;
}
.glyph-flower .part-one,
.glyph-flower .part-two,
.glyph-flower .part-three,
.glyph-flower .part-four {
	width: 11rpx;
	height: 11rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-flower .part-one {
	left: 14rpx;
	top: 1rpx;
}
.glyph-flower .part-two {
	left: 2rpx;
	top: 14rpx;
}
.glyph-flower .part-three {
	right: 2rpx;
	top: 14rpx;
}
.glyph-flower .part-four {
	left: 14rpx;
	bottom: 1rpx;
}
.glyph-walk .part-one {
	left: 17rpx;
	top: 2rpx;
	width: 8rpx;
	height: 8rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-walk .part-two {
	left: 18rpx;
	top: 13rpx;
	width: 3rpx;
	height: 15rpx;
	background: currentColor;
	transform: rotate(12deg);
}
.glyph-walk .part-three {
	left: 8rpx;
	top: 18rpx;
	width: 22rpx;
	border-top: 3rpx solid currentColor;
	transform: rotate(-17deg);
}
.glyph-walk .part-four {
	left: 14rpx;
	top: 25rpx;
	width: 17rpx;
	height: 11rpx;
	border-bottom: 3rpx solid currentColor;
	border-left: 3rpx solid currentColor;
	transform: skew(-25deg);
}
.glyph-culture .part-one {
	left: 5rpx;
	top: 8rpx;
	width: 30rpx;
	height: 8rpx;
	border: 3rpx solid currentColor;
	transform: skewY(-14deg);
}
.glyph-culture .part-two {
	left: 7rpx;
	top: 18rpx;
	width: 26rpx;
	height: 17rpx;
	border-right: 3rpx solid currentColor;
	border-left: 3rpx solid currentColor;
}
.glyph-culture .part-three {
	left: 4rpx;
	top: 35rpx;
	width: 32rpx;
	border-top: 3rpx solid currentColor;
}
.glyph-culture .part-four {
	left: 17rpx;
	top: 18rpx;
	width: 3rpx;
	height: 17rpx;
	background: currentColor;
}
.glyph-farm .part-four {
	left: 29rpx;
	top: 23rpx;
	width: 10rpx;
	height: 11rpx;
	border: 2rpx solid currentColor;
	border-radius: 10rpx 0 10rpx 0;
	transform: rotate(-22deg);
}
.glyph-currency .glyph-symbol {
	position: absolute;
	top: -2rpx;
	right: 0;
	bottom: 0;
	left: 0;
	font-size: 34rpx;
	font-weight: 600;
	line-height: 40rpx;
	text-align: center;
}
.glyph-location .part-one {
	left: 8rpx;
	top: 2rpx;
	width: 24rpx;
	height: 24rpx;
	border: 3rpx solid currentColor;
	border-radius: 50% 50% 50% 0;
	transform: rotate(-45deg);
}
.glyph-location .part-two {
	left: 16rpx;
	top: 10rpx;
	width: 8rpx;
	height: 8rpx;
	border: 2rpx solid currentColor;
	border-radius: 50%;
}
.glyph-car .part-one {
	left: 4rpx;
	top: 14rpx;
	width: 32rpx;
	height: 15rpx;
	border: 3rpx solid currentColor;
	border-radius: 5rpx;
}
.glyph-car .part-two {
	left: 9rpx;
	top: 7rpx;
	width: 22rpx;
	height: 10rpx;
	border: 3rpx solid currentColor;
	border-bottom: 0;
	border-radius: 7rpx 7rpx 0 0;
}
.glyph-car .part-three,
.glyph-car .part-four {
	top: 26rpx;
	width: 7rpx;
	height: 7rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
	background: #fffef9;
}
.glyph-car .part-three {
	left: 8rpx;
}
.glyph-car .part-four {
	right: 8rpx;
}
.glyph-tag .part-one {
	left: 5rpx;
	top: 7rpx;
	width: 26rpx;
	height: 26rpx;
	border: 3rpx solid currentColor;
	border-radius: 5rpx;
	transform: rotate(45deg);
}
.glyph-tag .part-two {
	left: 25rpx;
	top: 8rpx;
	width: 5rpx;
	height: 5rpx;
	border-radius: 50%;
	background: currentColor;
}
.glyph-eye .part-one {
	left: 3rpx;
	top: 9rpx;
	width: 34rpx;
	height: 22rpx;
	border: 3rpx solid currentColor;
	border-radius: 50% / 60%;
}
.glyph-eye .part-two {
	left: 14rpx;
	top: 14rpx;
	width: 12rpx;
	height: 12rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-mountain .part-one {
	left: 2rpx;
	top: 9rpx;
	width: 20rpx;
	height: 20rpx;
	border-top: 3rpx solid currentColor;
	border-left: 3rpx solid currentColor;
	transform: rotate(45deg);
}
.glyph-mountain .part-two {
	left: 18rpx;
	top: 13rpx;
	width: 16rpx;
	height: 16rpx;
	border-top: 3rpx solid currentColor;
	border-left: 3rpx solid currentColor;
	transform: rotate(45deg);
}
.glyph-info .part-one {
	left: 4rpx;
	top: 4rpx;
	width: 32rpx;
	height: 32rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.glyph-info .glyph-symbol {
	position: absolute;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 40rpx;
	text-align: center;
}
</style>
