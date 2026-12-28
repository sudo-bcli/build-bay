import { LocalizedError } from './messages'
import releaseSync from '@jitl/quickjs-wasmfile-release-sync'
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import type { Release } from './types'
import { runtime, type OS } from './runtime'

const KiB = 1024
const encoder = new TextEncoder()
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i

function safeComponent(name: string): boolean {
  return (
    name.length > 0 && name.length <= 255 && !device.test(name) && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name)
  )
}

function validSource(value: string): boolean {
  if (value.length > 4096 || !/^https:\/\/[^/]/i.test(value) || /[\s\\\x00-\x1f]/.test(value)) return false
  try {
    const url = new URL(value)
    return !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}

/** Rebuild every entry from approved fields, including for feeds without a script. */
export function validateReleases(value: unknown, os: OS = runtime.os): Release[] {
  if (!Array.isArray(value))
    throw new LocalizedError(
      '版本源必须返回数组，请检查 getVersions(data) 的返回值。',
      'The source must return an array. Check the result of getVersions(data).',
    )
  if (value.length > 200)
    throw new LocalizedError(
      '单次最多返回 200 个版本，请先筛选。',
      'Filter the results to 200 versions or fewer.',
    )
  const seen = new Set<string>()
  return value.map((entry, index) => {
    const prefix = '第 ' + (index + 1) + ' 项'
    const { version, url, sha256, executable } = entry ?? {}
    if (
      typeof version !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9+_.-]{0,63}$/.test(version) ||
      !safeComponent(version)
    ) {
      throw new LocalizedError(
        prefix + '的版本号无效，请使用数字、字母及 . _ + -。',
        `Entry ${index + 1} has an invalid version. Use letters, numbers and . _ + -.`,
      )
    }
    if (seen.has(version.toLowerCase()))
      throw new LocalizedError(prefix + '的版本号重复。', `Entry ${index + 1} has a duplicate version.`)
    seen.add(version.toLowerCase())
    if (typeof url !== 'string' || !validSource(url))
      throw new LocalizedError(
        prefix + '需要有效的 HTTPS 下载地址。',
        `Entry ${index + 1} needs a valid HTTPS download URL.`,
      )
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256)) {
      throw new LocalizedError(
        prefix + '的 SHA-256 必须是 64 位十六进制文本。',
        `Entry ${index + 1} needs a SHA-256 digest of 64 hexadecimal characters.`,
      )
    }
    if (os === 'macos') {
      if (!/\.(zip|dmg)$/i.test(new URL(url).pathname))
        throw new LocalizedError(
          prefix + '需要 macOS ZIP 或 DMG 安装包。',
          `Entry ${index + 1} needs a macOS ZIP or DMG package.`,
        )
      return { version, url, sha256: sha256.toLowerCase(), executable: '', kind: 'file' }
    }
    if (os === 'linux' && /\.(appimage|tar\.xz)$/i.test(new URL(url).pathname)) {
      return { version, url, sha256: sha256.toLowerCase(), executable: '', kind: 'file' }
    }
    if (
      typeof executable !== 'string' ||
      executable.length > 512 ||
      (os === 'windows' && !/\.exe$/i.test(executable)) ||
      !executable.split(/[/\\]/).every(safeComponent)
    ) {
      throw new LocalizedError(
        prefix + '需要 ZIP 内的相对启动路径。',
        `Entry ${index + 1} needs the relative path to the executable in the ZIP.`,
      )
    }
    return { version, url, sha256: sha256.toLowerCase(), executable: executable.replaceAll('\\', '/') }
  })
}

// Reuse only the WebAssembly module. Each run owns a fresh heap, globals and limits.
let engine: ReturnType<typeof newQuickJSWASMModuleFromVariant> | undefined

async function transform(code: string, input: string): Promise<string> {
  engine ??= newQuickJSWASMModuleFromVariant(releaseSync)
  const vm = (await engine).newContext()
  try {
    vm.runtime.setMemoryLimit(24 * 1024 * KiB)
    vm.runtime.setMaxStackSize(256 * KiB)
    const deadline = performance.now() + 250
    vm.runtime.setInterruptHandler(() => performance.now() >= deadline)

    // Transfer JSON as a string, never as executable source or a host object.
    vm.newString(input).consume((data) => vm.setProp(vm.global, '__input', data))
    const program = '"use strict";\n' + code + '\n;JSON.stringify(getVersions(JSON.parse(__input)))'
    const result = vm.evalCode(program, 'provider.js', { type: 'global' })
    try {
      if (performance.now() >= deadline)
        throw new LocalizedError('脚本运行超时，请简化计算。', 'Script timed out. Simplify the calculation.')
      if (result.error) {
        // Never inspect a guest exception with arbitrary getters or toString().
        throw new LocalizedError(
          '版本脚本执行失败，请检查 getVersions(data) 函数、输入字段和内存用量。',
          'Script failed. Check getVersions(data), input fields and memory usage.',
        )
      }
      if (vm.typeof(result.value) !== 'string')
        throw new LocalizedError(
          '请让 getVersions(data) 同步返回版本数组。',
          'getVersions(data) must return an array synchronously.',
        )
      return vm.getString(result.value)
    } finally {
      result.dispose()
    }
  } finally {
    vm.dispose()
  }
}

function parse(text: string): unknown {
  if (encoder.encode(text).length > 2 * 1024 * KiB)
    throw new LocalizedError('版本数据不能超过 2 MiB。', 'Release data cannot exceed 2 MiB.')
  try {
    return JSON.parse(text)
  } catch {
    throw new LocalizedError('版本数据不是有效的 JSON。', 'The release data is not valid JSON.')
  }
}

export async function resolveProvider(code: string, input: string): Promise<Release[]> {
  if (encoder.encode(code).length > 64 * KiB)
    throw new LocalizedError('版本脚本不能超过 64 KiB。', 'The script cannot exceed 64 KiB.')
  if (code.includes('\0'))
    throw new LocalizedError('版本脚本中含有空字符。', 'The script contains a null character.')
  const data = parse(input)
  return validateReleases(code.trim() ? parse(await transform(code, input)) : data)
}
