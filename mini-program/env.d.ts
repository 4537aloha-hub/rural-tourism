/// <reference types="vite/client" />

interface ImportMetaEnv {
	readonly VITE_API_BASE_URL?: string;
	readonly VITE_H5_API_BASE_URL?: string;
	readonly VITE_API_PROXY_TARGET?: string;
	readonly VITE_UNI_PLATFORM?: 'h5' | 'mp-weixin' | string;
	readonly VITE_NETWORK_DEBUG?: 'true' | 'false';
	readonly VITE_DATA_SOURCE?: 'mock' | 'api';
	readonly VITE_AUTH_MODE?: 'demo' | 'wechat';
	readonly VITE_RUI06_PREVIEW_FIXTURE?: 'partial';
	readonly VITE_APP_ENV?: 'development' | 'production';
	readonly VITE_TENCENT_MAP_KEY?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
