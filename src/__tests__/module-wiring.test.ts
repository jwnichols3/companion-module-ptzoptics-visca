import { InstanceStatus } from '@companion-module/base'
import net from 'node:net'
import { describe, expect, test, vi } from 'vitest'
import { PowerActionId } from '../actions/power.js'
import { ModuleUnderTest } from './module-under-test.js'
import { ACKCompletion, CameraPowerBytes } from '../visca/__tests__/camera-interactions/bytes.js'

/**
 * Start a local TCP server acting as a camera that acknowledges and completes
 * whatever it's sent, and keeps what it received.
 */
async function startCamera(): Promise<{ server: net.Server; port: number; received: Buffer[] }> {
	const received: Buffer[] = []
	const server = net.createServer({ noDelay: true }, (socket: net.Socket) => {
		socket.on('data', (data: Buffer) => {
			received.push(data)
			socket.write(new Uint8Array(ACKCompletion(1)))
		})
	})

	return new Promise((resolve, reject) => {
		server.on('error', reject)
		// Let the OS choose an unused port.
		server.listen(0, '127.0.0.1', () => {
			const addr = server.address()
			if (addr === null || typeof addr === 'string') {
				reject(new Error('unexpected server address'))
				return
			}
			resolve({ server, port: addr.port, received })
		})
	})
}

describe('whole module against a local camera', () => {
	test('connection is ok and a command reaches the camera', async () => {
		const { server, port, received } = await startCamera()

		const module = await ModuleUnderTest.start({ host: '127.0.0.1', port: String(port) })
		try {
			await vi.waitFor(() => {
				expect(module.status).toBe(InstanceStatus.Ok)
			})

			await module.executeAction(PowerActionId.CameraPowerState, { bool: 'on' })
			await vi.waitFor(() => {
				expect(received).toEqual([Buffer.from(CameraPowerBytes)])
			})
			expect(module.logs.filter(({ level }) => level === 'error')).toEqual([])
			expect(module.status).toBe(InstanceStatus.Ok)
		} finally {
			await module.destroy()
			server.close()
		}
	})
})
