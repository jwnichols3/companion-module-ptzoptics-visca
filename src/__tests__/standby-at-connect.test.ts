import { InstanceStatus } from '@companion-module/base'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PowerActionId } from '../actions/power.js'
import { describeEachCamera } from './each-camera.js'
import { eventually, timePasses } from './faked-time.js'
import { ModuleUnderTest } from './module-under-test.js'
import { CameraPowerBytes } from '../visca/__tests__/camera-interactions/bytes.js'
import { SimulatedCamera } from '../visca/__tests__/simulator/simulated-camera.js'

/** Long enough for the module to send something of its own, if it were ever going to. */
const Minute = 60 * 1000

describeEachCamera('camera in standby when the module connects', ['standby'], ({ replies }) => {
	// Fake only the timers, not the sockets, so that a minute of nothing
	// happening, and a wake-up played back as slowly as it was recorded, take
	// no real time.
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
	})
	afterEach(() => {
		vi.useRealTimers()
	})

	// The camera is told to power on, which one never recorded on can't be.
	const powersOn = replies.on !== undefined
	if (!powersOn) {
		test.skip("Power On reaches the camera: not run, the camera wasn't recorded on", () => {})
	}

	test(`connection is ok${powersOn ? ', nothing is sent unasked, and Power On reaches the camera' : ' and nothing is sent unasked'}`, async () => {
		const camera = await SimulatedCamera.start({ power: 'standby', replies })

		const module = await ModuleUnderTest.start({ host: '127.0.0.1', port: String(camera.port) })
		try {
			await eventually(() => {
				expect(module.status).toBe(InstanceStatus.Ok)
			})

			// The module asks nothing of the camera on its own account.
			await timePasses(Minute)
			expect(camera.received).toEqual([])
			expect(module.statuses).toEqual([InstanceStatus.Connecting, InstanceStatus.Ok])

			if (powersOn) {
				await module.executeAction(PowerActionId.CameraPowerState, { bool: 'on' })
				await eventually(() => {
					expect(camera.power).toBe('on')
				})
				expect(camera.received).toEqual([CameraPowerBytes])
				expect(module.status).toBe(InstanceStatus.Ok)
			}
		} finally {
			await module.destroy()
			await camera.stop()
		}
	})
})
