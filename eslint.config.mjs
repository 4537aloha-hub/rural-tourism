import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import vueParser from 'vue-eslint-parser';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/unpackage/**',
      '**/coverage/**',
      // 备份含历史源码及恢复脚本，不参与当前工作区检查。
      'backups/**',
      // 保留 HBuilderX 的 Vue 2 兼容模板文件，Vue 3 入口不引用它。
      'mini-program/uni.promisify.adaptor.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['**/*.{js,mjs,ts,vue}'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] },
    },
  },
  {
    files: ['mini-program/**/*.{ts,vue}'],
    languageOptions: { globals: { uni: 'readonly', wx: 'readonly' } },
  },
  {
    // uni-app 路由页面沿用 index 等文件名，不为 Lint 规则改动原路由。
    files: ['mini-program/pages/**/*.vue', 'mini-program/pages-sub/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  {
    files: ['admin-web/src/**/*.{ts,vue}'],
    languageOptions: { globals: { ...globals.browser } },
  },
);
