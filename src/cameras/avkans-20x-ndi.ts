import type { CameraDefinition } from './definition.js'

/**
 * The AVKANS "NDI Camera with 20X Zoom 3G-SDI HDMI USB", as captured with
 * firmware V1.0.10.  The capture of it on is of one camera, and the captures
 * of it in standby and waking are of another of the same model and firmware.
 *
 * The camera sends nothing at all in reply to five of the inquiries the
 * module can poll (color temperature, red and blue tuning, contrast and
 * luminance), on or in standby, so they're left out: every other was
 * answered while on.
 *
 * In standby the camera answers only power, and refuses every other inquiry
 * it answers when on.
 *
 * The captures don't show the camera at full telephoto, so its zoom range is
 * the Generic VISCA one, which no captured position exceeds.
 *
 * Told to power on, the camera acknowledges, leaves the next inquiry
 * unanswered, and is first recorded answering again, as it does when on,
 * about 4.3 seconds later.  That's one wake-up of one camera, and short
 * enough that a second or two more would be a large part of it, so the wake
 * window allows more than twice as long.
 *
 * Not in any capture, so not among the quirks: cameras of this model have
 * been seen to close every connection twice a day, at fixed times.
 */
export const Avkans20xNdi: CameraDefinition = {
	id: 'avkans-20x-ndi',
	label: 'AVKANS 20X NDI',
	supported: [
		'power',
		'pan-tilt',
		'zoom',
		'focus',
		'focus-mode',
		'exposure-mode',
		'iris',
		'shutter',
		'gain',
		'brightness',
		'wb-mode',
		'wb-red',
		'wb-blue',
		'flip',
		'mirror',
		'saturation',
		'hue',
		'sharpness',
		'exp_comp',
	],
	standby: ['power'],
	ranges: { zoomMax: 0x4000 },
	wakeWindowMs: 10_000,
	quirks: [],
	captures: ['avkans-20x-ndi/on', 'avkans-20x-ndi/standby', 'avkans-20x-ndi/waking'],
}
