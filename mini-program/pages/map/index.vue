<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
const { onShow, onHide } = lifecycle;
import DetailLineIcon from '../../components/DetailLineIcon.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import MapVillageRow from '../../components/map/MapVillageRow.vue';
import MapOptions from '../../components/map/MapOptions.vue';
import {
	MAP_PIN_ICON_PATH,
	formatOrdinal,
	mapMarkers,
	projectMapPins,
} from '../../components/map/presentation';
import { TENCENT_MAP_KEY } from '../../api/runtime';
import { tourismApi } from '../../api/tourism';
import { useSessionStore } from '../../stores/session';
import { DEMO_ORIGINS } from '../../config/tourism';
import { openVillage } from '../../utils/navigation';
import { getCapsuleBottomInset, getStatusBarInset } from '../../utils/navigationInset';
import { locate, type Coordinates } from '../../utils/location';
import { createPagedList, uniqueLocated } from '../../utils/pagedList';
import { villageMapFeedback } from '../../utils/pageFeedback';
import { villageHasDisplayableLocation } from '../../utils/villageData';
import { isRequestCancelled, PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import { distanceKm as straightLineDistanceKm } from '../../utils/preferences';
import { resolveRegionFromCoordinates, type CityOrigin } from '../../utils/regionCatalog';
import type { Village, Recommendation } from '../../types/tourism';

interface BrowserScriptElement {
	id: string;
	src: string;
	async: boolean;
	onload: (() => void) | null;
	onerror: (() => void) | null;
	remove?: () => void;
}
interface BrowserHost {
	document?: {
		head?: { appendChild(node: BrowserScriptElement): void };
		getElementById(id: string): object | null;
		createElement(tag: string): BrowserScriptElement;
	};
	navigator?: {
		geolocation?: {
			getCurrentPosition(
				success: (pos: { coords: { longitude: number; latitude: number } }) => void,
				error: (err: unknown) => void,
				options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
			): void;
		};
	};
	TMap?: TMapNamespace;
}
interface TMapLatLngInstance {
	lat: number;
	lng: number;
}
interface TMapLatLngBoundsInstance {
	extend?(point: TMapLatLngInstance): void;
}
interface TMapMarkerStyleInstance {
	readonly __brand?: 'MarkerStyle';
}
interface TMapLabelStyleInstance {
	readonly __brand?: 'LabelStyle';
}
interface TMapMarkerGeometry {
	id: string;
	styleId: string;
	position: TMapLatLngInstance;
	properties?: { villageId?: number; title?: string };
}
interface TMapLabelGeometry {
	id: string;
	styleId: string;
	position: TMapLatLngInstance;
	content: string;
}
interface TMapMultiMarkerInstance {
	on(
		event: string,
		handler: (evt: { geometry?: TMapMarkerGeometry }) => void,
	): void;
	setMap(map: TMapMapInstance | null): void;
}
interface TMapMultiLabelInstance {
	setMap(map: TMapMapInstance | null): void;
}
interface TMapMapInstance {
	easeTo(
		status: { center?: TMapLatLngInstance; zoom?: number },
		opts?: { duration?: number },
	): void;
	getZoom(): number;
	fitBounds(
		bounds: TMapLatLngBoundsInstance,
		opts?: {
			padding?: number | { top: number; right: number; bottom: number; left: number };
			minZoom?: number;
			maxZoom?: number;
			ease?: { duration?: number };
		},
	): void;
	destroy(): void;
}
interface TMapNamespace {
	LatLng: new (lat: number, lng: number) => TMapLatLngInstance;
	LatLngBounds: new (
		sw: TMapLatLngInstance,
		ne: TMapLatLngInstance,
	) => TMapLatLngBoundsInstance;
	Map: new (
		container: object | string,
		options: {
			center: TMapLatLngInstance;
			zoom?: number;
			viewMode?: '2D' | '3D';
			showControl?: boolean;
		},
	) => TMapMapInstance;
	MarkerStyle: new (options: {
		width: number;
		height: number;
		src: string;
		anchor: { x: number; y: number };
	}) => TMapMarkerStyleInstance;
	MultiMarker: new (options: {
		map: TMapMapInstance;
		styles: Record<string, TMapMarkerStyleInstance>;
		geometries: TMapMarkerGeometry[];
	}) => TMapMultiMarkerInstance;
	LabelStyle: new (options: {
		color: string;
		size: number;
		offset?: { x: number; y: number };
		backgroundColor?: string;
		borderRadius?: number;
		padding?: string;
		alignment?: 'left' | 'center' | 'right';
		verticalAlignment?: 'top' | 'middle' | 'bottom';
	}) => TMapLabelStyleInstance;
	MultiLabel: new (options: {
		map: TMapMapInstance;
		styles: Record<string, TMapLabelStyleInstance>;
		geometries: TMapLabelGeometry[];
	}) => TMapMultiLabelInstance;
}

// 腾讯地图坐标顺序为 [纬度, 经度]，默认聚焦浙江杭湖乡野片区
const DEFAULT_H5_LAT = 30.2741;
const DEFAULT_H5_LNG = 120.1551;
const browserHost = globalThis as unknown as BrowserHost;
const tencentMapKey = TENCENT_MAP_KEY;
let tmapSdkPromise: Promise<TMapNamespace> | null = null;

const pager = createPagedList<Village>(
	(page, size) => tourismApi.villagesPage(page, size),
	100,
	true,
);
const pageState = pager.state;
const villages = computed(() => pageState.items);
const session = useSessionStore(),
	recommendations = ref<Recommendation[]>([]),
	selected = ref<number | null>(null),
	origin = ref<Coordinates | null>(null),
	originLabel = ref('未选出发地'),
	detectedProvince = ref(''),
	locationNote = ref('无需定位也能浏览乡村；示例坐标仅供距离参考。'),
	locating = ref(false),
	recommending = ref(false),
	recommendationNote = ref('');
let originManuallyCleared = false;
let autoLocateAttempted = false;
const mapFocus = ref<Coordinates | null>(null);
const sortMode = ref<'default' | 'distance'>('default');
const showOptions = ref(false),
	listExpanded = ref(false);
const sheetDragStartY = ref<number | null>(null),
	sheetDragOffset = ref(0),
	sheetDragging = ref(false);

function startSheetDrag(clientY: number) {
	sheetDragStartY.value = clientY;
	sheetDragOffset.value = 0;
	sheetDragging.value = true;
}

function moveSheetDrag(clientY: number) {
	if (!sheetDragging.value || sheetDragStartY.value === null) return;
	const delta = clientY - sheetDragStartY.value;
	if (!listExpanded.value) {
		sheetDragOffset.value = Math.max(-140, Math.min(40, delta));
	} else {
		sheetDragOffset.value = Math.max(-30, Math.min(180, delta));
	}
}

function endSheetDrag() {
	if (!sheetDragging.value) return;
	const offset = sheetDragOffset.value;
	sheetDragging.value = false;
	sheetDragStartY.value = null;
	sheetDragOffset.value = 0;
	if (!listExpanded.value && offset <= -40) {
		listExpanded.value = true;
	} else if (listExpanded.value && offset >= 40) {
		listExpanded.value = false;
	}
}

function onSheetTouchStart(event: { touches?: Array<{ clientY: number }> }) {
	const y = event.touches?.[0]?.clientY;
	if (typeof y === 'number') startSheetDrag(y);
}

function onSheetTouchMove(event: { touches?: Array<{ clientY: number }> }) {
	const y = event.touches?.[0]?.clientY;
	if (typeof y === 'number') moveSheetDrag(y);
}

function onSheetTouchEnd() {
	endSheetDrag();
}

function onSheetMouseDown(event: { clientY?: number }) {
	if (typeof event.clientY !== 'number') return;
	startSheetDrag(event.clientY);
	if (typeof window !== 'undefined') {
		const onMove = (e: MouseEvent) => moveSheetDrag(e.clientY);
		const onUp = () => {
			endSheetDrag();
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
		};
		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
	}
}
const mapFailure = ref(''),
	mapReady = ref(false),
	mapKey = ref(0),
	mapScale = ref(8),
	nativeInitialCenter = ref<Coordinates | null>(null),
	nativeInitialScale = ref(10);
let nativeMap = false;
// #ifdef MP-WEIXIN
nativeMap = true;
// #endif
let isH5 = false;
// #ifdef H5
isH5 = typeof browserHost.document !== 'undefined';
// #endif
const tmapContainer = ref<object | { $el?: object } | null>(null);
const tmapReady = ref(false);
const tmapLoadFailed = ref(false);
const h5TMapEnabled = computed(() => isH5 && !!tencentMapKey && !tmapLoadFailed.value);
const h5TMapReady = computed(() => h5TMapEnabled.value && tmapReady.value);
let tmapApi: TMapNamespace | null = null;
let tmapInstance: TMapMapInstance | null = null;
let tmapMarkerLayer: TMapMultiMarkerInstance | null = null;
let tmapLabelLayer: TMapMultiLabelInstance | null = null;
let tmapInitPromise: Promise<void> | null = null;
let tmapAutoFitted = false;

const statusInset = getStatusBarInset();
const expandedSafeTop = Math.max(getCapsuleBottomInset(20, 12), statusInset + 56);
const loading = computed(() => pageState.loading && !villages.value.length);
const error = computed(() => (!villages.value.length ? pageState.error : ''));
let active = true;
let recommendationRun = 0,
	locationRun = 0;

watch(
	() => session.authRevision,
	() => {
		recommendationRun++;
		recommendations.value = [];
		recommendationNote.value = '';
		recommending.value = false;
	},
	{ flush: 'sync' },
);

const selectedVillage = computed(() => villages.value.find((v) => v.id === selected.value)),
	selectedScore = computed(() =>
		recommendations.value.find((v) => v.villageId === selected.value),
	);
const markers = computed(() => mapMarkers(villages.value, selected.value));
const sequence = computed(() => new Map(villages.value.map((v, index) => [v.id, index + 1])));
const located = computed(() =>
	uniqueLocated(villages.value.filter(villageHasDisplayableLocation)).filter(
		(v): v is Village & { coordinates: Coordinates } => v.coordinates !== null,
	),
);
const hasLocatedPins = computed(() => located.value.length > 0);
const projectedPins = computed(() => projectMapPins(located.value, sequence.value));
const totalCount = computed(() =>
	pageState.total > 0 ? pageState.total : villages.value.length,
);
const center = computed(
	() => mapFocus.value ?? origin.value ?? located.value[0]?.coordinates ?? null,
);

let mapTimer: ReturnType<typeof setTimeout> | undefined;
let focusUnlockTimer: ReturnType<typeof setTimeout> | undefined;
let isFocusing = false;
let mapRun = 0,
	checkingMap = false;
function lockFocus(duration = 600) {
	isFocusing = true;
	clearTimeout(focusUnlockTimer);
	focusUnlockTimer = setTimeout(() => {
		isFocusing = false;
		focusUnlockTimer = undefined;
	}, duration);
}
function stopMapCheck() {
	clearTimeout(mapTimer);
	mapTimer = undefined;
	checkingMap = false;
	mapRun++;
}
onUnmounted(() => {
	stopMapCheck();
	clearTimeout(focusUnlockTimer);
	focusUnlockTimer = undefined;
	isFocusing = false;
	destroyH5TMap();
});

function resolveH5MapElement(): object | null {
	if (!isH5 || !browserHost.document) return null;
	const raw = tmapContainer.value;
	if (raw && typeof (raw as { $el?: object }).$el === 'object' && (raw as { $el?: object }).$el) {
		return (raw as { $el: object }).$el;
	}
	if (raw && typeof (raw as { nodeType?: unknown }).nodeType === 'number') {
		return raw;
	}
	return browserHost.document.getElementById('tmap-village-container');
}

function buildTMapPinSvg(_ordinal: string, color: string, isSelected: boolean) {
	if (!isSelected) {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7.5" fill="${color}" stroke="#FFFFFF" stroke-width="2"/><circle cx="9" cy="9" r="2.4" fill="#FFFFFF" fill-opacity="0.92"/></svg>`;
		return `data:image/svg+xml,${encodeURIComponent(svg)}`;
	}
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="32" viewBox="0 0 26 32"><ellipse cx="13" cy="29.5" rx="5.5" ry="2" fill="#1A241E" fill-opacity="0.22"/><path d="M13 1.5C6.9 1.5 2 6.4 2 12.5c0 7.4 9.2 15.6 10.3 16.6a1 1 0 0 0 1.4 0C14.8 28.1 24 19.9 24 12.5 24 6.4 19.1 1.5 13 1.5z" fill="${color}" stroke="#FFFFFF" stroke-width="2"/><circle cx="13" cy="12" r="4.2" fill="#FFFFFF"/></svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function buildTMapOriginSvg() {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><circle cx="11" cy="11" r="9.5" fill="#1E4D36" fill-opacity="0.18"/><circle cx="11" cy="11" r="4.8" fill="#1E4D36" stroke="#FFFFFF" stroke-width="2"/></svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function loadTencentMapSdk(key: string): Promise<TMapNamespace> {
	if (browserHost.TMap?.Map) return Promise.resolve(browserHost.TMap);
	if (tmapSdkPromise) return tmapSdkPromise;
	tmapSdkPromise = new Promise<TMapNamespace>((resolve, reject) => {
		const doc = browserHost.document;
		if (!doc || !doc.head) {
			tmapSdkPromise = null;
			reject(new Error('DOM unavailable'));
			return;
		}
		const timer = setTimeout(() => {
			tmapSdkPromise = null;
			reject(new Error('Tencent Map SDK load timeout'));
		}, 12000);
		const existing = doc.getElementById('tmap-gljs-sdk') as BrowserScriptElement | null;
		if (existing) existing.remove?.();
		const script = doc.createElement('script');
		script.id = 'tmap-gljs-sdk';
		script.async = true;
		script.src = `https://map.qq.com/api/gljs?v=1.exp&key=${encodeURIComponent(key)}`;
		script.onload = () => {
			clearTimeout(timer);
			if (browserHost.TMap?.Map) {
				resolve(browserHost.TMap);
			} else {
				tmapSdkPromise = null;
				reject(new Error('Tencent Map SDK unavailable'));
			}
		};
		script.onerror = () => {
			clearTimeout(timer);
			tmapSdkPromise = null;
			reject(new Error('Tencent Map SDK failed to load'));
		};
		doc.head.appendChild(script);
	});
	return tmapSdkPromise;
}

function clearTMapOverlays() {
	if (tmapMarkerLayer) {
		try {
			tmapMarkerLayer.setMap(null);
		} catch {
			/* ignore */
		}
		tmapMarkerLayer = null;
	}
	if (tmapLabelLayer) {
		try {
			tmapLabelLayer.setMap(null);
		} catch {
			/* ignore */
		}
		tmapLabelLayer = null;
	}
}

function syncTMapOverlays(fitIfInitial = false) {
	if (!tmapInstance || !tmapApi) return;
	clearTMapOverlays();

	const styles: Record<string, TMapMarkerStyleInstance> = {};
	const geometries: TMapMarkerGeometry[] = [];
	const labelGeometries: TMapLabelGeometry[] = [];

	if (origin.value) {
		styles.origin = new tmapApi.MarkerStyle({
			width: 22,
			height: 22,
			src: buildTMapOriginSvg(),
			anchor: { x: 11, y: 11 },
		});
		geometries.push({
			id: 'origin',
			styleId: 'origin',
			position: new tmapApi.LatLng(origin.value.latitude, origin.value.longitude),
			properties: { title: originLabel.value },
		});
	}

	for (let idx = 0; idx < located.value.length; idx++) {
		const village = located.value[idx]!;
		const feedback = villageMapFeedback(village);
		const isSelected = selected.value === village.id;
		const ordinal = formatOrdinal(sequence.value.get(village.id) ?? idx + 1);
		const styleId = `pin-${village.id}-${isSelected ? 'on' : 'off'}`;
		styles[styleId] = new tmapApi.MarkerStyle({
			width: isSelected ? 26 : 18,
			height: isSelected ? 32 : 18,
			src: buildTMapPinSvg(ordinal, feedback.color, isSelected),
			anchor: isSelected ? { x: 13, y: 30 } : { x: 9, y: 9 },
		});
		const position = new tmapApi.LatLng(
			village.coordinates.latitude,
			village.coordinates.longitude,
		);
		geometries.push({
			id: `village-${village.id}`,
			styleId,
			position,
			properties: { villageId: village.id, title: village.name },
		});
		if (isSelected) {
			labelGeometries.push({
				id: `label-${village.id}`,
				styleId: 'selected-label',
				position,
				content: village.name,
			});
		}
	}

	if (geometries.length) {
		tmapMarkerLayer = new tmapApi.MultiMarker({
			map: tmapInstance,
			styles,
			geometries,
		});
		tmapMarkerLayer.on('click', (evt) => {
			const villageId = evt.geometry?.properties?.villageId;
			if (typeof villageId === 'number') {
				selectVillage(villageId);
			}
		});
	}

	if (labelGeometries.length) {
		tmapLabelLayer = new tmapApi.MultiLabel({
			map: tmapInstance,
			styles: {
				'selected-label': new tmapApi.LabelStyle({
					color: '#FFFFFF',
					size: 11,
					offset: { x: 0, y: -36 },
					backgroundColor: '#1E4D36',
					borderRadius: 10,
					padding: '3px 9px',
					alignment: 'center',
					verticalAlignment: 'middle',
				}),
			},
			geometries: labelGeometries,
		});
	}

	if (fitIfInitial && !tmapAutoFitted && located.value.length && selected.value === null && !origin.value) {
		tmapAutoFitted = true;
		if (located.value.length === 1) {
			const only = located.value[0]!;
			tmapInstance.easeTo(
				{
					center: new tmapApi.LatLng(only.coordinates.latitude, only.coordinates.longitude),
					zoom: 12,
				},
				{ duration: 340 },
			);
		} else {
			const lats = located.value.map((v) => v.coordinates.latitude);
			const lngs = located.value.map((v) => v.coordinates.longitude);
			const sw = new tmapApi.LatLng(Math.min(...lats), Math.min(...lngs));
			const ne = new tmapApi.LatLng(Math.max(...lats), Math.max(...lngs));
			tmapInstance.fitBounds(new tmapApi.LatLngBounds(sw, ne), {
				padding: { top: 48, right: 76, bottom: 72, left: 44 },
				maxZoom: 13,
				ease: { duration: 420 },
			});
		}
	}
}

function panH5TMapTo(coordinates: Coordinates, minZoom?: number) {
	if (!tmapInstance || !tmapApi) return;
	const target = new tmapApi.LatLng(coordinates.latitude, coordinates.longitude);
	const currentZoom = tmapInstance.getZoom();
	tmapInstance.easeTo(
		{
			center: target,
			zoom: typeof minZoom === 'number' ? Math.max(currentZoom, minZoom) : currentZoom,
		},
		{ duration: 340 },
	);
}

async function initH5TMap() {
	// #ifdef H5
	if (!h5TMapEnabled.value || tmapInstance || tmapInitPromise) return;
	tmapInitPromise = (async () => {
		try {
			await nextTick();
			const el = resolveH5MapElement();
			if (!el) return;
			const TMap = await loadTencentMapSdk(tencentMapKey);
			if (!active) return;
			const targetEl = resolveH5MapElement();
			if (!targetEl) return;
			const initLat = center.value ? center.value.latitude : DEFAULT_H5_LAT;
			const initLng = center.value ? center.value.longitude : DEFAULT_H5_LNG;
			tmapApi = TMap;
			tmapInstance = new TMap.Map(targetEl, {
				center: new TMap.LatLng(initLat, initLng),
				zoom: hasLocatedPins.value ? 10 : 9,
				viewMode: '2D',
				showControl: false,
			});
			tmapReady.value = true;
			syncTMapOverlays(true);
		} catch {
			tmapLoadFailed.value = true;
			tmapReady.value = false;
		} finally {
			tmapInitPromise = null;
		}
	})();
	await tmapInitPromise;
	// #endif
}

function destroyH5TMap() {
	clearTMapOverlays();
	if (tmapInstance) {
		try {
			tmapInstance.destroy();
		} catch {
			/* ignore */
		}
		tmapInstance = null;
	}
	tmapReady.value = false;
	tmapAutoFitted = false;
}

onMounted(() => {
	// #ifdef H5
	if (h5TMapEnabled.value) void initH5TMap();
	// #endif
});

watch(
	[located, selected],
	() => {
		if (tmapReady.value) syncTMapOverlays(true);
	},
	{ deep: false },
);

watch(origin, (nextOrigin) => {
	if (!tmapReady.value) return;
	syncTMapOverlays(false);
	if (nextOrigin) panH5TMapTo(nextOrigin, 11);
});
function beginMapCheck() {
	if (
		!nativeMap ||
		!active ||
		showOptions.value ||
		!center.value ||
		mapReady.value ||
		mapFailure.value ||
		mapTimer ||
		typeof uni === 'undefined' ||
		typeof uni.createMapContext !== 'function'
	)
		return;
	mapTimer = setTimeout(() => {
		mapTimer = undefined;
		if (active && !showOptions.value && !mapReady.value) {
			mapRun++;
			checkingMap = false;
			mapFailure.value = '地图加载超时，请检查网络后重试。';
		}
	}, 12000);
}
function mapUpdated() {
	if (!active || showOptions.value || mapReady.value || checkingMap || mapFailure.value) return;
	const run = mapRun;
	checkingMap = true;
	const current = () => active && !showOptions.value && run === mapRun;
	try {
		uni.createMapContext('village-map').getRegion({
			success: () => {
				if (current()) {
					mapReady.value = true;
					stopMapCheck();
				}
			},
			fail: () => {
				if (current()) {
					stopMapCheck();
					mapFailure.value = '地图暂不可用，仍可浏览下方乡村。';
				}
			},
		});
	} catch {
		if (current()) {
			stopMapCheck();
			mapFailure.value = '地图暂不可用，仍可浏览下方乡村。';
		}
	}
}
function retryMap() {
	stopMapCheck();
	mapReady.value = false;
	mapFailure.value = '';
	mapKey.value++;
	beginMapCheck();
	// #ifdef H5
	if (isH5 && tencentMapKey) {
		destroyH5TMap();
		tmapLoadFailed.value = false;
		void initH5TMap();
	}
	// #endif
}
function regionChanged(event: {
	type?: string;
	detail?: { type?: string; causedBy?: string; scale?: number; centerLocation?: Coordinates };
}) {
	if (
		!active ||
		isFocusing ||
		(event.detail?.type ?? event.type) !== 'end' ||
		event.detail?.causedBy === 'update'
	)
		return;
	// 严禁在 regionchange 中回写 <map> 绑定的 latitude / longitude / scale，
	// 避免原生地图动画与响应式 setData 互相触发导致真机反复放大缩小与重定位。
}
watch(center, (value, previous) => {
	if (!value) {
		stopMapCheck();
		mapReady.value = false;
		mapFailure.value = '';
	} else {
		if (!nativeInitialCenter.value) {
			nativeInitialCenter.value = { ...value };
		}
		if (!previous) beginMapCheck();
	}
});
watch(showOptions, (value) => {
	if (value) stopMapCheck();
	else beginMapCheck();
});
function clearOrigin() {
	originManuallyCleared = true;
	origin.value = null;
	originLabel.value = '未选出发地';
	locationNote.value = '已清除本页出发地，仍可浏览全部乡村。';
	sortMode.value = 'default';
}
function handleSortChange(mode: 'default' | 'distance') {
	sortMode.value = mode;
	if (mode === 'distance' && !origin.value && typeof uni !== 'undefined') {
		uni.showToast?.({ title: '已切换距离排序，设置出发地后按距离排列', icon: 'none' });
	}
}
const ordered = computed(() => {
	const entries = villages.value.map((v) => {
		const coordinates = coordinatesFor(v.id);
		return {
			v,
			distance:
				origin.value && coordinates
					? straightLineDistanceKm(origin.value, coordinates)
					: null,
		};
	});
	if (sortMode.value !== 'distance' || !origin.value) return entries;
	return entries.sort((a, b) => {
		if (a.distance === null && b.distance !== null) return 1;
		if (a.distance !== null && b.distance === null) return -1;
		return (a.distance ?? 0) - (b.distance ?? 0) || a.v.id - b.v.id;
	});
});
const selectedDistance = computed(
	() => ordered.value.find((entry) => entry.v.id === selected.value)?.distance ?? null,
);
function coordinatesFor(id: number) {
	return located.value.find((village) => village.id === id)?.coordinates ?? null;
}
function selectVillage(id: number) {
	if (!villages.value.some((village) => village.id === id)) return;
	// 已选中同一乡村时跳过重复定位与缩放，仅按需收起抽屉
	if (selected.value === id) {
		if (listExpanded.value) {
			listExpanded.value = false;
		}
		return;
	}
	selected.value = id;
	const coordinates = coordinatesFor(id);
	// 无坐标乡村只选中列表项，不改变地图视野或借用其他乡村的位置。
	if (coordinates) {
		const wasExpanded = listExpanded.value;
		if (wasExpanded) {
			listExpanded.value = false;
		}
		if (tmapReady.value) {
			panH5TMapTo(coordinates, 12);
			if (wasExpanded) {
				setTimeout(() => {
					if (active && selected.value === id && tmapReady.value) {
						panH5TMapTo(coordinates, 12);
					}
				}, 240);
			}
		}
		// 微信小程序原生地图仅通过 mapContext 单一路线聚焦，不同时修改绑定 prop
		panNativeMapTo(coordinates);
	}
}
async function load() {
	if (pageState.loading) return;
	selected.value = null;
	mapFocus.value = null;
	await pager.reset();
	while (active && pageState.hasMore && !pageState.error) {
		await pager.next();
	}
}
async function loadRecommendations() {
	if (recommending.value) return;
	recommending.value = true;
	recommendations.value = [];
	recommendationNote.value = '';
	const run = ++recommendationRun;
	const revision = session.authRevision;
	try {
		await session.ensureReady();
		if (!active || run !== recommendationRun || revision !== session.authRevision) return;
		const r = await tourismApi.recommend(session.preferences, 'recommended');
		if (active && run === recommendationRun && revision === session.authRevision) {
			recommendations.value = r.items;
			recommendationNote.value = '已生成当前偏好的推荐参考；未入选不代表生态评价为零。';
		}
	} catch (e) {
		if (active && run === recommendationRun && revision === session.authRevision)
			session.handleRemoteError?.(e);
		if (
			active &&
			run === recommendationRun &&
			revision === session.authRevision &&
			!isRequestCancelled(e)
		)
			recommendationNote.value = '推荐暂时无法生成，请稍后重试。';
	} finally {
		if (active && run === recommendationRun && revision === session.authRevision)
			recommending.value = false;
	}
}
function panNativeMapTo(coordinates: Coordinates) {
	if (
		!nativeMap ||
		mapFailure.value ||
		showOptions.value ||
		typeof uni === 'undefined' ||
		typeof uni.createMapContext !== 'function'
	)
		return;
	lockFocus(600);
	void nextTick(() => {
		if (!active || showOptions.value) return;
		try {
			uni.createMapContext('village-map').moveToLocation({
				latitude: coordinates.latitude,
				longitude: coordinates.longitude,
			});
		} catch {
			/* 绑定坐标仍可聚焦；不修改定位坐标。 */
		}
	});
}
function sample(event: { detail: { value: string | number } }) {
	const item = DEMO_ORIGINS[Number(event.detail.value)];
	if (item) {
		originManuallyCleared = false;
		origin.value = { longitude: item.longitude, latitude: item.latitude };
		mapFocus.value = origin.value;
		originLabel.value = item.label;
		sortMode.value = 'distance';
		locationNote.value = '距离为直线估算，不代表道路里程或导航。';
		panNativeMapTo(origin.value);
	}
}
function selectOriginCity(item: CityOrigin) {
	originManuallyCleared = false;
	origin.value = { longitude: item.longitude, latitude: item.latitude };
	mapFocus.value = origin.value;
	mapScale.value = Math.max(mapScale.value, 10);
	originLabel.value = item.label;
	sortMode.value = 'distance';
	locationNote.value = '距离为直线估算，不代表道路里程或导航。';
	if (tmapReady.value) panH5TMapTo(origin.value, 11);
	panNativeMapTo(origin.value);
}
function isLocationPermissionDenied(error: unknown): boolean {
	const message =
		typeof error === 'object' && error !== null && 'errMsg' in error
			? String((error as { errMsg?: unknown }).errMsg ?? '')
			: error instanceof Error
				? error.message
				: String(error ?? '');
	return /auth deny|authorize no response|permission denied|deny/i.test(message);
}
function checkMiniProgramLocationDenied(): Promise<boolean> {
	return new Promise((resolve) => {
		if (typeof uni === 'undefined' || typeof uni.getSetting !== 'function') {
			resolve(false);
			return;
		}
		try {
			uni.getSetting({
				success: (res) => {
					resolve(res.authSetting?.['scope.userLocation'] === false);
				},
				fail: () => resolve(false),
			});
		} catch {
			resolve(false);
		}
	});
}
async function locateNow(options: { silent?: boolean } = {}) {
	const silent = Boolean(options?.silent);
	if (locating.value) return;
	if (silent && nativeMap && (await checkMiniProgramLocationDenied())) {
		return;
	}
	locating.value = true;
	const run = ++locationRun;
	let rawProvince = '';
	let permissionDenied = false;
	const result = await locate(
		() =>
			new Promise((resolve, reject) => {
				const fallbackBrowserGeo = (reason: unknown) => {
					if (isLocationPermissionDenied(reason)) permissionDenied = true;
					// #ifdef H5
					const geo = browserHost.navigator?.geolocation;
					if (geo && typeof geo.getCurrentPosition === 'function') {
						geo.getCurrentPosition(
							(pos) =>
								resolve({
									longitude: pos.coords.longitude,
									latitude: pos.coords.latitude,
								}),
							(err) => {
								if (isLocationPermissionDenied(err)) permissionDenied = true;
								reject(err);
							},
							{ enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
						);
						return;
					}
					// #endif
					reject(reason);
				};
				if (typeof uni !== 'undefined' && typeof uni.getLocation === 'function') {
					uni.getLocation({
						type: 'gcj02',
						success: (r) => {
							const addr = (r as { address?: { province?: string } }).address;
							if (typeof addr?.province === 'string') rawProvince = addr.province;
							resolve({ longitude: r.longitude, latitude: r.latitude });
						},
						fail: fallbackBrowserGeo,
					});
					return;
				}
				fallbackBrowserGeo(new Error('location unavailable'));
			}),
	);
	if (active && run === locationRun) {
		if (result.coordinates) {
			originManuallyCleared = false;
			origin.value = result.coordinates;
			mapFocus.value = result.coordinates;
			mapScale.value = Math.max(mapScale.value, 11);
			sortMode.value = 'distance';
			const region = resolveRegionFromCoordinates(result.coordinates, rawProvince);
			detectedProvince.value = region.province;
			originLabel.value = '当前位置（仅本页）';
			if (tmapReady.value) panH5TMapTo(result.coordinates, 12);
			panNativeMapTo(result.coordinates);
		} else if (!silent) {
			origin.value = null;
			originLabel.value = '未选出发地';
		}
		locationNote.value = result.message;
		locating.value = false;
		if (!silent && typeof uni !== 'undefined') {
			if (
				!result.coordinates &&
				permissionDenied &&
				nativeMap &&
				typeof uni.showModal === 'function' &&
				typeof uni.openSetting === 'function'
			) {
				uni.showModal({
					title: '需要位置权限',
					content: '开启定位权限后可自动居中“我的位置”并按所在省份筛选城市。',
					confirmText: '去设置',
					success: (res) => {
						if (res.confirm) {
							uni.openSetting({
								success: (settingRes) => {
									if (settingRes.authSetting?.['scope.userLocation']) {
										void locateNow({ silent: false });
									}
								},
							});
						}
					},
				});
			} else {
				uni.showToast?.({
					title: result.coordinates
						? detectedProvince.value
							? `已定位到${detectedProvince.value}`
							: '当前位置已更新'
						: '定位暂不可用，可选择出发地或浏览下方列表',
					icon: 'none',
				});
			}
		}
	}
}
function handleLocateTap() {
	void locateNow({ silent: false });
}
function markerTap(event: { detail: { markerId: number } }) {
	selectVillage(Number(event.detail.markerId));
}
function retryLoad() {
	if (!pageState.loading) return pageState.error ? pager.retry() : load();
}
onShow(() => {
	active = true;
	pager.resume();
	beginMapCheck();
	// #ifdef H5
	if (h5TMapEnabled.value && !tmapInstance) {
		void initH5TMap();
	}
	// #endif
	if (
		!pageState.loading &&
		(!pageState.initialized || Date.now() - pageState.receivedAt >= PAGE_SNAPSHOT_TTL_MS)
	)
		void load();
	// 进入地图页时自动静默获取一次当前位置并居中，避免真机默认未挂载/未定位；权限被拒或无定位接口时静默降级。
	if (
		!origin.value &&
		!originManuallyCleared &&
		!autoLocateAttempted &&
		typeof uni !== 'undefined' &&
		typeof uni.getLocation === 'function'
	) {
		autoLocateAttempted = true;
		void locateNow({ silent: true });
	}
});
onHide(() => {
	active = false;
	stopMapCheck();
	showOptions.value = false;
	pager.pause();
	recommendationRun++;
	locationRun++;
	recommending.value = false;
	locating.value = false;
	recommendations.value = [];
	recommendationNote.value = '';
});
lifecycle.onUnload?.(() => {
	active = false;
	stopMapCheck();
	pager.pause();
	recommendationRun++;
	locationRun++;
});
</script>

<template>
	<view
		class="map-page"
		:class="{ 'list-expanded': listExpanded }"
		:style="{
			'--map-status': `${statusInset}px`,
			'--map-expanded-top': `${expandedSafeTop}px`,
		}"
	>
		<!-- 地图主画布：跨端真实腾讯地图（H5 腾讯地图 GLJS / 微信小程序原生 <map>）+ 纯净中性灰加载底 -->
		<view class="map-region">
			<!-- #ifdef H5 -->
			<div
				v-if="h5TMapEnabled"
				id="tmap-village-container"
				ref="tmapContainer"
				class="tmap-canvas"
				aria-label="乡野交互地图"
			/>
			<!-- #endif -->

			<!-- #ifdef MP-WEIXIN -->
			<map
				v-if="nativeInitialCenter && !mapFailure"
				v-show="!showOptions"
				id="village-map"
				:key="mapKey"
				class="map-board"
				:longitude="nativeInitialCenter.longitude"
				:latitude="nativeInitialCenter.latitude"
				:scale="nativeInitialScale"
				:markers="markers"
				:enable-zoom="true"
				:enable-scroll="true"
				:show-location="!!origin && originLabel === '当前位置（仅本页）'"
				@markertap="markerTap"
				@callouttap="markerTap"
				@updated="mapUpdated"
				@regionchange="regionChanged"
			>
				<cover-view class="map-tools-stack">
					<cover-view
						class="map-tool-circle"
						:class="{ busy: locating }"
						aria-label="地图定位"
						@click="handleLocateTap"
					>
						<cover-image class="map-tool-image" src="/static/map/locate.png" />
					</cover-view>
					<cover-view
						class="map-tool-circle"
						:aria-label="listExpanded ? '收起乡村列表' : '展开乡村列表'"
						@click="listExpanded = !listExpanded"
					>
						<cover-image class="map-tool-image" src="/static/map/list.png" />
					</cover-view>
				</cover-view>

				<cover-view v-if="!mapReady" class="map-loading-pill">地图加载中...</cover-view>
			</map>
			<!-- #endif -->

			<!-- 悬浮交互与状态层（H5 端、无坐标点位或原生底图异常时展示） -->
			<view
				v-if="!nativeMap || !center || mapFailure"
				class="map-canvas-overlay"
				:class="{ 'is-passthrough': h5TMapReady }"
				role="status"
			>
				<!-- 有坐标点位态（未启用真实腾讯地图底图时展示自定义定位 Pin） -->
				<view v-if="hasLocatedPins && !mapFailure && !h5TMapReady" class="map-pin-layer">
					<button
						v-for="pin in projectedPins"
						:key="pin.id"
						class="map-vector-pin"
						:class="{ 'is-selected': selected === pin.id }"
						:style="{ left: `${pin.xPercent}%`, top: `${pin.yPercent}%` }"
						:aria-label="`定位${pin.name}`"
						@click="selectVillage(pin.id)"
					>
						<view v-if="selected === pin.id" class="map-pin-bubble">
							<text class="map-pin-name">{{ pin.name }}</text>
						</view>
						<image
							class="map-pin-img"
							:src="MAP_PIN_ICON_PATH"
							mode="aspectFit"
							aria-hidden="true"
						/>
					</button>
				</view>

				<!-- 地图加载中轻量居中提示 -->
				<view
					v-if="
						!mapFailure &&
						!(isH5 && tencentMapKey && tmapLoadFailed) &&
						(loading || (isH5 && h5TMapEnabled && !h5TMapReady))
					"
					class="map-loading-center"
				>
					<view class="map-loading-spinner" aria-hidden="true" />
					<text class="map-loading-text">地图加载中...</text>
				</view>

				<!-- 仅在底图加载失败时展示重试按钮 -->
				<view
					v-if="(nativeMap && mapFailure) || (isH5 && tencentMapKey && tmapLoadFailed)"
					class="map-empty-center"
				>
					<button class="map-retry" @click="retryMap">
						<DetailLineIcon name="refresh-cw" :size="24" color="#1E4D36" />
						<text>重新加载地图</text>
					</button>
				</view>

				<!-- 右下角悬浮工具栏：两个独立圆形白底微阴影按钮 -->
				<view class="map-tools-stack">
					<button
						class="map-tool-circle"
						:class="{ busy: locating }"
						:disabled="locating"
						aria-label="地图定位"
						@click="handleLocateTap"
					>
						<image
							class="map-tool-image"
							src="/static/map/locate.png"
							mode="aspectFit"
							aria-hidden="true"
						/>
					</button>
					<button
						class="map-tool-circle"
						:aria-label="listExpanded ? '收起乡村列表' : '展开乡村列表'"
						@click="listExpanded = !listExpanded"
					>
						<image
							class="map-tool-image"
							src="/static/map/list.png"
							mode="aspectFit"
							aria-hidden="true"
						/>
					</button>
				</view>
			</view>
		</view>

		<!-- 底部抽屉（Bottom Sheet：支持手势上拉展开 / 下滑收起） -->
		<view
			class="map-list-panel"
			:class="{ 'is-dragging': sheetDragging }"
			:style="
				sheetDragOffset !== 0
					? { transform: `translateY(${sheetDragOffset}px)` }
					: undefined
			"
		>
			<view
				class="map-sheet-handle-area"
				aria-label="上下拖动展开或收起乡村列表"
				@click="listExpanded = !listExpanded"
				@touchstart.stop="onSheetTouchStart"
				@touchmove.stop.prevent="onSheetTouchMove"
				@touchend.stop="onSheetTouchEnd"
				@touchcancel.stop="onSheetTouchEnd"
				@mousedown.stop="onSheetMouseDown"
			>
				<view class="map-sheet-handle" />
			</view>

			<view
				class="map-list-heading"
				@touchstart.stop="onSheetTouchStart"
				@touchmove.stop.prevent="onSheetTouchMove"
				@touchend.stop="onSheetTouchEnd"
				@touchcancel.stop="onSheetTouchEnd"
				@mousedown.stop="onSheetMouseDown"
			>
				<text class="map-list-count">{{
					loading ? '正在加载...' : `共 ${totalCount} 个乡村`
				}}</text>
				<view class="map-heading-actions">
					<button
						v-if="listExpanded"
						class="map-view-toggle"
						aria-label="收起乡村列表"
						@click="listExpanded = false"
					>
						<DetailLineIcon name="map" :size="26" color="#1E4D36" />
						<text>地图</text>
					</button>
					<button
						class="map-sort"
						:disabled="loading"
						aria-label="地图筛选与排序设置"
						@click="showOptions = true"
					>
						<text>{{ sortMode === 'distance' ? '距离最近' : '综合排序' }}</text>
						<DetailLineIcon name="chevron-down" :size="24" color="#1E4D36" />
					</button>
				</view>
			</view>

			<view class="map-list-body">
				<scroll-view
					scroll-y
					class="map-list-scroll"
					:scroll-into-view="selected ? `map-village-${selected}` : ''"
					:scroll-with-animation="true"
				>
					<!-- 1:1 横向列表骨架屏（3 张白卡） -->
					<view
						v-if="loading"
						class="map-skeleton-list"
						role="status"
						aria-label="正在加载乡村列表"
					>
						<view
							v-for="n in 3"
							:key="n"
							class="map-skeleton-card"
							aria-hidden="true"
						>
							<view class="map-skeleton-thumb map-shimmer" />
							<view class="map-skeleton-content">
								<view class="map-skeleton-title map-shimmer" />
								<view class="map-skeleton-tags">
									<view class="map-skeleton-tag map-skeleton-tag--lg map-shimmer" />
									<view class="map-skeleton-tag map-skeleton-tag--md map-shimmer" />
									<view class="map-skeleton-tag map-skeleton-tag--sm map-shimmer" />
								</view>
								<view class="map-skeleton-meta map-shimmer" />
							</view>
						</view>
					</view>

					<FeedbackState
						v-else
						skeleton="map"
						error-title="加载失败"
						error-text="请检查网络后重试"
						:loading="false"
						:error="error"
						:empty="!loading && !error && !villages.length"
						empty-title="暂无收录乡村"
						@action="retryLoad"
					/>

					<MapVillageRow
						v-for="entry in ordered"
						:key="entry.v.id"
						:village="entry.v"
						:ordinal="sequence.get(entry.v.id)!"
						:selected="selected === entry.v.id"
						:located="!!coordinatesFor(entry.v.id)"
						:distance="entry.distance"
						@select="selectVillage(entry.v.id)"
						@open="openVillage(entry.v.id)"
					/>

					<!-- 抽屉底部收尾 -->
					<view v-if="villages.length" class="map-sheet-footer">
						<view v-if="pageState.error" class="map-footer-error">
							<text class="map-footer-error-text">更多乡村加载失败</text>
							<button
								class="map-footer-link"
								:disabled="pageState.loading"
								@click="pager.retry"
							>
								重试加载
							</button>
						</view>

						<view
							v-if="!pageState.hasMore && !pageState.error"
							class="map-end-divider"
						>
							<view class="map-end-line" />
							<text class="map-end-text">已展示全部收录乡村</text>
							<view class="map-end-line" />
						</view>
					</view>
				</scroll-view>
			</view>
		</view>

		<MapOptions
			:visible="showOptions"
			:batch="pageState"
			:count="villages.length"
			:pin-count="markers.length"
			:origin-label="originLabel"
			:location-note="locationNote"
			:has-origin="!!origin"
			:locating="locating"
			:recommending="recommending"
			:recommendation-note="recommendationNote"
			:selected-village="selectedVillage"
			:selected-score="selectedScore"
			:selected-distance="selectedDistance"
			:selected-located="selected !== null && !!coordinatesFor(selected)"
			:sort-mode="sortMode"
			:detected-province="detectedProvince"
			:origin-coordinates="origin"
			@close="showOptions = false"
			@refresh="load"
			@locate="handleLocateTap"
			@clear="clearOrigin"
			@generate="loadRecommendations"
			@sort="handleSortChange"
			@sample="sample"
			@select-origin="selectOriginCity"
			@open="openVillage"
			@retry="pager.retry"
		/>
	</view>
</template>

<style scoped lang="scss">
.map-page {
	height: calc(100vh - var(--window-bottom, 0px));
	max-width: 750rpx;
	margin: 0 auto;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	background: #f6f7f9;
	color: #1d2129;
}

.map-header {
	position: relative;
	flex-shrink: 0;
	padding: calc(var(--map-status) + 18rpx) 32rpx 16rpx;
	background: #f6f7f9;
}

.map-title,
.map-caption {
	display: block;
}

.map-title {
	font-size: 44rpx;
	font-weight: 700;
	line-height: 1.25;
	color: #1a241e;
}

.map-caption {
	margin-top: 6rpx;
	font-size: 24rpx;
	line-height: 1.45;
	color: #5c6b62;
}

.map-region {
	flex: 1.15;
	min-height: 440rpx;
	position: relative;
	z-index: 1;
	isolation: isolate;
	background-color: #f2f4f5;
	transition: flex 220ms ease, min-height 220ms ease, opacity 180ms ease;
	overflow: hidden;
}

.list-expanded .map-region {
	flex: 0;
	min-height: 0;
	height: 0;
	opacity: 0;
}

.tmap-canvas {
	position: absolute;
	inset: 0;
	z-index: 1;
	width: 100%;
	height: 100%;
}

.map-board {
	width: 100%;
	height: 100%;
}

.map-canvas-overlay {
	position: relative;
	z-index: 4;
	width: 100%;
	height: 100%;
}

.map-canvas-overlay.is-passthrough {
	pointer-events: none;
}

.map-canvas-overlay.is-passthrough .map-tools-stack,
.map-canvas-overlay.is-passthrough .map-retry {
	pointer-events: auto;
}

/* 有坐标点位：可点击矢量定位 Pin */
.map-pin-layer {
	position: absolute;
	inset: 0;
}

.map-vector-pin {
	position: absolute;
	transform: translate(-50%, -100%);
	margin: 0;
	padding: 0;
	border: 0;
	background: transparent;
	display: flex;
	flex-direction: column;
	align-items: center;
	z-index: 2;
	overflow: visible;
}

.map-vector-pin::after {
	border: 0;
}

.map-vector-pin.is-selected {
	z-index: 6;
}

.map-pin-img {
	width: 32px;
	height: 32px;
	display: block;
	transition: transform 150ms ease;
}

.map-vector-pin.is-selected .map-pin-img {
	width: 36px;
	height: 36px;
}

.map-pin-bubble {
	margin-bottom: 4px;
	padding: 4px 10px;
	border-radius: 12px;
	background: #1e4d3b;
	box-shadow: 0 4px 12px rgba(26, 36, 30, 0.16);
}

.map-pin-name {
	color: #ffffff;
	font-size: 12px;
	font-weight: 500;
	line-height: 1.3;
	white-space: nowrap;
}

/* 底图加载异常重试容器 */
.map-empty-center {
	position: absolute;
	inset: 0;
	padding: 0 112rpx 40rpx 36rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 20rpx;
}

.map-retry {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 10rpx;
	margin: 0;
	padding: 12rpx 28rpx;
	border: 2rpx solid #1e4d36;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.92);
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 1.4;
}

/* 右下角悬浮工具栏（底部抽屉正上方 16px，右侧 16px，避开微信右上角胶囊） */
.map-tools-stack {
	position: absolute;
	bottom: 28px;
	right: 16px;
	z-index: 8;
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.map-tool-circle {
	width: 40px;
	height: 40px;
	margin: 0;
	padding: 0;
	border-radius: 50%;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	box-shadow: 0 4px 12px rgba(26, 36, 30, 0.12);
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 140ms ease, background-color 140ms ease;
}

.map-tool-circle:active {
	transform: scale(0.95);
	background: #f2f3f5;
}

.map-tool-circle.busy {
	opacity: 0.6;
}

.map-tool-image {
	width: 20px;
	height: 20px;
}

.map-loading-center {
	position: absolute;
	inset: 0;
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: center;
	gap: 8px;
	pointer-events: none;
}

.map-loading-spinner {
	width: 16px;
	height: 16px;
	border-radius: 50%;
	border: 2px solid rgba(30, 77, 59, 0.16);
	border-top-color: #1e4d3b;
	box-sizing: border-box;
	animation: map-spin 0.8s linear infinite;
}

.map-loading-text {
	font-size: 12.5px;
	color: #86909c;
	line-height: 1.4;
}

@keyframes map-spin {
	to {
		transform: rotate(360deg);
	}
}

.map-loading-pill {
	position: absolute;
	top: 50%;
	left: 50%;
	transform: translate(-50%, -50%);
	background: rgba(255, 255, 255, 0.92);
	border-radius: 999rpx;
	padding: 8px 16px;
	color: #86909c;
	font-size: 12.5px;
	box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
}

/* 1:1 横向乡村列表骨架屏 */
.map-skeleton-list {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 4px 0 16px;
}

.map-skeleton-card {
	display: flex;
	flex-direction: row;
	align-items: center;
	gap: 12px;
	padding: 12px;
	border-radius: 16px;
	border: 1rpx solid #f0f1f3;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.map-skeleton-thumb {
	width: 68px;
	height: 68px;
	border-radius: 12px;
	flex-shrink: 0;
}

.map-skeleton-content {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 8px;
}

.map-skeleton-title {
	width: 38%;
	height: 14px;
	border-radius: 6px;
}

.map-skeleton-tags {
	display: flex;
	flex-direction: row;
	align-items: center;
	gap: 6px;
}

.map-skeleton-tag {
	height: 18px;
	border-radius: 6px;
}

.map-skeleton-tag--lg {
	width: 56px;
}

.map-skeleton-tag--md {
	width: 44px;
}

.map-skeleton-tag--sm {
	width: 36px;
}

.map-skeleton-meta {
	width: 55%;
	height: 11px;
	border-radius: 5px;
}

.map-shimmer {
	background-color: #f0f2f5;
	background-image: linear-gradient(90deg, #f0f2f5 25%, #f7f8fa 50%, #f0f2f5 75%);
	background-size: 200% 100%;
	animation: map-shimmer-wave 1.4s ease-in-out infinite;
}

@keyframes map-shimmer-wave {
	0% {
		background-position: 200% 0;
	}
	100% {
		background-position: -200% 0;
	}
}

/* 底部抽屉（Bottom Sheet） */
.map-list-panel {
	position: relative;
	z-index: 10;
	flex: 1;
	min-height: 380rpx;
	margin-top: -24rpx;
	border-radius: 32rpx 32rpx 0 0;
	border-top: 1rpx solid #f0f1f3;
	background: #f6f7f9;
	box-shadow: 0 -2px 16px rgba(0, 0, 0, 0.05);
	overflow: hidden;
	display: flex;
	flex-direction: column;
	transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.map-list-panel.is-dragging {
	transition: none;
}

.list-expanded .map-list-panel {
	margin-top: var(--map-expanded-top, 76px);
	max-height: calc(100vh - var(--window-bottom, 0px) - var(--map-expanded-top, 76px));
	border-radius: 32rpx 32rpx 0 0;
	border-top: 1rpx solid #eceef2;
	box-shadow: 0 -2px 16px rgba(0, 0, 0, 0.05);
}

.map-sheet-handle-area {
	padding: 18rpx 0 8rpx;
	display: flex;
	justify-content: center;
	flex-shrink: 0;
	cursor: ns-resize;
	touch-action: none;
}

.map-sheet-handle {
	width: 68rpx;
	height: 8rpx;
	border-radius: 999rpx;
	background: #dcdfe6;
}

.map-list-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 12rpx 32rpx 20rpx;
	flex-shrink: 0;
}

.map-list-count {
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
	line-height: 1.35;
}

.map-heading-actions {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.map-view-toggle,
.map-sort {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	margin: 0;
	padding: 10rpx 22rpx;
	border-radius: 999rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	color: #1d2129;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.35;
	box-shadow: 0 2rpx 10rpx rgba(0, 0, 0, 0.04);
}

.map-view-toggle {
	color: #1d2129;
	background: #f2f3f5;
	border-color: transparent;
}

.map-list-body {
	flex: 1;
	min-height: 0;
	height: 0;
}

.map-list-scroll {
	height: 100%;
}

/* 抽屉底部收尾 */
.map-sheet-footer {
	padding: 12rpx 32rpx calc(36rpx + env(safe-area-inset-bottom));
}

.map-footer-error {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 16rpx;
	margin-bottom: 16rpx;
}

.map-footer-error-text {
	font-size: 24rpx;
	color: #5c6b62;
}

.map-footer-link {
	margin: 0;
	padding: 6rpx 18rpx;
	border-radius: 999rpx;
	border: 1rpx solid #1e4d36;
	background: transparent;
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.4;
}

.map-end-divider {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 20rpx;
	padding: 16rpx 12rpx 8rpx;
}

.map-end-line {
	flex: 1;
	max-width: 96rpx;
	height: 1rpx;
	background: #e5e6eb;
}

.map-end-text {
	font-size: 24rpx;
	color: #5c6b62;
	line-height: 1.4;
	white-space: nowrap;
}

.map-tool-circle::after,
.map-retry::after,
.map-sort::after,
.map-view-toggle::after,
.map-footer-link::after {
	border: 0;
}
</style>
