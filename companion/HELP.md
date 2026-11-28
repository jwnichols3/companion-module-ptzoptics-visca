# companion-module-ptzoptics-visca

This module can be used to control PTZOptics cameras using the PTZOptics flavor of the Sony VISCA protocol communicating over TCP.

It _may_ work with other manufacturers' cameras, but it isn't guaranteed to do so. (We attempt to maintain support for other cameras as long as it doesn't interfere with supporting PTZOptics cameras.) If you find that some commands work with your camera but others don't, you may be able to replace the nonfunctional commands with a "Custom command" that sends the byte sequence your camera requires.

## Commands

- Custom Command
  Custom commands allow you to send any valid VISCA byte sequence to the camera. The camera must respond with an `ACK` message followed at some later time (either immediately or after a delay) by a `Completion` message: that is,`90 4y FF` and `90 5y FF` where the nibble indicated by `y` is consistent in both replies. Specify the VISCA bytes using this format, beginning with `81` and ending with `FF` and with one or more non-`FF` bytes between: `81 01 02 03 04 FF`

## Status variables

Polling is off by default, and while it's off the module sends the camera nothing of its own. Turn on **Poll camera status** in the connection settings to have the module ask the camera for its status and show the answers as variables. Choose which status to poll; fewer groups make each poll faster (each answer takes about 20 ms). The module polls every 200 ms for 2 seconds after any command it sends, then goes back to the configured interval.

| Group                 | Variables                                                |
| --------------------- | -------------------------------------------------------- |
| Power                 | `power`                                                  |
| Pan/tilt position     | `pan`, `tilt`                                            |
| Zoom and focus        | `zoom`, `zoom_pct`, `focus`, `focus_mode`                |
| Exposure              | `exposure_mode`, `iris`, `shutter`, `gain`, `brightness` |
| White balance         | `wb_mode`, `wb_red`, `wb_blue`                           |
| Image flip and mirror | `flip`, `mirror`                                         |

**Camera model** tells the module which of these the camera can answer, so it never asks for the rest. Leave it at **Generic VISCA** if your camera isn't listed: the module then asks for everything in the groups you chose, and if the camera doesn't answer one of these inquiries, logs it once and stops asking for that value. While a Generic VISCA camera is in standby, only `power` is polled. A **PTZOptics 20X (F64.HI)** answers everything in standby too, so everything you chose goes on being polled: positions then show where the camera is parked.

A camera may answer nothing for a while after **Power Camera: On**, and may refuse connections. For as long as the camera model says a wake-up can take (45 seconds for the PTZOptics 20X (F64.HI), 60 for Generic VISCA), the module expects that: the connection shows as connecting rather than failed, and the log says once that the camera is waking. If the camera still hasn't answered by then, the connection shows as failed.

`zoom_pct` needs the zoom position at full telephoto. Leave that setting at 0 to use the position for the camera model (16384 for Generic VISCA), or enter your camera's own.
