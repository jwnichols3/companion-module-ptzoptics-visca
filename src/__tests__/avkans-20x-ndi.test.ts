import { InstanceStatus, type LogLevel } from '@companion-module/base'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { PowerActionId } from '../actions/power.js'
import { eventually, timePasses } from './faked-time.js'
import { ModuleUnderTest } from './module-under-test.js'
import { PollGroupId } from '../status/groups.js'
import { CameraPowerBytes } from '../visca/__tests__/camera-interactions/bytes.js'
import { Cameras, PowerInquiryBytes, recordedIn } from '../visca/__tests__/simulator/cameras.js'
import { SimulatedCamera } from '../visca/__tests__/simulator/simulated-camera.js'
import type { Bytes } from '../utils/byte.js'

/**
 * The inquiries the camera was captured ignoring, on and in standby: colour
 * temperature, red tuning, blue tuning, contrast and luminance.
 */
const Ignored = [
	[0x81, 0x09, 0x04, 0x20, 0xff],
	[0x81, 0x09, 0x04, 0x12, 0xff],
	[0x81, 0x09, 0x04, 0x13, 0xff],
	[0x81, 0x09, 0x04, 0xa2, 0xff],
	[0x81, 0x09, 0x04, 0xa1, 0xff],
]

/** How many inquiries the module can poll, and how many of them the camera answers when on. */
const Polled = 24
const Answered = Polled - Ignored.length

/** Longer than twenty poll passes take at the default interval, of a camera as slow to answer as this one. */
const TwentyPasses = 60_000

/** How long the AVKANS 20X NDI camera model allows the camera to wake. */
const WakeWindow = 10_000

function timesReceived(camera: SimulatedCamera, messages: readonly Bytes[]): number {
	return camera.received.filter((received) => messages.some((message) => String(received) === String(message))).length
}

function inquiriesReceived(camera: SimulatedCamera): Set<string> {
	return new Set(camera.received.filter(([, type]) => type === 0x09).map(String))
}

function logged(module: ModuleUnderTest, ...levels: LogLevel[]): string[] {
	return module.logs.filter(({ level }) => levels.includes(level)).map(({ message }) => message)
}

/** Everything logged for the user to see, but for the settings the module logs as it starts. */
function saidOtherThanSettings(module: ModuleUnderTest): string[] {
	return logged(module, 'info', 'warn', 'error').filter(
		(message) => !message.startsWith('PTZOptics module configuration'),
	)
}

/** The captures of the camera the AVKANS 20X NDI camera model describes. */
function capturedCamera() {
	const camera = Cameras.find(({ id }) => id === 'avkans-20x-ndi')
	if (camera === undefined || !recordedIn(camera, ['on', 'standby'])) {
		throw new Error('The captures of the AVKANS 20X NDI are missing')
	}
	return camera.replies
}

// With Generic VISCA the module finds out what this camera ignores by asking:
// each ignored inquiry goes unanswered three times before it's given up, and
// a line is logged for each.  The AVKANS 20X NDI camera model knows what the
// camera ignores, so none of that happens: the five inquiries are never
// sent, from the first poll pass on, and nothing is said of them.

describe('AVKANS 20X NDI camera model against the captures of that camera', () => {
	// Fake only the timers, not the sockets, so that sixty seconds of
	// polling, and a wake-up, take no real time.
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
	})
	afterEach(() => {
		vi.useRealTimers()
	})

	const replies = capturedCamera()

	/** Start the module with the camera model chosen, every poll group, and every other setting at its default. */
	async function moduleFor(camera: SimulatedCamera): Promise<ModuleUnderTest> {
		return ModuleUnderTest.start({
			host: '127.0.0.1',
			port: String(camera.port),
			cameraModel: 'avkans-20x-ndi',
			pollEnabled: true,
			pollGroups: Object.values(PollGroupId),
		})
	}

	test('on: the inquiries the camera ignores are never sent, nothing is logged of them, and every other is asked pass after pass', async () => {
		// As slow to answer as the real camera was.
		const camera = await SimulatedCamera.start({ power: 'on', replies, latencyMs: 'recorded' })
		const module = await moduleFor(camera)
		try {
			await timePasses(TwentyPasses)

			expect(timesReceived(camera, [PowerInquiryBytes])).toBeGreaterThan(20)
			expect(timesReceived(camera, Ignored)).toBe(0)
			expect(inquiriesReceived(camera).size).toBe(Answered)

			// Nothing was learned by asking, so there was nothing to say,
			// and no wait for an answer that doesn't come.
			expect(saidOtherThanSettings(module)).toEqual([])
			expect(module.statuses).toEqual([InstanceStatus.Connecting, InstanceStatus.Ok])
			expect(camera.connectionsAccepted).toBe(1)

			expect(module.variable('power')).toBe('on')
			expect(module.variable('zoom')).toBe(0x1590)
			expect(module.variable('saturation')).toBe(7)
			expect(module.variable('sharpness')).toBe(5)
		} finally {
			await module.destroy()
			await camera.stop()
		}
	})

	test('in standby: only power is asked', async () => {
		const camera = await SimulatedCamera.start({ power: 'standby', replies, latencyMs: 'recorded' })
		const module = await moduleFor(camera)
		try {
			await timePasses(TwentyPasses)

			expect(timesReceived(camera, [PowerInquiryBytes])).toBeGreaterThan(20)
			expect(camera.received.every((received) => String(received) === String(PowerInquiryBytes))).toBe(true)

			expect(module.variable('power')).toBe('standby')
			expect(saidOtherThanSettings(module)).toEqual([])
			expect(module.statuses).toEqual([InstanceStatus.Connecting, InstanceStatus.Ok])
		} finally {
			await module.destroy()
			await camera.stop()
		}
	})

	test('told to power on: the camera answers again within the wake window, never shown as failed, and the ignored inquiries are still never sent', async () => {
		const camera = await SimulatedCamera.start({ power: 'standby', replies, latencyMs: 'recorded' })
		const module = await moduleFor(camera)
		try {
			await eventually(() => {
				expect(module.variable('power')).toBe('standby')
			})

			await module.executeAction(PowerActionId.CameraPowerState, { bool: 'on' })
			await eventually(() => {
				expect(camera.received).toContainEqual(CameraPowerBytes)
			})

			await timePasses(WakeWindow)
			expect(module.variable('power')).toBe('on')
			expect(module.status).toBe(InstanceStatus.Ok)

			await timePasses(TwentyPasses)
			expect(module.statuses).not.toContain(InstanceStatus.ConnectionFailure)
			expect(logged(module, 'warn', 'error')).toEqual([])
			expect(timesReceived(camera, Ignored)).toBe(0)
			expect(inquiriesReceived(camera).size).toBe(Answered)
			expect(module.variable('zoom')).toBe(0x0bdc)
		} finally {
			await module.destroy()
			await camera.stop()
		}
	})
})
