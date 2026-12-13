const paths = {
  new: 'M6 1h4v5h5v4h-5v5H6v-5H1V6h5z',
  play: 'M3 1h2v1h2v1h2v1h2v1h2v1h1v4h-1v1h-2v1H9v1H7v1H5v1H3z',
  world:
    'M5 0h6v1h2v1h1v1h1v2h1v6h-1v2h-1v1h-1v1h-2v1H5v-1H3v-1H2v-1H1v-2H0V5h1V3h1V2h1V1h2ZM4 3v2H2v3h3v2h2v4h3v-2h1v-2h2V8h-3V7H6V5h2V3H7V2H5v1zM11 3v2h1v1h2V5h-1V3Z',
  gear: 'M6 0h4v2h2V1h2v1h1v2h-1v2h2v4h-2v2h1v2h-1v1h-2v-1h-2v2H6v-2H4v1H2v-1H1v-2h1v-2H0V6h2V4H1V2h1V1h2v1h2ZM6 5v1H5v4h1v1h4v-1h1V6h-1V5z',
  full: 'M1 1h6v2H3v4H1zM9 1h6v6h-2V3H9zM1 9h2v4h4v2H1zM9 13h4V9h2v6H9z',
  sound:
    'M0 5h3V4h1V3h1V2h2v12H5v-1H4v-1H3v-1H0ZM9 5h1v1h1v4h-1v1H9ZM11 2h2v1h1v2h1v6h-1v2h-1v1h-2v-2h1v-2h1V6h-1V4h-1Z',
  mute: 'M0 5h3V4h1V3h1V2h2v12H5v-1H4v-1H3v-1H0ZM9 5h2v1h2V5h2v2h-2v2h2v2h-2v-1h-2v1H9V9h2V7H9Z',
  book: 'M0 2h6v1h4V2h6v11h-6v1H6v-1H0zM2 4v7h4v1h1V5H6V4ZM14 4h-4v1H9v7h1v-1h4Z',
  pause: 'M3 2h4v12H3zM10 2h4v12h-4z'
}
export function glyph(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 16 16"><path fill-rule="evenodd" d="' +
    paths[name] +
    '"/></svg>'
  )
}

const sun =
  '<path fill="#ffb747" d="M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM2 12h2v2H2zM12 12h2v2h-2zM6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1z"/><path fill="#fff485" d="M6 5h4v1h1v3h-1v1H6V9H5V6h1z"/>'
const cloud =
  '<path fill="#b5c8de" d="M1 6h2V4h3V2h5v2h2v2h2v1h1v3H0V7h1z"/><path fill="#edf6ff" d="M1 7h2V5h4V3h3v1h2v2h2v2H1z"/>'
const weatherArt = {
  auto: sun + '<g transform="translate(0 6)">' + cloud + '</g>',
  clear: sun,
  rain: cloud + '<path fill="#73ccff" d="M2 11h2v4H2zM7 12h2v4H7zM12 11h2v4h-2z"/>',
  snow: '<path fill="#c1efff" d="M7 0h2v3h2v2H9v2h2V5h2V3h2v2h-2v2h3v2h-3v2h2v2h-2v-2h-2V9H9v2h2v2H9v3H7v-3H5v-2h2V9H5v2H3v2H1v-2h2V9H0V7h3V5H1V3h2v2h2v2h2V5H5V3h2z"/><path fill="white" d="M6 6h4v4H6z"/>'
}
export function weatherIcon(mode) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 16 16" shape-rendering="crispEdges">' +
    weatherArt[mode] +
    '</svg>'
  )
}
