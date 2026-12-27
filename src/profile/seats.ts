// The circle is 1000 units wide, with you in the middle.
export const near = 338
const seat = (radius: number, degrees: number, size: number) => ({
  x: (radius * Math.cos((degrees * Math.PI) / 180)) / 10,
  y: (radius * Math.sin((degrees * Math.PI) / 180)) / 10,
  size,
})
/** Friends fill rings from the middle out. Everyone gets the largest size that fits.
 *  shortcut: past about 60 friends the faces get small, add a list view if anyone has that many. */
export function seats(count: number) {
  for (let size = 1; ; size *= 0.95) {
    const gap = 150 * size
    const [first, last] = [96 + 0.84 * gap, near - 0.35 * gap]
    const extra = Math.floor((last - first) / gap)
    const rings = Array.from({ length: extra + 1 }, (_, i) => {
      const radius = first + (last - first) * (extra ? i / extra : 0.5)
      return [radius, Math.floor((2 * Math.PI * radius) / gap)]
    })
    let room = rings.reduce((sum, [, fits]) => sum + fits, 0)
    if (room < count) continue
    let left = count
    return rings.flatMap(([radius, fits], ring) => {
      const here = Math.round((left * fits) / room)
      left -= here
      room -= fits
      return Array.from({ length: here }, (_, i) =>
        seat(radius, ((i + (ring % 2) / 2) * 360) / here - 90, size),
      )
    })
  }
}
/** Requests wait outside the circle, spreading both ways from the upper left. */
export const waiting = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    seat(
      420,
      222 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.min(32, 330 / count),
      count > 10 ? 0.7 : 0.94,
    ),
  )
