import { InstanceStatus } from '@companion-module/base'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PowerActionId } from '../actions/power.js'
import { describeEachCamera } from './each-camera.js'
import { eventually } from './faked-time.js'
import { ModuleUnderTest } from './module-under-test.js'
import { CameraPowerBytes } from '../visca/__tests__/camera-interactions/bytes.js'
import { SimulatedCamera } from '../visca/__tests__/simulator/simulated-camera.js'

/** How long the module's socket waits after a failed attempt to connect before trying again. */
const ReconnectInterval = 2000

describeEachCamera(
	'connection dropped, then the camera comes back',
	['on', 'standby'],
	({ replies: { on, standby } }) => {
		// How a camera wakes is for other scenarios: this one is on as soon as
		// it's told to be.
		const replies = { on, standby }

		// Fake only the timers, not the sockets, so that waiting out a reconnect
		// interval takes no real time.  `eventually` lets faked time go by
		// while it waits.
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		})
		afterEach(() => {
			vi.useRealTimers()
		})

		test('connection fails, recovers without user action, and Power On reaches the camera', async () => {
			const camera = await SimulatedCamera.start({ power: 'standby', replies })

			const module = await ModuleUnderTest.start({ host: '127.0.0.1', port: String(camera.port) })
			try {
				await eventually(() => {
					expect(module.status).toBe(InstanceStatus.Ok)
					expect(camera.connectionsAccepted).toBe(1)
				})
				expect(module.statuses).toEqual([InstanceStatus.Connecting, InstanceStatus.Ok])

				// Take the camera off the network.
				camera.refuseConnections()
				camera.dropConnection()

				await eventually(() => {
					expect(module.logs).toContainEqual({
						level: 'error',
						message: expect.stringMatching(/^Network error: connect ECONNREFUSED/),
					})
				})
				expect(module.statuses).toEqual([
					InstanceStatus.Connecting,
					InstanceStatus.Ok,
					InstanceStatus.ConnectionFailure,
					InstanceStatus.Connecting,
				])

				await camera.acceptConnections()

				// One reconnect interval is enough for the next attempt to be
				// made; the wait that follows only lets that attempt complete.
				vi.advanceTimersByTime(ReconnectInterval)
				await eventually(() => {
					expect(module.status).toBe(InstanceStatus.Ok)
				})

				await module.executeAction(PowerActionId.CameraPowerState, { bool: 'on' })
				await eventually(() => {
					expect(camera.power).toBe('on')
				})
				expect(camera.received).toEqual([CameraPowerBytes])
				expect(module.status).toBe(InstanceStatus.Ok)
			} finally {
				await module.destroy()
				await camera.stop()
			}
		})
	},
)
