/// <reference types="vite/client" />

interface ImportMetaEnv {
	readonly VITE_API_BASE_URL?: string;
	readonly VITE_NETWORK_DEBUG?: 'true' | 'false';
	readonly VITE_DATA_SOURCE?: 'mock' | 'api';
	readonly VITE_AUTH_MODE?: 'demo' | 'wechat';
	readonly VITE_APP_ENV?: 'development' | 'production';
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
