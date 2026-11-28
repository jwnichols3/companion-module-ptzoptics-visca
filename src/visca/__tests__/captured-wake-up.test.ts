import { describe, expect, test } from 'vitest'
import { Cameras, inquiriesIgnored, PowerInquiryBytes } from './simulator/cameras.js'
import type { WakeUpStep } from './simulator/simulated-camera.js'

function wakeUpOf(id: string): readonly WakeUpStep[] {
	const wakeUp = Cameras.find((camera) => camera.id === id)?.replies.wakeUp
	if (wakeUp === undefined) {
		throw new Error(`The capture of ${id} waking is missing`)
	}
	return wakeUp
}

function whenAndWhat(steps: readonly WakeUpStep[]): (string | number)[][] {
	return steps.map(({ atMs, does }) => [atMs, does])
}

// A camera is awake once it says it's on and answers what the capture of it
// on shows answered.  What the capture script went on recording after that
// is of a camera that's on, and is no part of its wake-up.
describe('wake-up worked out from a capture', () => {
	test('a camera that ignores inquiries when on is awake while still ignoring them', () => {
		// The script recorded this camera for two minutes, waiting for a
		// pass with every inquiry answered, which this camera never gives.
		const wakeUp = wakeUpOf('avkans-20x-ndi')

		expect(whenAndWhat(wakeUp)).toEqual([
			[0, 'goes-silent'],
			[2000, 'refuses-connections'],
			[2810, 'accepts-connections'],
			[2810, 'answers'],
		])

		const awake = wakeUp.at(-1)
		if (awake?.does !== 'answers') throw new Error('The camera never answers again')
		expect(inquiriesIgnored(awake.replies)).toBe(5)
		expect(awake.replies.replies.find(({ inquiry }) => String(inquiry) === String(PowerInquiryBytes))?.reply).toEqual([
			0x90, 0x50, 0x02, 0xff,
		])
	})

	test('a camera that answers everything is awake from its first pass with everything answered', () => {
		expect(whenAndWhat(wakeUpOf('ptzoptics'))).toEqual([
			[0, 'goes-silent'],
			[4047, 'refuses-connections'],
			[15054, 'accepts-connections'],
			[27073, 'answers'],
		])
	})
})
