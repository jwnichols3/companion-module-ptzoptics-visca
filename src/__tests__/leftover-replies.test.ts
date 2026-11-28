import { InstanceStatus } from '@companion-module/base'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PowerActionId } from '../actions/power.js'
import type { CameraPowerState } from '../camera/power.js'
import { describeEachCamera, stateInWords } from './each-camera.js'
import { eventually, timePasses } from './faked-time.js'
import { ModuleUnderTest } from './module-under-test.js'
import { CommandNotExecutable } from '../visca/__tests__/camera-interactions/bytes.js'
import { SimulatedCamera } from '../visca/__tests__/simulator/simulated-camera.js'

const PowerCommandBytes = {
	on: [0x81, 0x01, 0x04, 0x00, 0x02, 0xff],
	off: [0x81, 0x01, 0x04, 0x00, 0x03, 0xff],
}

function logged(module: ModuleUnderTest, ...levels: string[]): string[] {
	return module.logs.filter(({ level }) => levels.includes(level)).map(({ message }) => message)
}

// Seen 2026-11-27: cameras that close their side of the connection every
// twelve hours, to the minute.  The module makes a new connection at once,
// and on it the camera delivers its replies to the inquiries that were
// unanswered when it closed the old one: answers, or, from a camera in
// standby, Command Not Executable.  Nothing has been asked on the new
// connection yet, so they are the replies to nothing.  Taken for a sign that
// the module and the camera had lost track of each other, they once closed
// the connection for good, until someone disabled and enabled it.

function scenarios<Power extends CameraPowerState>(power: Power): void {
	describeEachCamera(
		`camera ${stateInWords(power)} closes the connection, then sends leftover replies on the next`,
		[power],
		({ replies: { on, standby } }) => {
			// How a camera wakes is for other scenarios: this one is on as soon as
			// it's told to be.
			const replies = { on, standby }

			// Fake only the timers, not the sockets, so that waiting to see
			// that nothing happens takes no real time.
			beforeEach(() => {
				vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
			})
			afterEach(() => {
				vi.useRealTimers()
			})

			const LeftoverAnswer = power === 'on' ? [0x90, 0x50, 0x03, 0xff] : [0x90, 0x50, 0x02, 0xff]
			const LeftoverRefusal = CommandNotExecutable(1)

			// A camera never recorded on can't be told to power on.  Telling
			// it to go to standby, where it is already, still shows that a
			// command reaches it.
			const command = on === undefined ? 'off' : 'on'

			test(`the replies are ignored: the connection is ok again without user action, and Power ${command === 'on' ? 'On' : 'Off'} reaches the camera`, async () => {
				const camera = await SimulatedCamera.start({ power, replies })

				const module = await ModuleUnderTest.start({ host: '127.0.0.1', port: String(camera.port) })
				try {
					await eventually(() => {
						expect(module.status).toBe(InstanceStatus.Ok)
						expect(camera.connectionsAccepted).toBe(1)
					})
					expect(module.statuses).toEqual([InstanceStatus.Connecting, InstanceStatus.Ok])

					camera.dropConnection()

					// The module makes a new connection at once, and has
					// asked nothing on it when the leftover replies arrive.
					await eventually(() => {
						expect(camera.connectionsAccepted).toBe(2)
						expect(module.statuses).toEqual([
							InstanceStatus.Connecting,
							InstanceStatus.Ok,
							InstanceStatus.ConnectionFailure,
							InstanceStatus.Connecting,
							InstanceStatus.Ok,
						])
					})
					camera.send([...LeftoverAnswer, ...LeftoverRefusal])
					await timePasses(1000)

					// They close nothing, and nothing is sent because of them.
					expect(module.statuses).toHaveLength(5)
					expect(logged(module, 'error')).toEqual(['Network error: camera closed its side of the connection'])
					expect(camera.received).toEqual([])
					expect(logged(module, 'debug')).toEqual(
						expect.arrayContaining([
							`Ignoring unsolicited inquiry response [90 50 0${LeftoverAnswer[2]} FF]`,
							'Ignoring unsolicited error response [90 61 41 FF]',
						]),
					)

					await module.executeAction(PowerActionId.CameraPowerState, { bool: command })
					await eventually(() => {
						expect(camera.received).toEqual([PowerCommandBytes[command]])
					})
					await eventually(() => {
						expect(camera.power).toBe(command === 'on' ? 'on' : 'standby')
					})
					expect(logged(module, 'error')).toEqual(['Network error: camera closed its side of the connection'])
					expect(module.statuses).toHaveLength(5)
					expect(module.status).toBe(InstanceStatus.Ok)
				} finally {
					await module.destroy()
					await camera.stop()
				}
			})
		},
	)
}

scenarios('on')
scenarios('standby')
