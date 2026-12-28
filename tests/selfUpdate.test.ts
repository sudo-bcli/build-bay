import { afterEach, expect, it, vi } from 'vitest'
import { installSelfUpdate, scheduleChecks } from '../src/useSelfUpdate'

const host = vi.hoisted(() => ({
  listen: vi.fn(),
  invoke: vi.fn(),
  unlisten: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: host.invoke, isTauri: () => true }))
vi.mock('@tauri-apps/api/event', () => ({ listen: host.listen }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('checks Build Bay immediately, every six hours, and stops when disabled', () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', { setInterval, clearInterval })
  const check = vi.fn()
  const stop = scheduleChecks(check)
  expect(check).toHaveBeenCalledTimes(1)
  const period = 6 * 60 * 60 * 1000
  vi.advanceTimersByTime(period - 1)
  expect(check).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(period + 1)
  expect(check).toHaveBeenCalledTimes(3)
  stop()
  vi.advanceTimersByTime(2 * period)
  expect(check).toHaveBeenCalledTimes(3)
})

it('subscribes before requesting installation and passes only the proposed version', async () => {
  host.listen.mockResolvedValue(host.unlisten)
  const progress = vi.fn()
  const chunk = { received: 10, total: 100 }
  host.invoke.mockImplementation(async () => host.listen.mock.calls[0][1]({ payload: chunk }))
  await installSelfUpdate('8.7.6', progress)
  expect(host.listen).toHaveBeenCalledWith('self-update-progress', expect.any(Function))
  expect(host.invoke).toHaveBeenCalledExactlyOnceWith('install_self_update', { version: '8.7.6' })
  expect(progress).toHaveBeenCalledExactlyOnceWith(chunk)
  expect(host.unlisten).toHaveBeenCalledOnce()
})

it('cleans up progress after a failed verification and preserves the error for the UI', async () => {
  host.listen.mockResolvedValue(host.unlisten)
  host.invoke.mockRejectedValue('invalid')
  await expect(installSelfUpdate('8.7.6', vi.fn())).rejects.toBe('invalid')
  expect(host.unlisten).toHaveBeenCalledOnce()
})

it('does not start the updater if progress setup failed', async () => {
  host.listen.mockRejectedValue('unsupported')
  await expect(installSelfUpdate('8.7.6', vi.fn())).rejects.toBe('unsupported')
  expect(host.invoke).not.toHaveBeenCalled()
})
