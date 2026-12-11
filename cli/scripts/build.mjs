import { build } from 'esbuild';

// 依赖全部打包进 dist/index.js：离线 zip 只含 dist + package.json + bin 包装脚本即可运行
await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: false,
  logLevel: 'info',
});
