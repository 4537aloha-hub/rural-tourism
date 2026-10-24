export const DATA_SOURCE = import.meta.env?.VITE_DATA_SOURCE === 'api' ? 'api' : 'mock';
export const AUTH_MODE = import.meta.env?.VITE_AUTH_MODE === 'wechat' ? 'wechat' : 'demo';
