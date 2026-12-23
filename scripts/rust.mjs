import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { resolve, join, delimiter } from 'node:path'

const env = { ...process.env }
let cargo = 'cargo'
const local = resolve('.tools')
if (
  process.platform === 'win32' &&
  existsSync(join(local, 'cargo/bin/cargo.exe'))
) {
  env.CARGO_HOME = join(local, 'cargo')
  env.RUSTUP_HOME = join(local, 'rustup')
  cargo = join(env.CARGO_HOME, 'bin/cargo.exe')
  const compiler = readdirSync(local).find(
    (n) => n.startsWith('llvm-mingw-') && existsSync(join(local, n, 'bin')),
  )
  if (compiler) {
    env.Path = [
      join(local, compiler, 'bin'),
      join(env.CARGO_HOME, 'bin'),
      env.Path || env.PATH,
    ].join(delimiter)
    if ('PATH' in env) env.PATH = env.Path
    env.CC = 'x86_64-w64-mingw32-clang.exe'
    env.AR = 'llvm-ar.exe'
    env.CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER = join(
      env.RUSTUP_HOME,
      'toolchains/stable-x86_64-pc-windows-gnu/lib/rustlib/x86_64-pc-windows-gnu/bin/self-contained/x86_64-w64-mingw32-gcc.exe',
    )
  }
}
const child = spawn(
  cargo,
  [
    process.argv[2] || 'run',
    '--manifest-path',
    'server/Cargo.toml',
    ...process.argv.slice(3),
  ],
  { env, stdio: 'inherit' },
)
child.on('error', (error) => {
  console.error('Could not start Cargo.', error.message)
  process.exitCode = 1
})
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
