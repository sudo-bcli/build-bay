import { expect, it } from 'vitest'
import { nativeMessage } from '../src/nativeMessages'

it('翻译完整的宿主错误，保留其他输入', () => {
  expect(nativeMessage('SHA-256 校验不匹配，已放弃下载内容')).toContain('SHA-256 mismatch')
  for (const text of [
    '__proto__',
    'constructor',
    '无法读取 ZIP',
    '演示：无效下载地址',
    '无法读取 小岛：未找到',
  ]) {
    expect(nativeMessage(text)).toBe(text)
  }
})

it('保留软件名、中文路径、系统错误和进程状态', () => {
  const name = '演示：小岛 $&'
  expect(nativeMessage(name + ' 的版本重复、格式无效或不是本机启动程序的绝对路径')).toContain(name)
  for (const file of ['D:\\版本库：测试\\library.json', '/home/版本库 1/library.json']) {
    expect(nativeMessage('无法读取 ' + file + '：拒绝访问 (os error 5)')).toBe(
      'Could not read ' + file + ' — 拒绝访问 (os error 5)',
    )
  }
  expect(nativeMessage('无法打开：拒绝访问：小岛\n详细信息')).toBe(
    'Could not open the file or folder — 拒绝访问：小岛\n详细信息',
  )
  expect(
    nativeMessage('Scoop 操作失败（exit code: 1），请检查网络、PowerShell 执行策略和 Scoop 状态'),
  ).toContain('Scoop failed (exit code: 1)')
})
