import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { HandWrittenCamera } from './simulator/cameras.js'
import { SimulatedCamera } from './simulator/simulated-camera.js'

const PowerOn = [0x81, 0x01, 0x04, 0x00, 0x02, 0xff]
const ColorTemperatureInquiry = [0x81, 0x09, 0x04, 0x20, 0xff]

/** How many inquiries the capture script sends in one pass. */
const InquiriesPerPass = 24

type Capture = {
	readonly settled: boolean
	readonly timeline: readonly {
		readonly exchanges?: readonly { readonly name: string; readonly received: string | null }[]
	}[]
}

/** Run the capture script to its end and return what it printed. */
async function captureCamera(...args: string[]): Promise<string> {
	const script = fileURLToPath(new URL('../../../tools/capture-camera.mjs', import.meta.url))
	const child = spawn(process.execPath, [script, ...args])
	let stdout = ''
	child.stdout.on('data', (data: Buffer) => {
		stdout += data.toString()
	})
	try {
		const code = await new Promise((resolve: (code: number | null) => void) => {
			child.once('exit', resolve)
		})
		expect(code).toBe(0)
		return stdout
	} finally {
		child.kill()
	}
}

describe('capture script recording a camera waking', () => {
	// NOT A CAPTURE: the hand-written camera, made to ignore one inquiry when
	// on as some real cameras do.  It's on as soon as it's told to be, so
	// that all that's waited for here is the script.
	const { on, standby } = HandWrittenCamera.replies
	const replies = {
		on: { ...on, replies: [...on.replies, { inquiry: ColorTemperatureInquiry, reply: null }] },
		standby,
	}

	test('answers are settled once two passes in a row are the same, the same inquiries unanswered in both', async () => {
		const camera = await SimulatedCamera.start({ power: 'standby', replies })
		try {
			const capture = JSON.parse(
				await captureCamera(
					'127.0.0.1',
					String(camera.port),
					...['--state', 'waking', '--brand', 'Hand-written', '--model', 'Ignores an inquiry', '--allow-power'],
				),
			) as Capture

			expect(capture.settled).toBe(true)

			const passes = capture.timeline.flatMap(({ exchanges = [] }) =>
				exchanges.length === InquiriesPerPass ? [exchanges] : [],
			)
			expect(passes).toHaveLength(2)
			expect(passes[1]).toEqual(passes[0].map(({ name, received }) => expect.objectContaining({ name, received })))
			expect(passes[0].filter(({ received }) => received === null).map(({ name }) => name)).toEqual([
				'color-temperature',
			])

			// But for the Power On it was allowed, the script sent only inquiries.
			expect(camera.received.filter(([, type]) => type !== 0x09)).toEqual([PowerOn])
		} finally {
			await camera.stop()
		}
	}, 30_000)
})
