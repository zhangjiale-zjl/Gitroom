import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = 'vscode/dist';
const target = 'x86_64-pc-windows-msvc';
const run = (program, args) => execFileSync(program, args, { cwd: root, stdio: 'inherit', windowsHide: true });
const npm = (...args) => run(process.execPath, [process.env.npm_execpath, ...args]);
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Use Windows x64 to build the Gitroom VSIX.');
process.chdir(root);
run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
npm('run', 'compile', '--prefix', 'vscode');
run('cargo', ['build', '--release', '--locked', '--manifest-path', 'src-tauri/Cargo.toml',
  '--target', target, '--no-default-features', '--features', 'vscode']);
await build({
  configFile: false, mode: 'vscode', base: './', publicDir: false,
  build: {
    outDir: output + '/media', emptyOutDir: true, modulePreload: false, cssCodeSplit: false,
    rollupOptions: {
      input: 'src/vscode/main.ts',
      output: { entryFileNames: 'main.js', assetFileNames: '[name][extname]' },
    },
  },
});
await copyFile('src-tauri/target/' + target + '/release/gitroom.exe', output + '/gitroom-engine.exe');

// The desktop icon contains the original PNG. Use that same mark for the extension and editor tab.
const icon = await readFile('src-tauri/icons/icon.ico');
const sizeField = 14, offsetField = 18;
const offset = icon.readUInt32LE(offsetField);
const png = icon.subarray(offset, offset + icon.readUInt32LE(sizeField));
if (!png.subarray(1, 'PNG'.length + 1).equals(Buffer.from('PNG'))) throw Error('Gitroom icon needs a PNG entry.');
await writeFile(output + '/gitroom.png', png);
await mkdir('vscode/output', { recursive: true });
npm('run', 'package', '--prefix', 'vscode');
